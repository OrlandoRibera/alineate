import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { Lineup } from '../core/models';
import { daysLeft, errMsg } from '../core/utils';

@Component({
  selector: 'app-saved',
  standalone: true,
  imports: [RouterLink, DatePipe],
  template: `
    <div class="page">
      <h1>Guardadas</h1>
      <p class="sub">Cada alineación se borra sola 7 días después de crearla.</p>
      @if (error()) {
        <p class="err">{{ error() }}</p>
      }
      @if (list() === null) {
        <p class="sub">Cargando…</p>
      } @else {
        <ul>
          @for (l of list(); track l.id) {
            <li>
              <a [routerLink]="['/a', l.id]" class="info">
                <strong>{{ l.title || 'Sin nombre' }}</strong>
                <small>
                  F{{ l.format }} · {{ l.teams.length === 2 ? l.teams[0].name + ' vs ' + l.teams[1].name : l.teams[0].name }}
                  @if (l.date) { · {{ l.date | date: 'd MMM HH:mm' }} }
                </small>
              </a>
              <span class="left">{{ left(l) }}d</span>
              <a class="ghost" [routerLink]="['/editar', l.id]">Editar</a>
              <button type="button" class="ghost danger" (click)="remove(l)" aria-label="Eliminar">🗑</button>
            </li>
          } @empty {
            <li class="empty">No hay alineaciones guardadas esta semana.</li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .sub { color: var(--muted); font-size: 13px; margin: -6px 0 14px; }
    .err { color: #ff8a8a; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    li { display: flex; align-items: center; gap: 8px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 10px; }
    .info { flex: 1; min-width: 0; display: grid; color: inherit; text-decoration: none;
      strong, small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } small { color: var(--muted); font-size: 12px; } }
    .left { font-size: 12px; font-weight: 800; color: var(--accent); }
    a.ghost { text-decoration: none; font-size: 13px; padding: 8px 10px; }
    button.ghost { padding: 8px 10px; }
    .empty { justify-content: center; color: var(--muted); padding: 30px; }
  `,
})
export class SavedPage implements OnInit {
  private readonly data = inject(DataService);
  protected readonly list = signal<Lineup[] | null>(null);
  protected readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.list.set(await this.data.listLineups());
    } catch (e) {
      this.error.set(errMsg(e));
      this.list.set([]);
    }
  }

  protected left(l: Lineup): number {
    return daysLeft(l.expires_at) ?? 7;
  }

  protected async remove(l: Lineup): Promise<void> {
    if (!l.id || !confirm(`¿Borrar "${l.title || 'Sin nombre'}"?`)) return;
    try {
      await this.data.deleteLineup(l.id);
      this.list.update((x) => (x ?? []).filter((y) => y.id !== l.id));
    } catch (e) {
      this.error.set(errMsg(e));
    }
  }
}
