import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DataService } from './core/data.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="top">
      <a routerLink="/" class="brand">⚽ <b>alineate</b></a>
      <nav>
        <a routerLink="/" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: true }">Alinear</a>
        <a routerLink="/jugadores" routerLinkActive="on">Jugadores</a>
        <a routerLink="/guardadas" routerLinkActive="on">Guardadas</a>
      </nav>
    </header>
    @if (!data.online) {
      <p class="offline">Modo local: los datos quedan solo en este dispositivo.</p>
    }
    <router-outlet />
  `,
  styles: `
    .top {
      position: sticky; top: 0; z-index: 15;
      display: flex; align-items: center; gap: 10px;
      padding: calc(10px + env(safe-area-inset-top)) 14px 10px;
      background: rgba(8, 20, 13, .9); backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--line);
      margin-bottom: 12px;
    }
    .brand { color: var(--text); text-decoration: none; font-size: 17px; white-space: nowrap; b { letter-spacing: -.02em; } }
    nav { margin-left: auto; display: flex; gap: 2px; }
    nav a { color: var(--muted); text-decoration: none; font-weight: 700; font-size: 14px; padding: 7px 9px; border-radius: 9px; }
    nav a.on { color: #0c1f14; background: var(--accent); }
    .offline { text-align: center; font-size: 12px; color: #f9c74f; margin: -4px 0 8px; }
  `,
})
export class AppComponent {
  protected readonly data = inject(DataService);
}
