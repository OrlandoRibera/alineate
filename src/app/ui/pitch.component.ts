import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toPng } from 'html-to-image';
import { DataService } from '../core/data.service';
import { mapSpot, placed } from '../core/formations';
import { Availability, Lineup, Look, PlayerSnap } from '../core/models';
import { JerseyComponent } from './jersey.component';
import { TacticLayerComponent } from './tactic-layer.component';

export interface SlotRef {
  team: number;
  slot: number; // -1 = suplente nuevo
}

@Component({
  selector: 'app-pitch',
  standalone: true,
  imports: [JerseyComponent, DatePipe, TacticLayerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card" #card [class.vs]="lineup().teams.length === 2" [class.story]="look().format === 'story'" [class.light]="look().theme === 'light'">
      <header class="head" [class.tappable]="editable()" (click)="editable() && editInfo.emit()">
        @if (look().logo) {
          <img class="logo" [src]="look().logo" alt="" crossorigin="anonymous" />
        } @else {
          <div class="ball">⚽</div>
        }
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

      <div class="pitch" #pitchEl [class.big]="lineup().format >= 9" [class.dragging]="!!drag()">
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

        @if (lineup().tactic && lineup().showTactic) {
          <app-tactic-layer [shapes]="lineup().tactic!.shapes" [team]="lineup().tactic!.team" [teamCount]="lineup().teams.length" />
          @for (e of extras(); track $index) {
            <span [class]="'extra ' + e.kind" [style.left.%]="e.x" [style.top.%]="e.y">{{ e.kind === 'ball' ? '⚽' : '' }}</span>
          }
        }

        @for (team of tokens(); track $index; let ti = $index) {
          @for (t of team; track $index; let si = $index) {
            <button
              type="button"
              class="tok"
              [class.empty]="!t.p"
              [class.sel]="selected()?.team === ti && selected()?.slot === si"
              [style.left.%]="t.x"
              [style.top.%]="t.y"
              [class.drag-src]="drag()?.from?.team === ti && drag()?.from?.slot === si"
              [class.drag-over]="over() === ti + '-' + si"
              [class.grab]="editable() && !!t.p"
              [attr.data-slot]="ti + '-' + si"
              [attr.aria-label]="(t.p ? t.p.name : 'Posición vacía') + (si === 0 ? ' (arquero)' : '')"
              [disabled]="!editable()"
              (pointerdown)="down($event, ti, si, !!t.p)"
              (click)="tap(ti, si)"
            >
              @if (lineup().display === 'photo' && t.p?.photo) {
                <span class="avatar">
                  <img [src]="t.p!.photo" alt="" crossorigin="anonymous" />
                  <b [style.background]="si === 0 ? lineup().teams[ti].kit.gk : lineup().teams[ti].kit.primary"
                     [style.color]="lineup().teams[ti].kit.numberColor">{{ t.p!.number }}</b>
                </span>
              } @else if (t.p) {
                <app-jersey [kit]="lineup().teams[ti].kit" [number]="t.p.number" [gk]="si === 0" />
              } @else {
                <span class="slot-empty" [class.gk]="si === 0">{{ editable() ? '+' : '' }}</span>
              }
              <span class="name">{{ t.p ? t.p.nickname || t.p.name : editable() && si === 0 ? 'Arquero' : '' }}</span>
              @if (t.id && availability()[t.id]; as st) {
                <i class="av" [attr.data-st]="st" [attr.aria-label]="AV_LABEL[st]">{{ AV_ICON[st] }}</i>
              }
            </button>
          }
        }

        @if (drag(); as d) {
          <div class="ghost" [style.left.px]="d.x" [style.top.px]="d.y">
            <app-jersey [kit]="lineup().teams[d.from.team].kit" [number]="d.number" [gk]="d.from.slot === 0" />
          </div>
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
                    <span class="sub" [attr.data-st]="availability()[id] || null">
                      <b [style.background]="team.kit.primary" [style.color]="team.kit.numberColor">{{ p.number }}</b>
                      {{ p.nickname || p.name }}
                      @if (availability()[id]; as st) {
                        <span class="st">{{ AV_ICON[st] }}</span>
                      }
                    </span>
                  }
                }
              </div>
            }
          }
        </div>
      }
      @if (lineup().tactic && lineup().showTactic) {
        <div class="tactic-note">📋 <b>{{ lineup().tactic!.name }}</b></div>
      }
      <footer class="foot">{{ look().format === 'story' ? 'alineate.vercel.app' : 'alineate' }}</footer>
    </div>
  `,
  styleUrl: './pitch.component.scss',
})
export class PitchComponent {
  private readonly data = inject(DataService);
  readonly lineup = input.required<Lineup>();
  readonly editable = input(false);
  readonly selected = input<SlotRef | null>(null);
  readonly availability = input<Record<string, Availability>>({});
  /** estilo de la imagen; si no se pasa se usa el guardado en la alineación */
  readonly lookOverride = input<Look | null>(null, { alias: 'look' });
  protected readonly look = computed<Look>(() => this.lookOverride() ?? this.lineup().look ?? { format: 'post', theme: 'dark' });
  protected readonly AV_ICON: Record<Availability, string> = { si: '✓', duda: '?', no: '✕' };
  protected readonly AV_LABEL: Record<Availability, string> = { si: 'Confirmado', duda: 'En duda', no: 'No viene' };
  readonly pick = output<SlotRef>();
  readonly swap = output<{ a: SlotRef; b: SlotRef }>();
  readonly editInfo = output<void>();

  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly pitchEl = viewChild.required<ElementRef<HTMLElement>>('pitchEl');

  /** Arrastre: mantener y mover un jugador para soltarlo sobre otra posición */
  protected readonly drag = signal<{ from: SlotRef; x: number; y: number; number: number | null } | null>(null);
  protected readonly over = signal<string | null>(null);
  private start: { ref: SlotRef; x: number; y: number } | null = null;
  private suppressClick = false;

  protected down(e: PointerEvent, team: number, slot: number, filled: boolean): void {
    if (!this.editable() || !filled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.start = { ref: { team, slot }, x: e.clientX, y: e.clientY };
  }

  @HostListener('window:pointermove', ['$event'])
  protected move(e: PointerEvent): void {
    if (!this.start) return;
    const dx = e.clientX - this.start.x;
    const dy = e.clientY - this.start.y;
    if (!this.drag() && Math.hypot(dx, dy) < 8) return;
    const rect = this.pitchEl().nativeElement.getBoundingClientRect();
    if (!this.drag()) {
      const id = this.lineup().teams[this.start.ref.team].slots[this.start.ref.slot];
      this.drag.set({ from: this.start.ref, x: 0, y: 0, number: id ? (this.resolve(id)?.number ?? null) : null });
      navigator.vibrate?.(8);
    }
    this.drag.update((d) => (d ? { ...d, x: e.clientX - rect.left, y: e.clientY - rect.top } : d));
    this.over.set(this.slotAt(e.clientX, e.clientY));
  }

  @HostListener('window:pointerup', ['$event'])
  protected up(e: PointerEvent): void {
    const d = this.drag();
    this.start = null;
    if (!d) return;
    // el click que sigue al soltar no debe abrir la hoja
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false), 50);
    const target = this.slotAt(e.clientX, e.clientY);
    this.drag.set(null);
    this.over.set(null);
    if (!target) return;
    const [team, slot] = target.split('-').map(Number);
    if (team === d.from.team && slot === d.from.slot) return;
    navigator.vibrate?.(15);
    this.swap.emit({ a: d.from, b: { team, slot } });
  }

  @HostListener('window:pointercancel')
  protected cancel(): void {
    this.start = null;
    this.drag.set(null);
    this.over.set(null);
  }

  protected tap(team: number, slot: number): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    this.pick.emit({ team, slot });
  }

  private slotAt(x: number, y: number): string | null {
    const el = document.elementFromPoint(x, y)?.closest('[data-slot]');
    return el?.getAttribute('data-slot') ?? null;
  }

  protected readonly tokens = computed(() => {
    const l = this.lineup();
    return l.teams.map((team, ti) =>
      placed(team.formation, ti, l.teams.length, l.showTactic && l.tactic?.team === ti ? l.tactic.positions : null).map((s, si) => ({
        ...s,
        id: team.slots[si],
        p: team.slots[si] ? this.resolve(team.slots[si]!) : null,
      })),
    );
  });

  /** Rivales y pelota de la táctica, ubicados en la mitad del equipo correspondiente */
  protected readonly extras = computed(() => {
    const l = this.lineup();
    const t = l.tactic;
    if (!t || !l.showTactic) return [];
    return (t.extras ?? []).map((e) => ({ kind: e.kind, ...mapSpot(e, t.team, l.teams.length) }));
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
    // siempre 1080 px de ancho, sin importar el tamaño de la pantalla
    const ratio = Math.min(4, 1080 / Math.max(1, el.offsetWidth));
    const bg = this.look().theme === 'light' ? '#eef2ea' : '#0c1f14';
    const url = await toPng(el, { pixelRatio: ratio, cacheBust: false, backgroundColor: bg });
    return (await fetch(url)).blob();
  }
}
