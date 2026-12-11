import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DataService } from './core/data.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="top">
      <span class="brand">⚽ <b>alineate</b></span>
      @if (!data.online) {
        <span class="badge">modo local</span>
      }
    </header>

    <main><router-outlet /></main>

    <nav class="tabs" aria-label="Secciones">
      <a routerLink="/" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: true }">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M4 12h16M9 3v4h6V3M9 21v-4h6v4" /><circle cx="12" cy="12" r="2.2" /></svg>
        <span>Alinear</span>
      </a>
      <a routerLink="/jugadores" routerLinkActive="on">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14.2c2.8.3 5 2.6 5 5.8" /></svg>
        <span>Jugadores</span>
      </a>
      <a routerLink="/guardadas" routerLinkActive="on">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" /></svg>
        <span>Guardadas</span>
      </a>
    </nav>
  `,
  styles: `
    :host { display: block; min-height: 100dvh; }
    .top {
      display: flex; align-items: center; gap: 8px;
      padding: calc(8px + env(safe-area-inset-top)) 16px 6px;
    }
    .brand { font-size: 17px; letter-spacing: -.01em; }
    .badge {
      margin-left: auto; font-size: 11px; font-weight: 700; color: #f9c74f;
      border: 1px solid rgba(249, 199, 79, .4); border-radius: 999px; padding: 2px 8px;
    }
    main { padding-bottom: calc(var(--tabbar) + env(safe-area-inset-bottom)); }
    .tabs {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 30;
      display: grid; grid-template-columns: repeat(3, 1fr);
      height: calc(var(--tabbar) + env(safe-area-inset-bottom));
      padding-bottom: env(safe-area-inset-bottom);
      background: rgba(8, 20, 13, .94); backdrop-filter: blur(12px);
      border-top: 1px solid var(--line);
    }
    .tabs a {
      display: grid; place-items: center; align-content: center; gap: 2px;
      color: var(--muted); text-decoration: none; font-size: 11px; font-weight: 700;
      -webkit-tap-highlight-color: transparent;
    }
    .tabs svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .tabs a.on { color: var(--accent); }
    .tabs a.on svg { stroke-width: 2.2; }
  `,
})
export class AppComponent {
  protected readonly data = inject(DataService);
}
