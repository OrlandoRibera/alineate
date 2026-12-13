import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { spots } from './formations';
import { Extra, Frame, Shape, Tactic, XY } from './models';

/** Segundos que se queda quieto cada paso y que dura el movimiento al siguiente */
export const HOLD = 0.9;
export const MOVE = 1.1;
const END_HOLD = 1.2;

export interface AnimExtra extends Extra {
  alpha: number;
}

export interface AnimState {
  positions: XY[];
  extras: AnimExtra[];
  shapes: Shape[];
  shapesAlpha: number;
  step: number;
}

/** Todos los pasos de la jugada (el paso 1 vive en los campos base de la táctica) */
export function framesOf(t: Tactic): Frame[] {
  return [{ positions: t.positions ?? null, extras: t.extras ?? [], shapes: t.shapes ?? [] }, ...(t.frames ?? [])];
}

export function resolvePositions(f: Frame, formation: string): XY[] {
  const base = spots(formation);
  return f.positions && f.positions.length === base.length ? f.positions : base;
}

export function duration(t: Tactic): number {
  const n = framesOf(t).length;
  return n * HOLD + (n - 1) * MOVE + END_HOLD - HOLD;
}

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

/** Une rivales y pelota de dos pasos por tipo y orden, para animarlos */
function mixExtras(a: Extra[], b: Extra[], p: number): AnimExtra[] {
  const out: AnimExtra[] = [];
  for (const kind of ['rival', 'ball'] as const) {
    const xa = a.filter((e) => e.kind === kind);
    const xb = b.filter((e) => e.kind === kind);
    for (let i = 0; i < Math.max(xa.length, xb.length); i++) {
      const ea = xa[i];
      const eb = xb[i];
      if (ea && eb) out.push({ kind, x: lerp(ea.x, eb.x, p), y: lerp(ea.y, eb.y, p), alpha: 1 });
      else if (eb) out.push({ ...eb, alpha: p });
      else if (ea) out.push({ ...ea, alpha: 1 - p });
    }
  }
  return out;
}

/** Estado de la jugada en el segundo `time` */
export function stateAt(t: Tactic, time: number): AnimState {
  const frames = framesOf(t);
  const pos = frames.map((f) => resolvePositions(f, t.formation));
  let rest = Math.max(0, time);
  for (let i = 0; i < frames.length; i++) {
    const hold = i === frames.length - 1 ? END_HOLD : HOLD;
    if (rest < hold || i === frames.length - 1) {
      return { positions: pos[i], extras: frames[i].extras.map((e) => ({ ...e, alpha: 1 })), shapes: frames[i].shapes, shapesAlpha: 1, step: i };
    }
    rest -= hold;
    if (rest < MOVE) {
      const p = ease(rest / MOVE);
      return {
        positions: pos[i].map((a, k) => ({ x: lerp(a.x, pos[i + 1][k]?.x ?? a.x, p), y: lerp(a.y, pos[i + 1][k]?.y ?? a.y, p) })),
        extras: mixExtras(frames[i].extras, frames[i + 1].extras, p),
        shapes: frames[i].shapes,
        shapesAlpha: Math.max(0, 1 - p * 2.5), // las flechas se desvanecen mientras se mueven
        step: i,
      };
    }
    rest -= MOVE;
  }
  const last = frames.length - 1;
  return { positions: pos[last], extras: frames[last].extras.map((e) => ({ ...e, alpha: 1 })), shapes: frames[last].shapes, shapesAlpha: 1, step: last };
}

// ---------------- dibujo en canvas ----------------

interface DrawOpts {
  color: string;
  textColor: string;
}

function arrowHead(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, size: number) {
  const ang = Math.atan2(by - ay, bx - ax);
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx - size * Math.cos(ang - 0.5), by - size * Math.sin(ang - 0.5));
  ctx.lineTo(bx - size * Math.cos(ang + 0.5), by - size * Math.sin(ang + 0.5));
  ctx.closePath();
  ctx.fill();
}

/** Dibuja la cancha con la jugada en el rectángulo (x0, y0, W, H) */
export function drawTactic(ctx: CanvasRenderingContext2D, x0: number, y0: number, W: number, H: number, s: AnimState, o: DrawOpts): void {
  const X = (v: number) => x0 + (v / 100) * W;
  const Y = (v: number) => y0 + (v / 100) * H;
  const sx = W / 68;
  const sy = H / 100;

  // pasto a franjas
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? '#2a8447' : '#2f8f4e';
    ctx.fillRect(x0, y0 + (i * H) / 10, W, H / 10 + 1);
  }
  // líneas
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.lineWidth = Math.max(1.5, 0.45 * sx);
  ctx.strokeRect(x0 + 1.5 * sx, y0 + 1.5 * sy, 65 * sx, 97 * sy);
  ctx.beginPath();
  ctx.moveTo(x0 + 1.5 * sx, y0 + 50 * sy);
  ctx.lineTo(x0 + 66.5 * sx, y0 + 50 * sy);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x0 + 34 * sx, y0 + 50 * sy, 8.5 * sx, 8.5 * sx, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(x0 + 13.84 * sx, y0 + 1.5 * sy, 40.32 * sx, 15.5 * sy);
  ctx.strokeRect(x0 + 24.84 * sx, y0 + 1.5 * sy, 18.32 * sx, 5.5 * sy);
  ctx.strokeRect(x0 + 13.84 * sx, y0 + 83 * sy, 40.32 * sx, 15.5 * sy);
  ctx.strokeRect(x0 + 24.84 * sx, y0 + 93 * sy, 18.32 * sx, 5.5 * sy);

  // flechas y zonas
  if (s.shapesAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = s.shapesAlpha;
    ctx.lineCap = 'round';
    for (const sh of s.shapes) {
      const c = sh.color ?? (sh.type === 'pass' ? '#ffffff' : '#ffd60a');
      const ax = X(sh.x1), ay = Y(sh.y1), bx = X(sh.x2), by = Y(sh.y2);
      if (sh.type === 'zone') {
        ctx.fillStyle = c + '29';
        ctx.strokeStyle = c;
        ctx.setLineDash([W * 0.02, W * 0.015]);
        ctx.lineWidth = W * 0.006;
        ctx.beginPath();
        ctx.roundRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay), W * 0.04);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }
      ctx.strokeStyle = c;
      ctx.fillStyle = c;
      ctx.lineWidth = W * 0.012;
      ctx.setLineDash(sh.type === 'pass' ? [W * 0.025, W * 0.02] : []);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
      arrowHead(ctx, ax, ay, bx, by, W * 0.04);
    }
    ctx.restore();
  }

  const r = W * 0.0425;
  // fichas propias
  s.positions.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(X(p.x), Y(p.y), r, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? '#f9c74f' : o.color;
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = W * 0.01;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = W * 0.006;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillStyle = i === 0 ? '#0c1f14' : o.textColor;
    ctx.font = `800 ${Math.round(r * 1.05)}px system-ui, -apple-system, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), X(p.x), Y(p.y) + r * 0.05);
  });
  // rivales y pelota
  for (const e of s.extras) {
    ctx.save();
    ctx.globalAlpha = e.alpha;
    ctx.beginPath();
    if (e.kind === 'rival') {
      ctx.arc(X(e.x), Y(e.y), r, 0, Math.PI * 2);
      ctx.fillStyle = '#111827';
      ctx.fill();
      ctx.lineWidth = W * 0.007;
      ctx.strokeStyle = '#ef4444';
      ctx.stroke();
    } else {
      const br = r * 0.72;
      ctx.arc(X(e.x), Y(e.y), br, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = W * 0.012;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = W * 0.004;
      ctx.strokeStyle = '#111';
      ctx.stroke();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(X(e.x), Y(e.y), br * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ---------------- GIF ----------------

export interface GifOpts {
  title: string;
  color?: string;
  textColor?: string;
  onProgress?: (p: number) => void;
}

/** Genera un GIF animado de la jugada (480 px de ancho, 12 cuadros por segundo) */
export async function tacticGif(t: Tactic, o: GifOpts): Promise<Blob> {
  const W = 480;
  const HEAD = 70;
  const FOOT = 34;
  const PAD = 14;
  const pw = W - PAD * 2;
  const ph = Math.round(pw / 0.68);
  const H = HEAD + ph + FOOT;
  const fps = 12;
  const total = duration(t);
  const count = Math.ceil(total * fps) + 1;
  const n = framesOf(t).length;
  const draw = { color: o.color ?? '#ffffff', textColor: o.textColor ?? '#0c1f14' };

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  const render = (time: number) => {
    const s = stateAt(t, time);
    ctx.fillStyle = '#0c1f14';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = '800 22px system-ui, -apple-system, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fit(ctx, o.title || 'Jugada', W - PAD * 2 - 110), PAD, 30);
    ctx.fillStyle = '#a7d7b8';
    ctx.font = '600 13px system-ui, -apple-system, Arial, sans-serif';
    ctx.fillText(`F${t.format} · ${t.formation}`, PAD, 54);
    // chip del paso
    const label = `Paso ${s.step + 1}/${n}`;
    ctx.font = '800 14px system-ui, -apple-system, Arial, sans-serif';
    const tw = ctx.measureText(label).width + 22;
    ctx.fillStyle = '#c6f135';
    ctx.beginPath();
    ctx.roundRect(W - PAD - tw, 20, tw, 28, 14);
    ctx.fill();
    ctx.fillStyle = '#0c1f14';
    ctx.textAlign = 'center';
    ctx.fillText(label, W - PAD - tw / 2, 34.5);
    // cancha
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(PAD, HEAD, pw, ph, 12);
    ctx.clip();
    drawTactic(ctx, PAD, HEAD, pw, ph, s, draw);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.4)';
    ctx.font = '700 11px system-ui, -apple-system, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('ALINEATE.VERCEL.APP', W - PAD, H - FOOT / 2);
    return ctx.getImageData(0, 0, W, H).data;
  };

  // paleta común a partir de un cuadro de cada paso (mismos colores en todo el GIF)
  const samples: Uint8ClampedArray[] = [];
  let tt = 0;
  for (let i = 0; i < n; i++) {
    samples.push(new Uint8ClampedArray(render(tt + 0.01)));
    tt += HOLD + MOVE;
  }
  const joined = new Uint8ClampedArray(samples.reduce((a, b) => a + b.length, 0));
  let off = 0;
  for (const s of samples) {
    joined.set(s, off);
    off += s.length;
  }
  const palette = quantize(joined, 192);

  const gif = GIFEncoder();
  const delay = Math.round(1000 / fps);
  for (let i = 0; i < count; i++) {
    const data = render(i / fps);
    gif.writeFrame(applyPalette(data, palette), W, H, { palette: i === 0 ? palette : undefined, delay });
    if (i % 4 === 0) {
      o.onProgress?.(i / count);
      await new Promise((r) => setTimeout(r));
    }
  }
  gif.finish();
  o.onProgress?.(1);
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
