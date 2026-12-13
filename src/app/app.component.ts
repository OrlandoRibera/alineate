import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from './core/auth.service';
import { PushService } from './core/push.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    @if (showChrome()) {
      <header class="top">
        <a routerLink="/" class="brand">⚽ <b>alineate</b></a>
        @if (auth.demo) {
          <span class="badge">modo demo</span>
        }
        @if (auth.user(); as u) {
          <button type="button" class="me" (click)="menu.set(true)" [attr.aria-label]="'Cuenta de ' + u.name">
            @if (u.avatar) {
              <img [src]="u.avatar" alt="" referrerpolicy="no-referrer" />
            } @else {
              <span>{{ u.name[0] }}</span>
            }
          </button>
        }
      </header>
    }

    <main [class.with-tabs]="showChrome()"><router-outlet /></main>

    @if (showChrome()) {
      <nav class="tabs" aria-label="Secciones">
        <a routerLink="/" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: true }">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M4 12h16M9 3v4h6V3M9 21v-4h6v4" /><circle cx="12" cy="12" r="2.2" /></svg>
          <span>Alinear</span>
        </a>
        <a routerLink="/jugadores" routerLinkActive="on">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14.2c2.8.3 5 2.6 5 5.8" /></svg>
          <span>Jugadores</span>
        </a>
        <a routerLink="/tacticas" routerLinkActive="on">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 15l3-3 2 2 4-5" /><path d="M14 9h2v2" /><circle cx="7" cy="8" r="1" /></svg>
          <span>Tácticas</span>
        </a>
        <a routerLink="/guardadas" routerLinkActive="on">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" /></svg>
          <span>Mis partidos</span>
        </a>
      </nav>
    }

    @if (menu() && auth.user(); as u) {
      <div class="sheet-backdrop" (click)="menu.set(false)"></div>
      <div class="sheet account" role="dialog" aria-label="Cuenta">
        <div class="who">
          @if (u.avatar) {
            <img [src]="u.avatar" alt="" referrerpolicy="no-referrer" />
          }
          <div><strong>{{ u.name }}</strong><small>{{ u.email }}</small></div>
        </div>
        <a class="ghost row" routerLink="/perfil" (click)="menu.set(false)">🙋 Mi perfil de jugador y avisos</a>
        @if (push.state() === 'off') {
          <button type="button" class="ghost row" (click)="enablePush()" [disabled]="push.busy()">🔔 Activar avisos de confirmaciones</button>
        } @else if (push.state() === 'on') {
          <p class="on-note">🔔 Avisos activados en este celular</p>
        }
        <a class="ghost row" routerLink="/empezar" (click)="menu.set(false)">🧭 Ver el paso a paso</a>
        @if (!auth.demo) {
          <button type="button" class="ghost row danger" (click)="logout()">Cerrar sesión</button>
        }
        <button type="button" class="primary row" (click)="menu.set(false)">Listo</button>
      </div>
    }
  `,
  styles: `
    :host { display: block; min-height: 100dvh; }
    .top { display: flex; align-items: center; gap: 8px; padding: calc(8px + env(safe-area-inset-top)) 16px 6px; }
    .brand { font-size: 17px; letter-spacing: -.01em; color: var(--text); text-decoration: none; }
    .badge { font-size: 11px; font-weight: 700; color: #f9c74f; border: 1px solid rgba(249,199,79,.4); border-radius: 999px; padding: 2px 8px; }
    .me { margin-left: auto; width: 36px; height: 36px; border-radius: 50%; border: 2px solid var(--line); padding: 0; overflow: hidden; background: #24553a; color: var(--text); font-weight: 800; cursor: pointer; }
    .me img { width: 100%; height: 100%; object-fit: cover; display: block; }
    main.with-tabs { padding-bottom: calc(var(--tabbar) + env(safe-area-inset-bottom)); }
    .tabs {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 30;
      display: grid; grid-template-columns: repeat(4, 1fr);
      height: calc(var(--tabbar) + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom);
      background: rgba(8, 20, 13, .94); backdrop-filter: blur(12px); border-top: 1px solid var(--line);
    }
    .tabs a { display: grid; place-items: center; align-content: center; gap: 2px; color: var(--muted); text-decoration: none; font-size: 10.5px; font-weight: 700; }
    .tabs svg { width: 23px; height: 23px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .tabs a.on { color: var(--accent); }
    .account { gap: 8px; }
    .who { display: flex; gap: 12px; align-items: center; padding: 6px 0 10px; }
    .who img { width: 48px; height: 48px; border-radius: 50%; }
    .who div { display: grid; }
    .who small { color: var(--muted); }
    .on-note { margin: 6px 0 0; text-align: center; color: var(--accent); font-size: 13px; font-weight: 700; }
    .row { display: block; text-align: center; text-decoration: none; min-height: 48px; line-height: 26px; margin-top: 6px; }
  `,
})
export class AppComponent {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly menu = signal(false);
  protected readonly push = inject(PushService);

  protected async enablePush(): Promise<void> {
    try {
      await this.push.enable();
    } catch {
      /* el detalle se ve en Mi perfil */
    }
  }

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: '/' },
  );

  /** Sin barra de navegación en el login ni en un link compartido visto por alguien sin sesión */
  protected showChrome(): boolean {
    const u = this.url();
    if (u.startsWith('/login')) return false;
    if (u.startsWith('/a/') && !this.auth.loggedIn()) return false;
    return true;
  }

  protected async logout(): Promise<void> {
    this.menu.set(false);
    await this.push.forget();
    await this.auth.signOut();
    this.router.navigateByUrl('/login');
  }
}
