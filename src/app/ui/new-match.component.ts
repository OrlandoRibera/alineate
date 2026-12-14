import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataService } from '../core/data.service';
import { Lineup, Squad } from '../core/models';
import { errMsg } from '../core/utils';
import { joinWhen } from '../core/when';

/** Hoja para crear un partido: equipo, alineación, fecha, cancha y rival */
@Component({
  selector: 'app-new-match',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="sheet-backdrop" (click)="closed.emit()"></div>
    <form class="sheet nm" (ngSubmit)="create()" role="dialog" aria-label="Nuevo partido">
      <div class="sheet-head">
        <strong>Nuevo partido</strong>
        <button type="button" class="x" (click)="closed.emit()" aria-label="Cerrar">×</button>
      </div>

      @if (editable().length > 1) {
        <p class="lbl">Equipo</p>
        <div class="chips">
          @for (s of editable(); track s.id) {
            <button type="button" class="chip" [class.on]="squad()?.id === s.id" (click)="pickSquad(s)">{{ s.name }}</button>
          }
        </div>
      }

      <p class="lbl">Alineación</p>
      @if (squad()?.lineups?.length) {
        <div class="chips">
          @for (l of squad()!.lineups; track l.id) {
            <button type="button" class="chip" [class.on]="lineupId() === l.id" (click)="pickedLineup.set(l.id)">
              {{ l.name }} <small>F{{ l.data.format }}</small>
            </button>
          }
        </div>
      } @else {
        <p class="hint">Este equipo todavía no tiene alineaciones: crearemos <b>"Titular"</b> y la armas después.</p>
      }

      <div class="two">
        <label><span>📅 Fecha</span><input name="date" type="date" [(ngModel)]="date" /></label>
        <label><span>🕗 Hora <small>(opcional)</small></span><input name="time" type="time" [(ngModel)]="time" [disabled]="!date" /></label>
      </div>
      <label><span>📍 Cancha</span><input name="place" maxlength="40" placeholder="Ej: Cancha 3" [(ngModel)]="place" /></label>
      <label><span>🆚 Rival <small>(opcional)</small></span><input name="rival" maxlength="28" placeholder="Ej: Los del jueves" [(ngModel)]="rival" /></label>

      <p class="note">El partido guarda una copia de la alineación. Si después la cambias en el equipo, te avisamos para actualizarla.</p>
      <button type="submit" class="primary wide" [disabled]="busy() || !squad()">{{ busy() ? 'Creando…' : 'Crear partido' }}</button>
      @if (error()) {
        <p class="err">{{ error() }}</p>
      }
    </form>
  `,
  styles: `
    .nm { display: grid; gap: 10px; }
    .lbl { margin: 4px 0 -2px; font-size: 12px; color: var(--muted); font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; small { opacity: .7; margin-left: 4px; font-size: 11px; } }
    .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
    label { display: grid; gap: 4px; min-width: 0; span { font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } input { min-width: 0; } }
    .hint, .note { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.4; }
    .note { font-size: 12px; }
    .wide { width: 100%; min-height: 50px; font-size: 16px; }
    .err { color: #ff8a8a; margin: 0; }
  `,
})
export class NewMatchComponent {
  protected readonly data = inject(DataService);
  readonly initialSquad = input<string | null>(null, { alias: 'squad' });
  readonly initialLineup = input<string | null>(null, { alias: 'lineup' });
  readonly closed = output<void>();
  readonly created = output<Lineup>();

  private readonly pickedSquad = signal<string | null>(null);
  /** equipos donde puedo crear partidos (dueño o capitán) */
  protected readonly editable = computed(() => this.data.squads().filter((s) => this.data.canEdit(s)));
  protected readonly squad = computed<Squad | null>(() => {
    const id = this.pickedSquad() ?? this.initialSquad() ?? this.data.currentSquad()?.id;
    return this.editable().find((s) => s.id === id) ?? this.editable()[0] ?? null;
  });
  protected readonly pickedLineup = signal<string | null>(null);
  protected readonly lineupId = computed(() => {
    const ls = this.squad()?.lineups ?? [];
    const want = this.pickedLineup() ?? this.initialLineup();
    return ls.find((l) => l.id === want)?.id ?? ls[0]?.id ?? null;
  });
  protected date = '';
  protected time = '';
  protected place = '';
  protected rival = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // Propone la cancha del último partido de este equipo
    this.data
      .listLineups()
      .then((all) => {
        const last = all.find((m) => m.squad_id === this.squad()?.id && m.place);
        if (last && !this.place) this.place = last.place;
      })
      .catch(() => null);
  }

  protected pickSquad(s: Squad): void {
    this.pickedSquad.set(s.id);
    this.pickedLineup.set(null);
  }

  protected async create(): Promise<void> {
    let sq = this.squad();
    if (!sq) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      let sl = sq.lineups.find((l) => l.id === this.lineupId()) ?? sq.lineups[0];
      if (!sl) {
        sl = await this.data.saveSquadLineup(sq.id, this.data.blankSquadLineup(sq, 'Titular'));
        sq = this.data.squads().find((s) => s.id === sq!.id)!;
      }
      const m = await this.data.createMatch(sq, sl, { date: joinWhen(this.date, this.time), place: this.place, rival: this.rival });
      this.created.emit(m);
    } catch (e) {
      this.error.set(errMsg(e));
    } finally {
      this.busy.set(false);
    }
  }
}
