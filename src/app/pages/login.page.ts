import { Component, OnInit, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { errMsg } from '../core/utils';
import { TacticDemoComponent } from '../ui/tactic-demo.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [TacticDemoComponent],
  template: `
    <div class="wrap">
      <div class="hero">
        <h1>⚽ alineate</h1>
        <p>Arma la alineación con tus amigos, confirma quién va y compártela en el chat.</p>
      </div>
      <figure class="demo">
        <app-tactic-demo />
        <figcaption>
          <b>🎬 Jugadas animadas</b>
          <span>Dibuja cada paso y compártela como GIF en el grupo.</span>
        </figcaption>
      </figure>
      <ul class="perks">
        <li>👕 Camisetas a tu gusto, hasta con foto</li>
        <li>✅ Tus amigos confirman si van desde el link</li>
        <li>🔥 Afiches del partido con los colores de tu equipo</li>
      </ul>
      <button type="button" class="google" (click)="signIn()" [disabled]="busy()">
        <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        {{ busy() ? 'Abriendo Google…' : 'Continuar con Google' }}
      </button>
      @if (error()) {
        <p class="err">{{ error() }}</p>
      }
      <p class="fine">Tus jugadores y alineaciones quedan guardados en tu cuenta.</p>
    </div>
  `,
  styles: `
    .wrap { max-width: 440px; margin: 0 auto; min-height: 100dvh; display: flex; flex-direction: column; justify-content: center; padding: calc(24px + env(safe-area-inset-top)) 22px calc(24px + env(safe-area-inset-bottom)); }
    .demo { display: flex; align-items: center; gap: 14px; margin: 0 0 18px; padding: 12px; border-radius: 18px; background: var(--card); border: 1px solid var(--line); }
    .demo app-tactic-demo { width: 44%; max-width: 170px; flex: none; }
    figcaption { display: grid; gap: 6px; b { font-size: 16px; } span { color: var(--muted); font-size: 14px; line-height: 1.4; } }
    h1 { text-align: center; font-size: 34px; letter-spacing: -.03em; margin: 8px 0 6px; }
    .hero p { text-align: center; color: var(--muted); line-height: 1.45; margin: 0 0 18px; }
    .perks { list-style: none; padding: 0; margin: 0 0 22px; display: grid; gap: 8px; }
    .perks li { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 10px 14px; font-weight: 600; font-size: 14.5px; }
    .google { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 54px; border-radius: 14px; border: 0; background: #fff; color: #1f1f1f; font-weight: 800; font-size: 16px; cursor: pointer; }
    .google svg { width: 22px; height: 22px; }
    .google:disabled { opacity: .7; }
    .err { color: #ff8a8a; text-align: center; }
    .fine { text-align: center; color: var(--muted); font-size: 12px; margin-top: 14px; }
  `,
})
export class LoginPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly next = input<string>();
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    if (this.auth.loggedIn()) this.router.navigateByUrl(this.next() || '/');
  }

  protected async signIn(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.signInWithGoogle(this.next() || '/');
    } catch (e) {
      this.error.set('No se pudo abrir Google: ' + errMsg(e));
      this.busy.set(false);
    }
  }
}
