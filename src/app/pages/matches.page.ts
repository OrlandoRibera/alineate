import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { Lineup } from '../core/models';
import { errMsg } from '../core/utils';
import { NewMatchComponent } from '../ui/new-match.component';

/** Partidos: próximos y jugados, cada uno con su copia de la alineación y su lista de asistencia */
import { WhenPipe } from '../core/when';

@Component({
  selector: 'app-matches',
  standalone: true,
  imports: [WhenPipe, RouterLink, DatePipe, NewMatchComponent],
  template: `
    <div class="page">
      <h1>Partidos</h1>
      <p class="sub">Cada partido tiene su propia lista de quién viene y su copia de la alineación del equipo.</p>

      @if (legacy() > 0) {
        <div class="legacy">
          <span>📦 Hay {{ legacy() }} jugadores/alineaciones de antes del login.</span>
          <button type="button" class="primary" (click)="claim()" [disabled]="claiming()">{{ claiming() ? 'Importando…' : 'Importar a mi cuenta' }}</button>
        </div>
      }
      @if (error()) {
        <p class="err">{{ error() }}</p>
      }

      @if (list() === null) {
        <p class="sub">Cargando…</p>
      } @else {
        @if (upcoming().length) {
          <h2>Próximos</h2>
          <ul>
            @for (m of upcoming(); track m.id) {
              <li>
                <a [routerLink]="link(m)" class="info">
                  <span class="cal">
                    @if (m.date) {
                      <b>{{ m.date | when: 'day' }}</b><span>{{ m.date | when: 'month' }}</span>
                    } @else {
                      <b>?</b><span>fecha</span>
                    }
                  </span>
                  <span class="txt">
                    <strong>{{ m.title || 'Partido' }}</strong>
                    <small>
                      @if (m.date) { {{ m.date | when: 'short' }} · }
                      {{ squadName(m) }} · {{ m.source?.name || 'F' + m.format }}
                    </small>
                    <span class="tags">
                      @if (m.shared) { <span class="tag">🔗 Link activo</span> }
                      @if (data.newerSource(m)) { <span class="tag warn">↻ Alineación con cambios</span> }
                    </span>
                  </span>
                </a>
                @if (mine(m)) {
                  <button type="button" class="ghost danger" (click)="remove(m)" aria-label="Eliminar partido">🗑</button>
                }
              </li>
            }
          </ul>
        }
        @if (past().length) {
          <h2>Jugados</h2>
          <ul class="past">
            @for (m of past(); track m.id) {
              <li>
                <a [routerLink]="link(m)" class="info">
                  <span class="cal dim">
                    <b>{{ m.date | when: 'day' }}</b><span>{{ m.date | when: 'month' }}</span>
                  </span>
                  <span class="txt">
                    <strong>{{ m.title || 'Partido' }}</strong>
                    <small>{{ squadName(m) }} · {{ m.source?.name || 'F' + m.format }}</small>
                  </span>
                </a>
                @if (mine(m)) {
                  <button type="button" class="ghost danger" (click)="remove(m)" aria-label="Eliminar partido">🗑</button>
                }
              </li>
            }
          </ul>
        }
        @if (!upcoming().length && !past().length) {
          <div class="empty">
            <span class="big">📅</span>
            <strong>Todavía no hay partidos</strong>
            <span>Crea uno con la alineación de tu equipo y manda el link para que confirmen.</span>
            <button type="button" class="primary" (click)="open.set(true)">Crear partido</button>
          </div>
        }
      }
    </div>

    @if (canCreate()) {
      <button type="button" class="fab" (click)="open.set(true)">+ Partido</button>
    }
    @if (open()) {
      <app-new-match (closed)="open.set(false)" (created)="go($event)" />
    }
  `,
  styles: `
    :host { display: block; padding-bottom: 96px; }
    .sub { color: var(--muted); font-size: 13px; margin: -6px 0 14px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin: 14px 0 6px; }
    .err { color: #ff8a8a; }
    .legacy { display: grid; gap: 10px; padding: 14px; margin-bottom: 14px; border-radius: 14px; background: rgba(198,241,53,.1); border: 1px dashed rgba(198,241,53,.5); font-size: 14px; button { min-height: 44px; } }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    li { display: flex; align-items: center; gap: 8px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 10px; }
    .info { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; color: inherit; text-decoration: none; }
    .cal { width: 46px; flex: none; text-align: center; border-radius: 10px; overflow: hidden; background: #fff; color: #111;
      b { display: block; font: 400 22px/1.25 'Anton', Impact, sans-serif; } span { display: block; background: var(--accent); font-size: 10px; font-weight: 900; text-transform: uppercase; padding: 2px 0; } }
    .cal.dim { opacity: .55; }
    .txt { display: grid; gap: 2px; min-width: 0; strong, small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } small { color: var(--muted); font-size: 12px; text-transform: capitalize; } }
    .tags { display: flex; gap: 8px; flex-wrap: wrap; }
    .tag { font-size: 11px; color: var(--accent); font-weight: 700; } .tag.warn { color: #ffd60a; }
    .past li { opacity: .85; }
    button.ghost { padding: 9px 11px; }
    .empty { display: grid; justify-items: center; gap: 6px; text-align: center; color: var(--muted); padding: 34px 10px; .big { font-size: 38px; } strong { color: var(--text); font-size: 17px; } button { margin-top: 8px; } }
  `,
})
export class MatchesPage implements OnInit {
  protected readonly data = inject(DataService);
  private readonly router = inject(Router);
  protected readonly list = signal<Lineup[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly legacy = signal(0);
  protected readonly claiming = signal(false);
  protected readonly open = signal(false);

  protected readonly canCreate = computed(() => !this.data.squadsLoaded() || !this.data.squads().length || this.data.squads().some((s) => this.data.canEdit(s)));
  protected readonly upcoming = computed(() =>
    (this.list() ?? []).filter((m) => this.data.isUpcoming(m)).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')),
  );
  protected readonly past = computed(() =>
    (this.list() ?? []).filter((m) => !this.data.isUpcoming(m)).sort((a, b) => b.date.localeCompare(a.date)),
  );

  async ngOnInit(): Promise<void> {
    this.data.legacyCount().then((n) => this.legacy.set(n));
    await this.data.ensureSquads();
    await this.load();
  }

  private async load(): Promise<void> {
    try {
      this.list.set(await this.data.listLineups());
    } catch (e) {
      this.error.set(errMsg(e));
      this.list.set([]);
    }
  }

  /** Los jugadores ven el partido en la vista para confirmar */
  protected link(m: Lineup): string[] {
    const sq = this.data.squads().find((s) => s.id === m.squad_id);
    return sq && !this.data.canEdit(sq) ? ['/a', m.id!] : ['/partido', m.id!];
  }

  protected mine(m: Lineup): boolean {
    const sq = this.data.squads().find((s) => s.id === m.squad_id);
    return !sq || (sq.role ?? 'owner') === 'owner';
  }

  protected squadName(m: Lineup): string {
    return this.data.squads().find((s) => s.id === m.squad_id)?.name ?? m.teams[0]?.name ?? '';
  }

  protected go(m: Lineup): void {
    this.open.set(false);
    this.router.navigate(['/partido', m.id]);
  }

  protected async claim(): Promise<void> {
    this.claiming.set(true);
    try {
      await this.data.claimLegacy();
      this.legacy.set(0);
      await this.load();
    } catch (e) {
      this.error.set(errMsg(e));
    } finally {
      this.claiming.set(false);
    }
  }

  protected async remove(m: Lineup): Promise<void> {
    if (!m.id || !confirm(`¿Borrar el partido "${m.title || 'Partido'}" y su lista de asistencia? No se puede deshacer.`)) return;
    try {
      await this.data.deleteLineup(m.id);
      this.list.update((x) => (x ?? []).filter((y) => y.id !== m.id));
    } catch (e) {
      this.error.set(errMsg(e));
    }
  }
}
