import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { spots } from '../core/formations';
import { Shape } from '../core/models';
import { TacticLayerComponent } from './tactic-layer.component';

/** Pizarra: cancha completa con los puntos de la formación y la capa de trazos */
@Component({
  selector: 'app-tactic-board',
  standalone: true,
  imports: [TacticLayerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="board" [class.mini]="mini()">
      <svg class="lines" viewBox="0 0 68 100" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="rgba(255,255,255,.5)" stroke-width=".45">
          <rect x="1.5" y="1.5" width="65" height="97" />
          <line x1="1.5" y1="50" x2="66.5" y2="50" />
          <circle cx="34" cy="50" r="8.5" />
          <rect x="13.84" y="1.5" width="40.32" height="15.5" />
          <rect x="13.84" y="83" width="40.32" height="15.5" />
        </g>
        @for (p of dots(); track $index) {
          <circle [attr.cx]="p.x * 0.68" [attr.cy]="p.y" r="2.7" [attr.fill]="$index === 0 ? '#f9c74f' : color()" stroke="#fff" stroke-width=".5" />
          @if (!mini()) {
            <text [attr.x]="p.x * 0.68" [attr.y]="p.y + 1.1" text-anchor="middle" font-size="2.9" font-weight="800" fill="#0c1f14">{{ $index + 1 }}</text>
          }
        }
      </svg>
      <app-tactic-layer [(shapes)]="shapes" [editable]="editable()" [tool]="tool()" [color]="strokeColor()" />
    </div>
  `,
  styles: `
    :host { display: block; }
    .board {
      position: relative; aspect-ratio: 68 / 100; border-radius: 12px; overflow: hidden;
      background: repeating-linear-gradient(180deg, #2f8f4e 0 10%, #2a8447 10% 20%);
    }
    .board.mini { border-radius: 8px; }
    .lines { position: absolute; inset: 0; width: 100%; height: 100%; }
  `,
})
export class TacticBoardComponent {
  readonly formation = input.required<string>();
  readonly shapes = model<Shape[]>([]);
  readonly editable = input(false);
  readonly mini = input(false);
  readonly tool = input<Shape['type']>('run');
  readonly strokeColor = input('#ffd60a');
  readonly color = input('#ffffff');

  protected readonly dots = computed(() => spots(this.formation()));
}
