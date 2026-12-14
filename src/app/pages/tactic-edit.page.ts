import { Component, HostListener, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { FORMATIONS, FORMATS } from '../core/formations';
import { Extra, Frame, Shape, Tactic, XY } from '../core/models';
import { AnimState, duration, framesOf, resolvePositions, stateAt, tacticGif } from '../core/tactic-anim';
import { SHAPE_COLORS, suggestedTactics } from '../core/tactics';
import { errMsg, shareOrDownload, slug, uid } from '../core/utils';
import { BoardTool, TacticBoardComponent } from '../ui/tactic-board.component';

type Snap = Pick<Tactic, 'shapes' | 'positions' | 'extras' | 'frames'>;

@Component({
  selector: 'app-tactic-edit',
  standalone: true,
  imports: [FormsModule, RouterLink, TacticBoardComponent],
  templateUrl: './tactic-edit.page.html',
  styleUrl: './tactic-edit.page.scss',
})
export class TacticEditPage implements OnInit, OnDestroy {
  private readonly data = inject(DataService);
  private readonly router = inject(Router);
  readonly id = input.required<string>();
  readonly format = input<string>();

  protected readonly FORMATS = FORMATS;
  protected readonly FORMATIONS = FORMATIONS;
  protected readonly COLORS = SHAPE_COLORS;
  protected readonly TOOLS: { id: BoardTool; icon: string; label: string }[] = [
    { id: 'move', icon: '✋', label: 'Mover' },
    { id: 'run', icon: '➝', label: 'Carrera' },
    { id: 'pass', icon: '⇢', label: 'Pase' },
    { id: 'zone', icon: '▭', label: 'Zona' },
    { id: 'erase', icon: '🧽', label: 'Borrar' },
  ];

  protected readonly t = signal<Tactic | null>(null);
  protected readonly exists = signal(false);
  protected readonly tool = signal<BoardTool>('move');
  protected readonly color = signal(SHAPE_COLORS[0]);
  protected readonly full = signal(false);
  protected readonly toast = signal<string | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly readonly = computed(() => !!this.t()?.builtIn);

  // ---------- pasos de la jugada ----------
  protected readonly step = signal(0);
  protected readonly frames = computed<Frame[]>(() => (this.t() ? framesOf(this.t()!) : []));
  protected readonly current = computed<Frame>(() => this.frames()[this.step()] ?? { positions: null, extras: [], shapes: [] });
  protected readonly isAnimated = computed(() => this.frames().length > 1);
  /** posiciones del paso anterior, como guía punteada */
  protected readonly ghosts = computed<XY[] | null>(() => {
    const t = this.t();
    const i = this.step();
    if (!t || i === 0 || this.playing()) return null;
    return resolvePositions(this.frames()[i - 1], t.formation);
  });

  // ---------- reproducción ----------
  protected readonly playing = signal(false);
  protected readonly anim = signal<AnimState | null>(null);
  private raf = 0;
  /** lo que muestra la pizarra: el paso que se edita o la animación en curso */
  protected readonly view = computed(() => {
    const a = this.anim();
    if (a) return { positions: a.positions, extras: a.extras.filter((e) => e.alpha > 0.4), shapes: a.shapesAlpha > 0.35 ? a.shapes : [] };
    const f = this.current();
    return { positions: f.positions, extras: f.extras, shapes: f.shapes };
  });

  protected readonly hint = computed(() => {
    if (this.playing()) return 'Reproduciendo la jugada…';
    switch (this.tool()) {
      case 'move':
        return this.step() > 0 ? 'Mueve las fichas a su nueva posición (la línea punteada es el paso anterior)' : 'Arrastra las fichas a donde quieras';
      case 'erase':
        return 'Toca una flecha, zona, rival o pelota para borrarla';
      case 'zone':
        return 'Arrastra para marcar una zona';
      default:
        return 'Arrastra el dedo para dibujar la flecha';
    }
  });

  private readonly history = signal<Snap[]>([]);
  protected readonly canUndo = computed(() => this.history().length > 0);
  private lastPush = 0;

  async ngOnInit(): Promise<void> {
    const id = this.id();
    const fmt = Number(this.format()) || this.data.currentSquad()?.lineups[0]?.data.format || 7;
    if (id === 'nueva') {
      this.t.set({ id: uid(), name: '', format: fmt, formation: FORMATIONS[fmt][0], notes: '', shapes: [], positions: null, extras: [], frames: [] });
      return;
    }
    if (id.startsWith('sug:')) {
      const s = suggestedTactics(fmt).find((x) => x.id === id);
      if (s) this.t.set(s);
      else this.router.navigateByUrl('/tacticas');
      return;
    }
    try {
      const mine = (await this.data.listTactics()).find((x) => x.id === id);
      if (mine) {
        this.t.set({ ...mine, extras: mine.extras ?? [], positions: mine.positions ?? null, frames: mine.frames ?? [] });
        this.exists.set(true);
      } else this.router.navigateByUrl('/tacticas');
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  ngOnDestroy(): void {
    this.stop();
    this.leaveFull();
  }

  // ---------- edición ----------
  protected patch(p: Partial<Tactic>): void {
    this.t.update((t) => (t ? { ...t, ...p } : t));
  }

  /** Guarda un punto de deshacer (agrupa cambios seguidos, como un arrastre) */
  private remember(): void {
    const t = this.t();
    const now = Date.now();
    if (!t || now - this.lastPush < 700) {
      this.lastPush = now;
      return;
    }
    this.lastPush = now;
    this.history.update((h) => [
      ...h.slice(-39),
      { shapes: t.shapes, positions: t.positions ?? null, extras: t.extras ?? [], frames: t.frames ?? [] },
    ]);
  }

  /** Cambia el paso que se está editando */
  private writeFrame(patch: Partial<Frame>): void {
    const i = this.step();
    this.t.update((t) => {
      if (!t) return t;
      if (i === 0) {
        return {
          ...t,
          ...(patch.positions !== undefined ? { positions: patch.positions } : {}),
          ...(patch.extras !== undefined ? { extras: patch.extras } : {}),
          ...(patch.shapes !== undefined ? { shapes: patch.shapes } : {}),
        };
      }
      const frames = [...(t.frames ?? [])];
      frames[i - 1] = { ...frames[i - 1], ...patch };
      return { ...t, frames };
    });
  }

  protected setShapes(shapes: Shape[]): void {
    this.remember();
    this.writeFrame({ shapes });
  }

  protected setPositions(positions: XY[] | null): void {
    this.remember();
    this.writeFrame({ positions });
  }

  protected setExtras(extras: Extra[]): void {
    this.remember();
    this.writeFrame({ extras });
  }

  protected undo(): void {
    const h = this.history();
    if (!h.length) return;
    this.patch(h[h.length - 1]);
    this.history.set(h.slice(0, -1));
    this.lastPush = 0;
    this.step.set(Math.min(this.step(), this.frames().length - 1));
  }

  protected setFormat(n: number): void {
    if (this.isAnimated() && !confirm('Cambiar el formato reinicia las posiciones de todos los pasos. ¿Seguir?')) return;
    this.patch({ format: n, formation: FORMATIONS[n][0], positions: null, frames: [] });
    this.step.set(0);
  }

  protected setFormation(f: string): void {
    if (this.isAnimated() && !confirm('Cambiar la formación reinicia las posiciones de todos los pasos. ¿Seguir?')) return;
    this.patch({ formation: f, positions: null, frames: [] });
    this.step.set(0);
  }

  protected addExtra(kind: Extra['kind']): void {
    const cur = this.current().extras;
    if (kind === 'ball' && cur.some((e) => e.kind === 'ball')) {
      this.flash('Ya hay una pelota: arrástrala con ✋');
      return;
    }
    const n = cur.filter((e) => e.kind === 'rival').length;
    const pos = kind === 'ball' ? { x: 50, y: 50 } : { x: 20 + ((n * 15) % 60), y: 30 + Math.floor(n / 5) * 8 };
    this.lastPush = 0;
    this.setExtras([...cur, { kind, ...pos }]);
    this.tool.set('move');
  }

  protected resetPositions(): void {
    this.lastPush = 0;
    // en pasos siguientes, "reubicar" vuelve a donde estaban en el paso anterior
    const g = this.ghosts();
    this.setPositions(g ? [...g] : null);
  }

  protected clearAll(): void {
    this.lastPush = 0;
    this.remember();
    this.writeFrame({ shapes: [], extras: [] });
  }

  // ---------- pasos ----------
  protected goStep(i: number): void {
    this.stop();
    this.step.set(Math.max(0, Math.min(i, this.frames().length - 1)));
  }

  /** Nuevo paso: parte desde donde quedaron las fichas, sin flechas */
  protected addStep(): void {
    const t = this.t();
    if (!t) return;
    if (this.frames().length >= 8) {
      this.flash('Máximo 8 pasos por jugada');
      return;
    }
    this.stop();
    this.lastPush = 0;
    this.remember();
    const cur = this.current();
    const next: Frame = { positions: [...resolvePositions(cur, t.formation)], extras: cur.extras.map((e) => ({ ...e })), shapes: [] };
    const i = this.step();
    const frames = [...(t.frames ?? [])];
    frames.splice(i, 0, next); // queda justo después del paso actual
    this.patch({ frames });
    this.step.set(i + 1);
    this.tool.set('move');
    this.flash(`Paso ${i + 2}: mueve las fichas a su nueva posición`);
  }

  protected removeStep(): void {
    const t = this.t();
    if (!t || !this.isAnimated()) return;
    this.stop();
    this.lastPush = 0;
    this.remember();
    const i = this.step();
    const frames = [...(t.frames ?? [])];
    if (i === 0) {
      const [first, ...rest] = frames; // el paso 2 pasa a ser el primero
      this.patch({ positions: first.positions, extras: first.extras, shapes: first.shapes, frames: rest });
    } else {
      frames.splice(i - 1, 1);
      this.patch({ frames });
      this.step.set(i - 1);
    }
  }

  // ---------- reproducir ----------
  protected play(): void {
    const t = this.t();
    if (!t || !this.isAnimated()) return;
    if (this.playing()) {
      this.stop();
      return;
    }
    this.playing.set(true);
    const total = duration(t);
    const start = performance.now();
    const tick = (now: number) => {
      const s = (now - start) / 1000;
      this.anim.set(stateAt(t, s));
      if (s < total) this.raf = requestAnimationFrame(tick);
      else this.stop();
    };
    this.raf = requestAnimationFrame(tick);
  }

  private stop(): void {
    cancelAnimationFrame(this.raf);
    this.playing.set(false);
    this.anim.set(null);
  }

  protected async exportGif(): Promise<void> {
    const t = this.t();
    if (!t || !this.isAnimated()) return;
    this.stop();
    this.busy.set('Generando GIF… 0%');
    try {
      const blob = await tacticGif(t, {
        title: t.name || 'Mi jugada',
        onProgress: (p) => this.busy.set(`Generando GIF… ${Math.round(p * 100)}%`),
      });
      this.busy.set(null);
      const r = await shareOrDownload(blob, slug(t.name || 'jugada') + '.gif', t.name || 'Jugada');
      if (r === 'downloaded') this.flash('GIF descargado 🎞️');
    } catch (e) {
      this.flash('No se pudo generar el GIF: ' + errMsg(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected duplicate(): void {
    const t = this.t();
    if (!t) return;
    this.t.set({
      id: uid(),
      name: t.name + ' (mía)',
      format: t.format,
      formation: t.formation,
      notes: t.notes,
      shapes: [...t.shapes],
      positions: t.positions ?? null,
      extras: [...(t.extras ?? [])],
      frames: structuredClone(t.frames ?? []),
    });
    this.exists.set(false);
    this.flash('Copia lista: ahora puedes editarla');
  }

  // ---------- pantalla completa ----------
  protected enterFull(): void {
    this.full.set(true);
    document.body.style.overflow = 'hidden';
    if (!this.readonly() && this.tool() === 'erase') this.tool.set('move');
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      if (el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => null);
      else el.webkitRequestFullscreen?.();
    } catch {
      /* iPhone: se usa la vista ampliada sin la API de pantalla completa */
    }
  }

  protected leaveFull(): void {
    this.full.set(false);
    document.body.style.overflow = '';
    if (document.fullscreenElement) document.exitFullscreen().catch(() => null);
  }

  @HostListener('document:fullscreenchange')
  protected onFsChange(): void {
    if (!document.fullscreenElement && this.full()) {
      this.full.set(false);
      document.body.style.overflow = '';
    }
  }

  @HostListener('document:keydown.escape')
  protected onEsc(): void {
    if (this.full()) this.leaveFull();
  }

  // ---------- guardar / usar ----------
  protected async save(): Promise<boolean> {
    const t = this.t();
    if (!t) return false;
    try {
      const saved = await this.data.saveTactic(t);
      this.t.set(saved);
      this.exists.set(true);
      this.flash('Táctica guardada ✅');
      return true;
    } catch (e) {
      this.flash(errMsg(e));
      return false;
    }
  }

  protected async useIt(): Promise<void> {
    const t = this.t();
    if (!t) return;
    if (!t.builtIn && !(await this.save())) return;
    this.leaveFull();
    // se aplica en una alineación del equipo actual (la primera); si no hay, al inicio del equipo
    const sq = this.data.currentSquad();
    const sl = sq?.lineups[0];
    if (sq && sl) this.router.navigate(['/equipo', sq.id, 'alineacion', sl.id], { queryParams: { tactic: t.id } });
    else this.router.navigateByUrl('/');
  }

  protected async remove(): Promise<void> {
    const t = this.t();
    if (!t || !confirm(`¿Eliminar "${t.name}"?`)) return;
    try {
      await this.data.deleteTactic(t.id);
      this.router.navigateByUrl('/tacticas');
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  private flash(text: string): void {
    this.toast.set(text);
    setTimeout(() => this.toast() === text && this.toast.set(null), 2600);
  }
}
