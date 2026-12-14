import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';
import { MyProfile, POSITIONS } from '../core/models';
import { PushService } from '../core/push.service';
import { InstallService } from '../core/install.service';
import { errMsg, resizePhoto } from '../core/utils';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="page">
      <h1>Mi perfil de jugador</h1>
      <p class="sub">Así te ven tus amigos en sus alineaciones. El nombre y la posición los define quien organiza.</p>

      @if (list() === null) {
        <p class="sub">Cargando…</p>
      } @else {
        @for (p of list(); track p.id) {
          <section class="card">
            <p class="owner">En el plantel de <b>{{ p.owner_name }}</b></p>
            <div class="row">
              <label class="photo">
                @if (previews()[p.id] || p.photo) {
                  <img [src]="previews()[p.id] || p.photo" alt="" />
                } @else {
                  <span class="ph">{{ p.name[0] }}</span>
                }
                <span class="change">📷 {{ p.photo ? 'Cambiar' : 'Subir foto' }}</span>
                <input type="file" accept="image/*" hidden (change)="pick(p, $event)" />
              </label>
              <div class="fields">
                <strong>{{ p.name }}</strong>
                <small>{{ posLabel(p.position) }}</small>
                <div class="two">
                  <label><span>Apodo</span><input maxlength="20" placeholder="Opcional" [(ngModel)]="p.nickname" /></label>
                  <label><span>Número</span><input type="number" inputmode="numeric" min="0" max="99" [(ngModel)]="p.number" /></label>
                </div>
              </div>
            </div>
            <div class="btns">
              <button type="button" class="ghost" (click)="release(p)">Desvincular</button>
              <button type="button" class="primary" (click)="save(p)" [disabled]="p.number == null || p.number < 0 || p.number > 99">Guardar</button>
            </div>
          </section>
        } @empty {
          <section class="empty">
            <span class="big">🙋</span>
            <strong>Todavía no estás vinculado a ningún jugador</strong>
            @if (data.players().length) {
              <p>¿Cuál eres tú en tu plantel?</p>
              <div class="pick-me">
                @for (pl of freePlayers(); track pl.id) {
                  <button type="button" class="chip" (click)="claimOwn(pl.id)" [disabled]="claiming()">
                    <span class="n">{{ pl.number }}</span>{{ pl.nickname || pl.name }}
                  </button>
                }
              </div>
              <p class="hint">¿No estás en la lista? <a routerLink="/jugadores">Agrégate</a> y marca <b>"Este soy yo"</b>.</p>
            } @else {
              <p><a routerLink="/jugadores">Agrégate como jugador</a> y marca <b>"Este soy yo"</b>, o toca ese botón junto a tu nombre en el link de un partido de un amigo.</p>
            }
          </section>
        }
      }

      <section class="card notif">
        <h2>🔔 Avisos</h2>
        @switch (push.state()) {
          @case ('on') {
            <p>Te avisamos cuando alguien confirma, duda o se baja de tus partidos.</p>
            <button type="button" class="ghost" (click)="push.disable()" [disabled]="push.busy()">Desactivar en este celular</button>
          }
          @case ('off') {
            <p>Recibe un aviso cuando tus amigos respondan si van al partido.</p>
            <button type="button" class="primary" (click)="enablePush()" [disabled]="push.busy()">Activar avisos</button>
          }
          @case ('ios-install') {
            <p>En iPhone los avisos llegan solo con la app instalada en el inicio. Son 3 toques:</p>
            <button type="button" class="primary" (click)="install.start()">📲 Cómo instalarla</button>
          }
          @case ('denied') {
            <p>Los avisos están bloqueados. En iPhone: <b>Ajustes → Notificaciones → alineate</b>. En Android: mantén presionado el ícono → <b>Información de la app → Notificaciones</b>.</p>
          }
          @case ('unsupported') {
            <p>Este navegador no permite avisos. Prueba con Chrome en Android o con la app instalada en iPhone.</p>
          }
          @default {
            <p>Revisando…</p>
          }
        }
      </section>

      <a class="back" routerLink="/">← Volver</a>
    </div>
    @if (toast()) {
      <div class="toast">{{ toast() }}</div>
    }
  `,
  styles: `
    .sub { color: var(--muted); font-size: 13px; margin: -6px 0 14px; line-height: 1.4; }
    .card { background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 14px; margin-bottom: 12px; }
    .owner { margin: 0 0 10px; font-size: 12px; color: var(--muted); }
    .row { display: flex; gap: 14px; }
    .photo { display: grid; justify-items: center; gap: 6px; cursor: pointer; flex: none; }
    .photo img, .ph { width: 86px; height: 86px; border-radius: 50%; object-fit: cover; border: 2px dashed rgba(198,241,53,.5); }
    .ph { display: grid; place-items: center; background: #24553a; font-size: 30px; font-weight: 800; text-transform: uppercase; }
    .change { font-size: 12px; color: var(--accent); }
    .fields { flex: 1; display: grid; gap: 4px; align-content: start; small { color: var(--muted); } }
    .two { display: grid; grid-template-columns: 1fr 76px; gap: 8px; margin-top: 4px; }
    label { display: grid; gap: 4px; span { font-size: 12px; color: var(--muted); } }
    .btns { display: flex; gap: 8px; margin-top: 12px; button { flex: 1; min-height: 46px; } }
    .pick-me { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 6px 0; .chip { display: inline-flex; align-items: center; gap: 6px; } .n { font-weight: 900; color: var(--accent); } }
    .hint { font-size: 13px !important; a { color: var(--accent); } }
    .empty { text-align: center; padding: 30px 14px; display: grid; gap: 6px; color: var(--muted); .big { font-size: 40px; } strong { color: var(--text); } p { margin: 0; line-height: 1.45; font-size: 14px; } }
    .notif h2 { margin: 0 0 6px; font-size: 16px; }
    .notif p { color: var(--muted); font-size: 14px; line-height: 1.45; margin: 0 0 12px; }
    .notif button { width: 100%; min-height: 46px; }
    .back { display: block; text-align: center; color: var(--muted); padding: 12px; }
  `,
})
export class ProfilePage implements OnInit {
  protected readonly data = inject(DataService);
  protected readonly auth = inject(AuthService);
  protected readonly push = inject(PushService);
  protected readonly install = inject(InstallService);
  protected readonly list = signal<MyProfile[] | null>(null);
  protected readonly previews = signal<Record<string, string>>({});
  protected readonly toast = signal<string | null>(null);
  private readonly photos = new Map<string, Blob>();

  protected readonly claiming = signal(false);
  protected readonly freePlayers = computed(() => this.data.players().filter((p) => !p.user_id));

  protected async claimOwn(id: string): Promise<void> {
    this.claiming.set(true);
    try {
      await this.data.claimOwnPlayer(id);
      this.list.set(await this.data.myProfiles());
      this.flash('¡Listo! Ya estás vinculado 🙋');
    } catch (e) {
      this.flash(errMsg(e));
    } finally {
      this.claiming.set(false);
    }
  }

  async ngOnInit(): Promise<void> {
    try {
      this.list.set(await this.data.myProfiles());
    } catch (e) {
      this.list.set([]);
      this.flash(errMsg(e));
    }
  }

  protected posLabel(id: string): string {
    return POSITIONS.find((p) => p.id === id)?.label ?? '';
  }

  protected async pick(p: MyProfile, ev: Event): Promise<void> {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const blob = await resizePhoto(file);
      this.photos.set(p.id, blob);
      this.previews.update((m) => ({ ...m, [p.id]: URL.createObjectURL(blob) }));
    } catch {
      this.flash('No se pudo leer esa imagen');
    }
  }

  protected async save(p: MyProfile): Promise<void> {
    try {
      const saved = await this.data.updateMyProfile(p, this.photos.get(p.id));
      this.photos.delete(p.id);
      this.list.update((l) => (l ?? []).map((x) => (x.id === p.id ? saved : x)));
      this.flash('Perfil actualizado ✅');
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  protected async release(p: MyProfile): Promise<void> {
    if (!confirm(`¿Dejar de ser "${p.name}" en el plantel de ${p.owner_name}?`)) return;
    try {
      await this.data.releaseOwnPlayer(p.id);
      this.list.update((l) => (l ?? []).filter((x) => x.id !== p.id));
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  protected async enablePush(): Promise<void> {
    try {
      await this.push.enable();
      if (this.push.enabled()) this.flash('Avisos activados 🔔');
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  private flash(t: string): void {
    this.toast.set(t);
    setTimeout(() => this.toast() === t && this.toast.set(null), 2800);
  }
}
