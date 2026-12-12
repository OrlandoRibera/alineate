import { Component, HostListener, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { FORMATIONS, FORMATS } from '../core/formations';
import { Extra, Shape, Tactic, XY } from '../core/models';
import { SHAPE_COLORS, suggestedTactics } from '../core/tactics';
import { errMsg, uid } from '../core/utils';
import { BoardTool, TacticBoardComponent } from '../ui/tactic-board.component';

type Snap = Pick<Tactic, 'shapes' | 'positions' | 'extras'>;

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
  protected readonly readonly = computed(() => !!this.t()?.builtIn);
  protected readonly hint = computed(() => {
    switch (this.tool()) {
      case 'move':
        return 'Arrastra las fichas a donde quieras';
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
    const fmt = Number(this.format()) || this.data.readDraft()?.format || 7;
    if (id === 'nueva') {
      this.t.set({ id: uid(), name: '', format: fmt, formation: FORMATIONS[fmt][0], notes: '', shapes: [], positions: null, extras: [] });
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
        this.t.set({ ...mine, extras: mine.extras ?? [], positions: mine.positions ?? null });
        this.exists.set(true);
      } else this.router.navigateByUrl('/tacticas');
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  ngOnDestroy(): void {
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
    this.history.update((h) => [...h.slice(-39), { shapes: t.shapes, positions: t.positions ?? null, extras: t.extras ?? [] }]);
  }

  protected setShapes(shapes: Shape[]): void {
    this.remember();
    this.patch({ shapes });
  }

  protected setPositions(positions: XY[] | null): void {
    this.remember();
    this.patch({ positions });
  }

  protected setExtras(extras: Extra[]): void {
    this.remember();
    this.patch({ extras });
  }

  protected undo(): void {
    const h = this.history();
    if (!h.length) return;
    this.patch(h[h.length - 1]);
    this.history.set(h.slice(0, -1));
    this.lastPush = 0;
  }

  protected setFormat(n: number): void {
    this.patch({ format: n, formation: FORMATIONS[n][0], positions: null });
  }

  protected setFormation(f: string): void {
    this.patch({ formation: f, positions: null });
  }

  protected addExtra(kind: Extra['kind']): void {
    const t = this.t();
    if (!t) return;
    if (kind === 'ball' && t.extras?.some((e) => e.kind === 'ball')) {
      this.flash('Ya hay una pelota: arrástrala con ✋');
      return;
    }
    const n = t.extras?.filter((e) => e.kind === 'rival').length ?? 0;
    const pos = kind === 'ball' ? { x: 50, y: 50 } : { x: 20 + ((n * 15) % 60), y: 30 + Math.floor(n / 5) * 8 };
    this.lastPush = 0;
    this.setExtras([...(t.extras ?? []), { kind, ...pos }]);
    this.tool.set('move');
  }

  protected resetPositions(): void {
    this.lastPush = 0;
    this.setPositions(null);
  }

  protected clearAll(): void {
    this.lastPush = 0;
    this.remember();
    this.patch({ shapes: [], extras: [], positions: null });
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
    // si el usuario sale con el botón atrás del sistema, cerramos también la vista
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
    this.router.navigate(['/'], { queryParams: { tactic: t.id } });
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
