import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';
import { SquadPreview } from '../core/models';
import { errMsg } from '../core/utils';
import { JerseyComponent } from '../ui/jersey.component';

/** /unirse/:code — invitación a formar parte de un equipo */
@Component({
  selector: 'app-join',
  standalone: true,
  imports: [RouterLink, JerseyComponent],
  template: `
    <div class="wrap">
      @if (loading()) {
        <p class="muted center">Cargando invitación…</p>
      } @else if (!sq()) {
        <div class="card center">
          <span class="big">🔗</span>
          <strong>Esta invitación ya no es válida</strong>
          <p class="muted">Pídele a quien te la mandó un link nuevo.</p>
          <a class="primary" routerLink="/">Ir a alineate</a>
        </div>
      } @else {
        @let s = sq()!;
        <div class="hero">
          @if (s.logo) {
            <img class="logo" [src]="s.logo" alt="" />
          } @else {
            <app-jersey class="kit" [kit]="s.kit" [number]="10" />
          }
          <small>{{ s.owner_name }} te invita a</small>
          <h1>{{ s.name }}</h1>
          <p class="muted">{{ s.players.length }} jugadores · {{ s.members + 1 }} {{ s.members ? 'miembros' : 'miembro' }}</p>
        </div>

        @if (s.role) {
          <div class="card center">
            <strong>✅ Ya eres parte de este equipo</strong>
            <button type="button" class="primary" (click)="open(s.id)">Ver el equipo</button>
          </div>
        } @else if (!auth.loggedIn()) {
          <ul class="perks">
            <li>📅 Te avisamos cuando haya partido</li>
            <li>🙋 Confirmas si vas con un toque</li>
            <li>⚽ Ves la alineación y las tácticas del equipo</li>
          </ul>
          <button type="button" class="google" (click)="login()" [disabled]="busy()">
            <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            Unirme con Google
          </button>
        } @else {
          <section class="card">
            <strong>¿Cuál eres tú?</strong>
            <p class="muted">Así tus confirmaciones quedan con tu nombre.</p>
            <div class="pick">
              @for (p of s.players; track p.id) {
                <button type="button" class="chip" [class.on]="pick() === p.id" [disabled]="p.taken" (click)="pick.set(p.id)">
                  <b>{{ p.number }}</b> {{ p.nickname || p.name }}
                  @if (p.taken) { <small>· ya tiene cuenta</small> }
                </button>
              }
              <button type="button" class="chip ghosty" [class.on]="pick() === 'none'" (click)="pick.set('none')">No estoy en la lista</button>
            </div>
          </section>
          <button type="button" class="primary wide" (click)="join()" [disabled]="busy() || !pick()">
            {{ busy() ? 'Uniéndote…' : pickLabel() }}
          </button>
        }
        @if (error()) {
          <p class="err">{{ error() }}</p>
        }
      }
    </div>
  `,
  styles: `
    .wrap { max-width: 460px; margin: 0 auto; min-height: 100dvh; display: flex; flex-direction: column; justify-content: center; gap: 16px; padding: calc(24px + env(safe-area-inset-top)) 20px calc(24px + env(safe-area-inset-bottom)); }
    .hero { display: grid; justify-items: center; text-align: center; gap: 2px;
      .kit { width: 96px; } .logo { width: 96px; height: 96px; object-fit: contain; }
      small { color: var(--muted); margin-top: 8px; } h1 { margin: 0; font-size: 32px; letter-spacing: -.02em; } }
    .muted { color: var(--muted); margin: 0; font-size: 14px; }
    .center { text-align: center; justify-items: center; }
    .card { display: grid; gap: 8px; padding: 16px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); a, button { text-decoration: none; margin-top: 6px; } }
    .big { font-size: 40px; }
    .pick { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; .chip b { color: var(--accent); } .chip:disabled { opacity: .45; } .ghosty { border-style: dashed; } small { opacity: .7; } }
    .perks { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; li { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 11px 14px; font-weight: 600; } }
    .google { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 54px; border-radius: 14px; border: 0; background: #fff; color: #1f1f1f; font-weight: 800; font-size: 16px; cursor: pointer; svg { width: 22px; height: 22px; } }
    .wide { min-height: 52px; font-size: 16px; }
    .err { color: #ff8a8a; text-align: center; }
  `,
})
export class JoinPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly data = inject(DataService);
  private readonly router = inject(Router);
  readonly code = input.required<string>();

  protected readonly sq = signal<SquadPreview | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly pick = signal<string | null>(null);
  protected readonly pickLabel = computed(() => {
    const id = this.pick();
    const p = this.sq()?.players.find((x) => x.id === id);
    return p ? `Unirme como ${p.nickname || p.name}` : 'Unirme al equipo';
  });

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    try {
      const s = await this.data.squadPreview(this.code());
      this.sq.set(s);
      const me = s?.players.find((p) => p.me);
      if (me) this.pick.set(me.id);
    } catch (e) {
      this.error.set(errMsg(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected async login(): Promise<void> {
    this.busy.set(true);
    try {
      await this.auth.signInWithGoogle(`/unirse/${this.code()}`);
    } catch (e) {
      this.error.set(errMsg(e));
      this.busy.set(false);
    }
  }

  protected async join(): Promise<void> {
    const pick = this.pick();
    this.busy.set(true);
    this.error.set(null);
    try {
      const id = await this.data.joinSquad(this.code(), pick && pick !== 'none' ? pick : null);
      this.data.writeFlag('onboarded');
      this.open(id);
    } catch (e) {
      this.error.set(errMsg(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected open(id: string): void {
    this.data.selectSquad(id);
    this.router.navigate(['/equipo', id]);
  }
}
