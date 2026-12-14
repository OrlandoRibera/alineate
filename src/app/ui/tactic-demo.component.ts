import { AfterViewInit, Component, ElementRef, OnDestroy, input, viewChild } from '@angular/core';
import { Shape, Tactic } from '../core/models';
import { drawTactic, duration, stateAt } from '../core/tactic-anim';

const pass = (x1: number, y1: number, x2: number, y2: number, color = '#ffd60a'): Shape => ({ type: 'pass', x1, y1, x2, y2, color });
const run = (x1: number, y1: number, x2: number, y2: number, color = '#ffffff'): Shape => ({ type: 'run', x1, y1, x2, y2, color });

/** Jugada de ejemplo (F7, 2-3-1): salida desde el arco, apertura a la banda, centro y gol */
export const DEMO_PLAY: Tactic = {
  id: 'demo',
  name: 'Salida por la banda',
  format: 7,
  formation: '2-3-1',
  notes: '',
  positions: null,
  extras: [
    { kind: 'ball', x: 50, y: 86 },
    { kind: 'rival', x: 40, y: 28 },
    { kind: 'rival', x: 62, y: 28 },
    { kind: 'rival', x: 60, y: 54 },
  ],
  shapes: [pass(50, 86, 30, 70), run(22, 46.5, 12, 38)],
  frames: [
    {
      positions: [
        { x: 50, y: 90 }, { x: 29, y: 69 }, { x: 69, y: 71 },
        { x: 12, y: 38 }, { x: 50, y: 44 }, { x: 78, y: 44 }, { x: 50, y: 22 },
      ],
      extras: [
        { kind: 'ball', x: 29, y: 66 },
        { kind: 'rival', x: 34, y: 34 },
        { kind: 'rival', x: 60, y: 30 },
        { kind: 'rival', x: 42, y: 56 },
      ],
      shapes: [pass(29, 66, 13, 35), run(50, 22, 62, 19)],
    },
    {
      positions: [
        { x: 50, y: 88 }, { x: 30, y: 62 }, { x: 66, y: 66 },
        { x: 14, y: 26 }, { x: 46, y: 32 }, { x: 76, y: 36 }, { x: 62, y: 19 },
      ],
      extras: [
        { kind: 'ball', x: 15, y: 23 },
        { kind: 'rival', x: 26, y: 22 },
        { kind: 'rival', x: 52, y: 22 },
        { kind: 'rival', x: 40, y: 44 },
      ],
      shapes: [pass(15, 23, 60, 16, '#ff4d6d')],
    },
    {
      positions: [
        { x: 50, y: 88 }, { x: 32, y: 58 }, { x: 64, y: 62 },
        { x: 16, y: 24 }, { x: 46, y: 26 }, { x: 74, y: 30 }, { x: 58, y: 13 },
      ],
      extras: [
        { kind: 'ball', x: 52, y: 3 },
        { kind: 'rival', x: 30, y: 20 },
        { kind: 'rival', x: 52, y: 15 },
        { kind: 'rival', x: 40, y: 40 },
      ],
      shapes: [],
    },
  ],
};

/** Pizarra que reproduce en bucle una jugada animada (sin descargar ningún GIF) */
@Component({
  selector: 'app-tactic-demo',
  standalone: true,
  template: `<canvas #cv role="img" [attr.aria-label]="'Ejemplo de jugada animada: ' + play().name"></canvas>`,
  styles: `
    :host { display: block; aspect-ratio: 68 / 100; }
    canvas { width: 100%; height: 100%; display: block; border-radius: 14px; box-shadow: 0 12px 30px rgba(0, 0, 0, .4); }
  `,
})
export class TacticDemoComponent implements AfterViewInit, OnDestroy {
  readonly play = input<Tactic>(DEMO_PLAY);
  private readonly cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private raf = 0;
  private start = 0;
  private ro?: ResizeObserver;

  ngAfterViewInit(): void {
    const canvas = this.cv().nativeElement;
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
    };
    fit();
    this.ro = new ResizeObserver(fit);
    this.ro.observe(canvas);

    const total = duration(this.play()) + 0.8;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw = (now: number) => {
      if (!this.start) this.start = now;
      const t = still ? total - 0.8 : ((now - this.start) / 1000) % total;
      const ctx = canvas.getContext('2d');
      if (ctx) drawTactic(ctx, 0, 0, canvas.width, canvas.height, stateAt(this.play(), Math.min(t, total - 0.8)), { color: '#c6f135', textColor: '#0c1f14' });
      if (!still) this.raf = requestAnimationFrame(draw);
    };
    this.raf = requestAnimationFrame(draw);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
  }
}
