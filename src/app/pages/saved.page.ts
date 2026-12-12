import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { Lineup } from '../core/models';
import { errMsg } from '../core/utils';

@Component({
  selector: 'app-saved',
  standalone: true,
  imports: [RouterLink, DatePipe],
  template: `
    <div class="page">
      <h1>Mis partidos</h1>
      <p class="sub">Tus alineaciones quedan guardadas en tu cuenta.</p>

      @if (legacy() > 0) {
        <div class="legacy">
          <span>📦 Hay {{ legacy() }} jugadores/alineaciones de antes del login.</span>
          <button type="button" class="primary" (click)="claim()" [disabled]="claiming()">{{ claiming() ? 'Importando…' : 'Importar a mi cuenta' }}</button>
        </div>
      }
      @if (error()) {
        <p class="err">{{ error() }}</p>
      }
      @if (info()) {
        <p class="ok">{{ info() }}</p>
      }
      @if (list() === null) {
        <p class="sub">Cargando…</p>
      } @else {
        <ul>
          @for (l of list(); track l.id) {
            <li>
              <a [routerLink]="['/editar', l.id]" class="info">
                <strong>{{ l.title || 'Sin nombre' }}</strong>
                <small>
                  F{{ l.format }} · {{ l.teams.length === 2 ? l.teams[0].name + ' vs ' + l.teams[1].name : l.teams[0].name }}
                  @if (l.date) {
                    · {{ l.date | date: 'd MMM HH:mm' }}
                  }
                </small>
                @if (l.shared) {
                  <span class="tag">🔗 Link activo</span>
                }
              </a>
              @if (l.shared) {
                <a class="ghost" [routerLink]="['/a', l.id]" aria-label="Ver confirmaciones">✅</a>
              }
              <button type="button" class="ghost danger" (click)="remove(l)" aria-label="Eliminar">🗑</button>
            </li>
          } @empty {
            <li class="empty">
              <span class="big">📋</span>
              <strong>Todavía no guardas partidos</strong>
              <a class="primary" routerLink="/">Armar una alineación</a>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .sub { color: var(--muted); font-size: 13px; margin: -6px 0 14px; }
    .err { color: #ff8a8a; }
    .ok { color: var(--accent); font-weight: 700; }
    .legacy { display: grid; gap: 10px; padding: 14px; margin-bottom: 14px; border-radius: 14px; background: rgba(198,241,53,.1); border: 1px dashed rgba(198,241,53,.5); font-size: 14px; }
    .legacy button { min-height: 44px; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    li { display: flex; align-items: center; gap: 8px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 10px; }
    .info { flex: 1; min-width: 0; display: grid; gap: 2px; color: inherit; text-decoration: none;
      strong, small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } small { color: var(--muted); font-size: 12px; } }
    .tag { font-size: 11px; color: var(--accent); font-weight: 700; }
    a.ghost, button.ghost { text-decoration: none; padding: 9px 11px; }
    .empty { flex-direction: column; color: var(--muted); padding: 34px 10px; text-align: center; .big { font-size: 36px; } strong { color: var(--text); } a { text-decoration: none; margin-top: 6px; } }
  `,
})
export class SavedPage implements OnInit {
  private readonly data = inject(DataService);
  protected readonly list = signal<Lineup[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly legacy = signal(0);
  protected readonly claiming = signal(false);
  protected readonly info = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    this.data.legacyCount().then((n) => this.legacy.set(n));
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

  protected async claim(): Promise<void> {
    this.claiming.set(true);
    try {
      const r = await this.data.claimLegacy();
      this.legacy.set(0);
      this.error.set(null);
      await this.load();
      alertLike(`Importados: ${r.players} jugadores y ${r.lineups} alineaciones ✅`, this.info);
    } catch (e) {
      this.error.set(errMsg(e));
    } finally {
      this.claiming.set(false);
    }
  }

  protected async remove(l: Lineup): Promise<void> {
    if (!l.id || !confirm(`¿Borrar "${l.title || 'Sin nombre'}"? No se puede deshacer.`)) return;
    try {
      await this.data.deleteLineup(l.id);
      this.list.update((x) => (x ?? []).filter((y) => y.id !== l.id));
    } catch (e) {
      this.error.set(errMsg(e));
    }
  }
}

function alertLike(text: string, sink: { set(v: string | null): void }): void {
  sink.set(text);
  setTimeout(() => sink.set(null), 4000);
}
