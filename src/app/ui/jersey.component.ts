import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Kit } from '../core/models';

let seq = 0;

@Component({
  selector: 'app-jersey',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (photo() && full()) {
      <div class="photo-full">
        <img [src]="photo()" alt="" crossorigin="anonymous" />
        @if (number() !== null && number() !== undefined) {
          <b [style.color]="kit().numberColor" [style.-webkit-text-stroke]="'1px ' + numStroke()">{{ number() }}</b>
        }
      </div>
    } @else {
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" [attr.aria-label]="'Camiseta ' + (number() ?? '')">
      <defs>
        <clipPath [attr.id]="clipId">
          <path [attr.d]="shirt" />
        </clipPath>
      </defs>
      <g [attr.clip-path]="'url(#' + clipId + ')'">
        <rect width="100" height="100" [attr.fill]="base()" />
        @if (photo()) {
          <image [attr.href]="photo()" x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid slice" crossorigin="anonymous" />
        } @else if (!gk()) {
          @switch (kit().pattern) {
            @case ('stripes') {
              @for (x of [22, 38, 54, 70]; track x) {
                <rect [attr.x]="x" y="0" width="8" height="100" [attr.fill]="kit().secondary" />
              }
            }
            @case ('hoops') {
              @for (y of [30, 50, 70]; track y) {
                <rect x="0" [attr.y]="y" width="100" height="10" [attr.fill]="kit().secondary" />
              }
            }
            @case ('halves') {
              <rect x="50" y="0" width="50" height="100" [attr.fill]="kit().secondary" />
            }
            @case ('sash') {
              <polygon points="62,0 78,0 38,100 22,100" [attr.fill]="kit().secondary" />
            }
          }
        }
        <!-- sombreado de mangas -->
        <path d="M8 22 L30 8 L26 34 L16 40 Z M92 22 L70 8 L74 34 L84 40 Z" fill="#000" opacity=".12" />
      </g>
      <path [attr.d]="shirt" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="2" stroke-linejoin="round" />
      <path d="M40 4 Q50 14 60 4" fill="none" [attr.stroke]="gk() ? '#111' : kit().secondary" stroke-width="4" stroke-linecap="round" />
      @if (number() !== null && number() !== undefined) {
        <text
          x="50"
          y="68"
          text-anchor="middle"
          font-family="'Arial Black', 'Helvetica Neue', Arial, sans-serif"
          font-weight="900"
          [attr.font-size]="String(number()).length > 1 ? 32 : 36"
          [attr.fill]="numColor()"
          [attr.stroke]="numStroke()"
          stroke-width="2.4"
          paint-order="stroke"
        >
          {{ number() }}
        </text>
      }
    </svg>
    }
  `,
  styles: `
    :host { display: block; width: 100%; aspect-ratio: 1; }
    svg { width: 100%; height: 100%; display: block; overflow: visible; filter: drop-shadow(0 2px 2px rgba(0,0,0,.35)); }
    .photo-full { position: relative; width: 100%; height: 100%; border-radius: 18%; overflow: hidden; background: #fff; box-shadow: 0 2px 4px rgba(0,0,0,.35); }
    .photo-full img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .photo-full b { position: absolute; inset: 0; display: grid; place-items: center; font: 900 clamp(10px, 42cqw, 40px)/1 'Arial Black', Arial, sans-serif; }
    :host { container-type: inline-size; }
  `,
})
export class JerseyComponent {
  readonly kit = input.required<Kit>();
  readonly number = input<number | null>(null);
  readonly gk = input(false);

  protected readonly String = String;
  protected readonly clipId = 'shirt-' + ++seq;
  protected readonly shirt = 'M30 8 L40 4 Q50 12 60 4 L70 8 L92 22 L84 40 L74 34 L74 94 L26 94 L26 34 L16 40 L8 22 Z';
  /** Foto subida por el usuario (no aplica al arquero, que usa su color) */
  protected readonly photo = computed(() => (!this.gk() && this.kit().image) || null);
  protected readonly full = computed(() => this.kit().imageMode === 'full');
  protected readonly base = computed(() => (this.gk() ? this.kit().gk : this.kit().primary));
  protected readonly numColor = computed(() => (this.gk() ? contrast(this.kit().gk) : this.kit().numberColor));
  /** Borde del número: claro si el número es oscuro, para que se lea sobre rayas */
  protected readonly numStroke = computed(() => (contrast(this.numColor()) === '#ffffff' ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.55)'));
}

function contrast(hex: string): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = (n >> 16) & 255,
    g = (n >> 8) & 255,
    b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111827' : '#ffffff';
}
