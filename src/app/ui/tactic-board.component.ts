import { ChangeDetectionStrategy, Component, ElementRef, computed, input, model, viewChild } from '@angular/core';
import { spots } from '../core/formations';
import { Extra, Shape, XY } from '../core/models';
import { TacticLayerComponent } from './tactic-layer.component';

export type BoardTool = 'move' | Shape['type'] | 'erase';

/**
 * Pizarra táctica: cancha completa, fichas propias que se arrastran libremente,
 * rivales y pelota opcionales, y la capa de trazos (movimientos, pases y zonas).
 */
@Component({
  selector: 'app-tactic-board',
  standalone: true,
  imports: [TacticLayerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="board" #board [class.mini]="mini()" [class.moving]="editable() && tool() === 'move'" [class.erase]="editable() && tool() === 'erase'">
      <svg class="lines" viewBox="0 0 68 100" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="rgba(255,255,255,.5)" stroke-width=".45">
          <rect x="1.5" y="1.5" width="65" height="97" />
          <line x1="1.5" y1="50" x2="66.5" y2="50" />
          <circle cx="34" cy="50" r="8.5" />
          <rect x="13.84" y="1.5" width="40.32" height="15.5" />
          <rect x="24.84" y="1.5" width="18.32" height="5.5" />
          <rect x="13.84" y="83" width="40.32" height="15.5" />
          <rect x="24.84" y="93" width="18.32" height="5.5" />
        </g>
      </svg>

      <app-tactic-layer
        [(shapes)]="shapes"
        [editable]="editable() && drawing()"
        [erasing]="editable() && tool() === 'erase'"
        [tool]="drawTool()"
        [color]="strokeColor()"
      />

      @for (g of ghosts() ?? []; track $index) {
        <div class="ghost-tok" [style.left.%]="g.x" [style.top.%]="g.y"></div>
      }
      @for (p of own(); track $index; let i = $index) {
        <div
          class="tok own"
          [class.gk]="i === 0"
          [style.left.%]="p.x"
          [style.top.%]="p.y"
          [style.background]="i === 0 ? '#f9c74f' : color()"
          [style.color]="i === 0 ? '#0c1f14' : textColor()"
          (pointerdown)="down($event, 'own', i)"
          (pointermove)="drag($event)"
          (pointerup)="end()"
          (pointercancel)="end()"
        >
          @if (!mini()) {
            {{ i + 1 }}
          }
        </div>
      }
      @for (e of extras(); track $index; let i = $index) {
        <div
          [class]="'tok ' + e.kind"
          [style.left.%]="e.x"
          [style.top.%]="e.y"
          (pointerdown)="down($event, 'extra', i)"
          (pointermove)="drag($event)"
          (pointerup)="end()"
          (pointercancel)="end()"
        >
          @if (e.kind === 'ball' && !mini()) {
            ⚽
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .board {
      position: relative; aspect-ratio: 68 / 100; border-radius: 12px; overflow: hidden;
      background: repeating-linear-gradient(180deg, #2f8f4e 0 10%, #2a8447 10% 20%);
      user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    }
    .board.mini { border-radius: 8px; }
    .lines { position: absolute; inset: 0; width: 100%; height: 100%; }
    .tok {
      position: absolute; z-index: 2; width: 8.5%; aspect-ratio: 1; transform: translate(-50%, -50%);
      border-radius: 50%; border: 2px solid #fff; display: grid; place-items: center;
      font: 800 clamp(8px, 2.6vmin, 15px)/1 system-ui, sans-serif; box-shadow: 0 2px 4px rgba(0,0,0,.4);
      pointer-events: none; touch-action: none;
    }
    .mini .tok { border-width: 1px; width: 7.5%; }
    .tok.rival { background: #111827; border-color: #ef4444; }
    .ghost-tok { position: absolute; z-index: 1; width: 8.5%; aspect-ratio: 1; transform: translate(-50%, -50%); border-radius: 50%; border: 2px dashed rgba(255,255,255,.55); background: rgba(255,255,255,.12); pointer-events: none; }
    .tok.ball { width: 6%; background: #fff; border-color: #111; font-size: clamp(8px, 2.4vmin, 14px); }
    .moving .tok { pointer-events: auto; cursor: grab; }
    .moving .tok:active { cursor: grabbing; transform: translate(-50%, -50%) scale(1.18); box-shadow: 0 6px 12px rgba(0,0,0,.5); }
    .erase .tok.rival, .erase .tok.ball { pointer-events: auto; cursor: pointer; outline: 2px dashed #ff4d6d; outline-offset: 2px; }
  `,
})
export class TacticBoardComponent {
  readonly formation = input.required<string>();
  readonly shapes = model<Shape[]>([]);
  /** posiciones libres de las fichas propias; null = las de la formación */
  readonly positions = model<XY[] | null>(null);
  readonly extras = model<Extra[]>([]);
  readonly editable = input(false);
  readonly mini = input(false);
  readonly tool = input<BoardTool>('move');
  readonly strokeColor = input('#ffd60a');
  readonly color = input('#ffffff');
  readonly textColor = input('#0c1f14');
  /** dónde estaban las fichas en el paso anterior (guía al armar una jugada) */
  readonly ghosts = input<XY[] | null>(null);

  private readonly board = viewChild.required<ElementRef<HTMLElement>>('board');
  private dragging: { kind: 'own' | 'extra'; i: number } | null = null;

  protected readonly own = computed(() => {
    const base = spots(this.formation());
    const p = this.positions();
    return p && p.length === base.length ? p : base;
  });
  protected readonly drawing = computed(() => ['run', 'pass', 'zone'].includes(this.tool()));
  protected readonly drawTool = computed<Shape['type']>(() => (this.drawing() ? (this.tool() as Shape['type']) : 'run'));

  protected down(e: PointerEvent, kind: 'own' | 'extra', i: number): void {
    if (!this.editable()) return;
    if (this.tool() === 'erase' && kind === 'extra') {
      this.extras.update((l) => l.filter((_, k) => k !== i));
      navigator.vibrate?.(8);
      return;
    }
    if (this.tool() !== 'move') return;
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    this.dragging = { kind, i };
    navigator.vibrate?.(6);
  }

  protected drag(e: PointerEvent): void {
    const d = this.dragging;
    if (!d) return;
    const r = this.board().nativeElement.getBoundingClientRect();
    const x = clamp(((e.clientX - r.left) / r.width) * 100);
    const y = clamp(((e.clientY - r.top) / r.height) * 100);
    if (d.kind === 'own') {
      const cur = [...this.own()];
      cur[d.i] = { x, y };
      this.positions.set(cur);
    } else {
      this.extras.update((l) => l.map((ex, k) => (k === d.i ? { ...ex, x, y } : ex)));
    }
  }

  protected end(): void {
    this.dragging = null;
  }
}

function clamp(v: number): number {
  return Math.round(Math.max(3, Math.min(97, v)) * 10) / 10;
}
