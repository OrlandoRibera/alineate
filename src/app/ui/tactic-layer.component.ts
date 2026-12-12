import { ChangeDetectionStrategy, Component, ElementRef, computed, input, model, signal, viewChild } from '@angular/core';
import { Shape } from '../core/models';

/**
 * Capa SVG con los trazos de una táctica (movimientos, pases y zonas).
 * Las coordenadas se guardan en 0-100 para un equipo que ataca hacia arriba y se
 * adaptan si el equipo juega en la mitad de abajo (0) o de arriba (1) en modo A vs B.
 */
@Component({
  selector: 'app-tactic-layer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      #svg
      viewBox="0 0 68 100"
      preserveAspectRatio="none"
      [class.editable]="editable()"
      [class.erasing]="erasing()"
      (pointerdown)="down($event)"
      (pointermove)="move($event)"
      (pointerup)="up()"
      (pointercancel)="draft.set(null)"
    >
      @for (s of rendered(); track $index; let i = $index) {
        <g [class.hit]="erasing()" (click)="erase(i)">
        @switch (s.type) {
          @case ('zone') {
            <rect
              [attr.x]="s.rx"
              [attr.y]="s.ry"
              [attr.width]="s.rw"
              [attr.height]="s.rh"
              rx="4"
              [attr.fill]="s.color"
              fill-opacity=".16"
              [attr.stroke]="s.color"
              stroke-width=".5"
              stroke-dasharray="1.6 1.2"
            />
          }
          @default {
            <line
              [attr.x1]="s.ax"
              [attr.y1]="s.ay"
              [attr.x2]="s.bx"
              [attr.y2]="s.by"
              [attr.stroke]="s.color"
              stroke-width=".9"
              stroke-linecap="round"
              [attr.stroke-dasharray]="s.type === 'pass' ? '1.8 1.4' : null"
            />
            <polygon [attr.points]="s.head" [attr.fill]="s.color" />
            @if (erasing()) {
              <line [attr.x1]="s.ax" [attr.y1]="s.ay" [attr.x2]="s.bx" [attr.y2]="s.by" stroke="transparent" stroke-width="6" />
            }
          }
        }
        </g>
      }
    </svg>
  `,
  styles: `
    :host { position: absolute; inset: 0; pointer-events: none; z-index: 1; }
    svg { width: 100%; height: 100%; display: block; overflow: visible; filter: drop-shadow(0 1px 1px rgba(0,0,0,.45)); }
    svg.editable { pointer-events: auto; touch-action: none; cursor: crosshair; }
    svg.erasing { cursor: pointer; }
    g.hit { pointer-events: all; }
    g.hit:hover { opacity: .6; }
  `,
})
export class TacticLayerComponent {
  readonly shapes = model<Shape[]>([]);
  readonly editable = input(false);
  readonly tool = input<Shape['type']>('run');
  /** modo borrador: tocar un trazo lo elimina */
  readonly erasing = input(false);
  readonly color = input('#ffd60a');
  readonly team = input(0);
  readonly teamCount = input(1);

  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  protected readonly draft = signal<Shape | null>(null);

  protected readonly rendered = computed(() => {
    const list = [...this.shapes(), ...(this.draft() ? [this.draft()!] : [])];
    return list.map((s) => this.toView(s));
  });

  private map(x: number, y: number): [number, number] {
    const n = this.teamCount();
    let mx = x;
    let my = y;
    if (n === 2) {
      if (this.team() === 0) my = 48 + y / 2;
      else {
        mx = 100 - x;
        my = 52 - y / 2;
      }
    }
    return [mx * 0.68, my];
  }

  private toView(s: Shape) {
    const color = s.color ?? (s.type === 'pass' ? '#ffffff' : '#ffd60a');
    const [ax, ay] = this.map(s.x1, s.y1);
    const [bx, by] = this.map(s.x2, s.y2);
    const ang = Math.atan2(by - ay, bx - ax);
    const L = 3;
    const W = 1.8;
    const p1 = `${bx},${by}`;
    const p2 = `${bx - L * Math.cos(ang) + W * Math.sin(ang)},${by - L * Math.sin(ang) - W * Math.cos(ang)}`;
    const p3 = `${bx - L * Math.cos(ang) - W * Math.sin(ang)},${by - L * Math.sin(ang) + W * Math.cos(ang)}`;
    return {
      type: s.type,
      color,
      ax,
      ay,
      bx,
      by,
      head: `${p1} ${p2} ${p3}`,
      rx: Math.min(ax, bx),
      ry: Math.min(ay, by),
      rw: Math.abs(bx - ax),
      rh: Math.abs(by - ay),
    };
  }

  private point(e: PointerEvent): [number, number] {
    const r = this.svg().nativeElement.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100));
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  }

  protected erase(i: number): void {
    if (!this.erasing()) return;
    if (i < this.shapes().length) this.shapes.update((l) => l.filter((_, k) => k !== i));
    navigator.vibrate?.(8);
  }

  protected down(e: PointerEvent): void {
    if (!this.editable() || this.erasing()) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const [x, y] = this.point(e);
    this.draft.set({ type: this.tool(), x1: x, y1: y, x2: x, y2: y, color: this.color() });
  }

  protected move(e: PointerEvent): void {
    const d = this.draft();
    if (!d) return;
    const [x, y] = this.point(e);
    this.draft.set({ ...d, x2: x, y2: y });
  }

  protected up(): void {
    const d = this.draft();
    this.draft.set(null);
    if (!d) return;
    if (Math.hypot(d.x2 - d.x1, d.y2 - d.y1) < 4) return; // un toque, no un trazo
    this.shapes.update((list) => [...list, d]);
    navigator.vibrate?.(8);
  }
}
