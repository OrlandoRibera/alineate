import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toPng } from 'html-to-image';
import { DataService } from '../core/data.service';
import { placed } from '../core/formations';
import { Lineup, PlayerSnap } from '../core/models';
import { JerseyComponent } from './jersey.component';

export interface SlotRef {
  team: number;
  slot: number; // -1 = suplente nuevo
}

@Component({
  selector: 'app-pitch',
  standalone: true,
  imports: [JerseyComponent, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card" #card [class.vs]="lineup().teams.length === 2">
      <header class="head">
        <div class="ball">⚽</div>
        <div class="titles">
          <h2>{{ lineup().title || 'Partido con amigos' }}</h2>
          @if (lineup().date || lineup().place) {
            <p>
              @if (lineup().date) {
                {{ lineup().date | date: "EEE d MMM · HH:mm" : undefined : 'es' }}
              }
              @if (lineup().date && lineup().place) {
                ·
              }
              {{ lineup().place }}
            </p>
          }
        </div>
        <div class="fmt">F{{ lineup().format }}</div>
      </header>

      @if (lineup().teams.length === 2) {
        <div class="team-bar top">
          <span class="dot" [style.background]="lineup().teams[1].kit.primary"></span>{{ lineup().teams[1].name }}
          <small>{{ lineup().teams[1].formation }}</small>
        </div>
      }

      <div class="pitch" [class.big]="lineup().format >= 9">
        <svg class="lines" viewBox="0 0 68 105" preserveAspectRatio="none" aria-hidden="true">
          <g fill="none" stroke="rgba(255,255,255,.55)" stroke-width=".45">
            <rect x="1.5" y="1.5" width="65" height="102" />
            <line x1="1.5" y1="52.5" x2="66.5" y2="52.5" />
            <circle cx="34" cy="52.5" r="9.15" />
            <rect x="13.84" y="1.5" width="40.32" height="16.5" />
            <rect x="24.84" y="1.5" width="18.32" height="5.5" />
            <rect x="13.84" y="87" width="40.32" height="16.5" />
            <rect x="24.84" y="98" width="18.32" height="5.5" />
            <path d="M26.7 18 A9.15 9.15 0 0 0 41.3 18" />
            <path d="M26.7 87 A9.15 9.15 0 0 1 41.3 87" />
          </g>
          <g fill="rgba(255,255,255,.6)">
            <circle cx="34" cy="52.5" r=".6" />
            <circle cx="34" cy="12.5" r=".5" />
            <circle cx="34" cy="92.5" r=".5" />
          </g>
        </svg>

        @for (team of tokens(); track $index; let ti = $index) {
          @for (t of team; track $index; let si = $index) {
            <button
              type="button"
              class="tok"
              [class.empty]="!t.p"
              [class.sel]="selected()?.team === ti && selected()?.slot === si"
              [style.left.%]="t.x"
              [style.top.%]="t.y"
              [disabled]="!editable()"
              (click)="pick.emit({ team: ti, slot: si })"
            >
              @if (lineup().display === 'photo' && t.p?.photo) {
                <span class="avatar">
                  <img [src]="t.p!.photo" alt="" crossorigin="anonymous" />
                  <b [style.background]="si === 0 ? lineup().teams[ti].kit.gk : lineup().teams[ti].kit.primary"
                     [style.color]="lineup().teams[ti].kit.numberColor">{{ t.p!.number }}</b>
                </span>
              } @else {
                <app-jersey [kit]="lineup().teams[ti].kit" [number]="t.p ? t.p.number : null" [gk]="si === 0" />
              }
              <span class="name">{{ t.p ? t.p.nickname || t.p.name : editable() ? (si === 0 ? '+ Arquero' : '+') : '' }}</span>
            </button>
          }
        }
      </div>

      <div class="team-bar bottom">
        <span class="dot" [style.background]="lineup().teams[0].kit.primary"></span>{{ lineup().teams[0].name }}
        <small>{{ lineup().teams[0].formation }}</small>
      </div>

      @if (hasBench()) {
        <div class="bench">
          @for (team of lineup().teams; track $index; let ti = $index) {
            @if (team.bench.length) {
              <div class="bench-row">
                <span class="lbl">{{ lineup().teams.length === 2 ? team.name : 'Suplentes' }}</span>
                @for (id of team.bench; track id) {
                  @if (resolve(id); as p) {
                    <span class="sub">
                      <b [style.background]="team.kit.primary" [style.color]="team.kit.numberColor">{{ p.number }}</b>
                      {{ p.nickname || p.name }}
                    </span>
                  }
                }
              </div>
            }
          }
        </div>
      }
      <footer class="foot">alineate</footer>
    </div>
  `,
  styleUrl: './pitch.component.scss',
})
export class PitchComponent {
  private readonly data = inject(DataService);
  readonly lineup = input.required<Lineup>();
  readonly editable = input(false);
  readonly selected = input<SlotRef | null>(null);
  readonly pick = output<SlotRef>();

  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');

  protected readonly tokens = computed(() => {
    const l = this.lineup();
    return l.teams.map((team, ti) =>
      placed(team.formation, ti, l.teams.length).map((s, si) => ({
        ...s,
        p: team.slots[si] ? this.resolve(team.slots[si]!) : null,
      })),
    );
  });

  protected readonly hasBench = computed(() => this.lineup().teams.some((t) => t.bench.length > 0));

  resolve(id: string): PlayerSnap | null {
    return this.data.playerMap().get(id) ?? this.lineup().snap[id] ?? null;
  }

  async toBlob(): Promise<Blob> {
    const el = this.card().nativeElement;
    await document.fonts?.ready;
    // primera pasada "calienta" las imágenes en Safari iOS
    await toPng(el, { pixelRatio: 1, cacheBust: false }).catch(() => null);
    const url = await toPng(el, { pixelRatio: 2.5, cacheBust: false, backgroundColor: '#0c1f14' });
    return (await fetch(url)).blob();
  }
}
