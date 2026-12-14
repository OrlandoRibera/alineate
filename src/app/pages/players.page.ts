import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DataService } from '../core/data.service';
import { POSITIONS, Player } from '../core/models';
import { errMsg, resizePhoto, uid } from '../core/utils';

@Component({
  selector: 'app-players',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="page">
      <h1>Jugadores <small>{{ data.players().length }}</small></h1>
      <p class="sub">{{ hint() }}</p>
      @if (data.players().length > 8) {
        <input class="search" type="search" placeholder="🔍 Buscar" enterkeyhint="search" [(ngModel)]="query" />
      }

      @if (legacy() > 0) {
        <div class="legacy">
          <span>📦 Encontramos {{ legacy() }} jugadores/alineaciones creados antes del login.</span>
          <button type="button" class="primary" (click)="claim()" [disabled]="busy()">Importar a mi cuenta</button>
        </div>
      }
      @if (!data.loaded()) {
        <p class="sub">Cargando…</p>
      }
      <ul class="grid">
        @for (p of visible(); track p.id) {
          <li>
            <button type="button" (click)="open(p)">
              @if (p.photo) {
                <img [src]="p.photo" alt="" />
              } @else {
                <span class="ph">{{ p.name[0] }}</span>
              }
              <span class="num">{{ p.number }}</span>
              <strong>{{ p.nickname || p.name }}</strong>
              <small>{{ posLabel(p.position) }}@if (p.user_id && p.user_id === me) { · <b class="you">Tú</b> } @else if (p.user_id) { · 🔗 con cuenta }</small>
            </button>
          </li>
        } @empty {
          @if (data.loaded()) {
            <li class="empty">
              @if (query) { Nadie con ese nombre } @else {
                <span class="big">👟</span>
                <strong>Aún no hay jugadores</strong>
                <span>Agrega a tus amigos con su número y foto.</span>
              }
            </li>
          }
        }
      </ul>
    </div>

    <button type="button" class="fab" (click)="open()">+ Jugador</button>

    @if (edit(); as e) {
      <div class="sheet-backdrop" (click)="close()"></div>
      <form class="sheet" (ngSubmit)="save()">
        <div class="sheet-head">
          <strong>{{ isNew() ? 'Nuevo jugador' : 'Editar jugador' }}</strong>
          <button type="button" class="x" (click)="close()" aria-label="Cerrar">×</button>
        </div>
        <div class="form">
          <label class="photo">
            @if (preview() || e.photo) {
              <img [src]="preview() || e.photo" alt="" />
            } @else {
              <span class="ph big">📷</span>
            }
            <span class="change">{{ preview() || e.photo ? 'Cambiar foto' : 'Agregar foto' }}</span>
            <input type="file" accept="image/*" (change)="pickPhoto($event)" hidden />
          </label>
          <div class="fields">
            <label><span>Nombre</span><input name="name" required maxlength="40" autocapitalize="words" enterkeyhint="next" [(ngModel)]="e.name" /></label>
            <div class="two">
              <label><span>Apodo</span><input name="nick" maxlength="20" placeholder="Opcional" [(ngModel)]="e.nickname" /></label>
              <label><span>Número</span><input name="num" type="number" inputmode="numeric" min="0" max="99" required [(ngModel)]="e.number" /></label>
            </div>
          </div>
        </div>
        <div class="chips pos">
          @for (pos of POSITIONS; track pos.id) {
            <button type="button" class="chip sm" [class.on]="e.position === pos.id" (click)="e.position = pos.id">{{ pos.label }}</button>
          }
        </div>
        <div class="me-row">
          @if (e.user_id && e.user_id === me) {
            <span class="me-on"><span class="em">🙋</span><span><b>Este eres tú</b><small>Lo ves y editas en Mi perfil</small></span></span>
            <button type="button" class="link-btn" (click)="unlinkMe(e)">No soy yo</button>
          } @else if (e.user_id) {
            <span class="me-off">🔗 Vinculado a la cuenta de este jugador</span>
          } @else {
            <label class="me-check">
              <input type="checkbox" [checked]="meToggle()" (change)="meToggle.set($any($event.target).checked)" />
              <span><b>Este soy yo</b><small>Vincula este jugador a tu cuenta</small></span>
            </label>
          }
        </div>
        <div class="btns">
          @if (!isNew()) {
            <button type="button" class="ghost danger" (click)="remove()">Eliminar</button>
          }
          <button type="submit" class="primary" [disabled]="!e.name.trim() || e.number == null || e.number < 0 || e.number > 99">Guardar</button>
        </div>
      </form>
    }

    @if (nextOpen()) {
      <div class="sheet-backdrop" (click)="closeNext()"></div>
      <div class="sheet next" role="dialog" aria-label="Qué sigue">
        <div class="hero">
          <span class="emo">🙌</span>
          <strong>¡Ya tienes {{ data.players().length }} jugadores!</strong>
          <small>Con eso ya arman un F{{ maxFormat() }}. ¿Qué hacemos ahora?</small>
        </div>
        <div class="opts">
          <a class="opt main" routerLink="/" (click)="closeNext()">
            <span class="ico">⚽</span>
            <span><b>Armar la alineación</b><small>Sortea o elige quién juega dónde</small></span>
            <span class="go">›</span>
          </a>
          <a class="opt" routerLink="/" [queryParams]="{ paso: 'confirmar' }" (click)="closeNext()">
            <span class="ico">🙋</span>
            <span><b>Ver quién viene</b><small>Manda un link y cada uno confirma</small></span>
            <span class="go">›</span>
          </a>
          <a class="opt" routerLink="/tacticas" (click)="closeNext()">
            <span class="ico">🧠</span>
            <span><b>Planificar tácticas</b><small>Jugadas animadas para compartir como GIF</small></span>
            <span class="go">›</span>
          </a>
        </div>
        <button type="button" class="link-btn" (click)="closeNext()">Seguir agregando jugadores</button>
      </div>
    }

    @if (busy()) {
      <div class="busy"><span class="spin"></span>{{ busy() }}</div>
    }
    @if (toast()) {
      <div class="toast">{{ toast() }}</div>
    }
  `,
  styles: `
    :host { display: block; padding-bottom: 90px; }
    h1 { margin-bottom: 4px; small { color: var(--muted); font-size: 15px; } }
    .sub { color: var(--muted); font-size: 13px; margin: 0 0 14px; }
    .search { margin-bottom: 12px; }
    .legacy { display: grid; gap: 10px; padding: 14px; margin-bottom: 14px; border-radius: 14px; background: rgba(198,241,53,.1); border: 1px dashed rgba(198,241,53,.5); font-size: 14px; button { min-height: 44px; } }
    .grid { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .grid li > button {
      width: 100%; position: relative; display: grid; justify-items: center; gap: 4px;
      background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 12px 6px; color: inherit; cursor: pointer;
      strong { font-size: 13px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      small { color: var(--muted); font-size: 11px; }
    }
    img, .ph { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; }
    .ph { display: grid; place-items: center; background: #24553a; font-size: 26px; font-weight: 800; text-transform: uppercase; }
    .num {
      position: absolute; top: 8px; right: 8px; min-width: 26px; padding: 2px 6px; border-radius: 999px;
      background: var(--accent); color: #0c1f14; font-weight: 800; font-size: 12px;
    }
    .empty { grid-column: 1 / -1; text-align: center; color: var(--muted); padding: 40px 10px; display: grid; gap: 6px; .big { font-size: 40px; } strong { color: var(--text); font-size: 17px; } }
    .form { display: flex; gap: 14px; margin-top: 10px; }
    .photo { display: grid; justify-items: center; gap: 6px; cursor: pointer; flex: none; img, .ph { width: 92px; height: 92px; border: 2px dashed rgba(198, 241, 53, .5); } .ph.big { font-size: 34px; } }
    .change { font-size: 12px; color: var(--accent); }
    .fields { flex: 1; display: grid; gap: 8px; }
    .two { display: grid; grid-template-columns: 1fr 80px; gap: 8px; }
    label { display: grid; gap: 4px; span { font-size: 12px; color: var(--muted); } }
    .pos { margin-top: 12px; }
    .btns { display: flex; gap: 8px; margin-top: 16px; button { flex: 1; padding: 13px; } }
    .next { display: grid; gap: 14px; }
    .you { color: var(--accent); }
    .me-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 14px; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,.04); border: 1px solid var(--line);
      small { display: block; color: var(--muted); font-size: 12px; font-weight: 400; } }
    .me-on { display: flex; gap: 10px; align-items: center; .em { font-size: 22px; } b { display: block; font-size: 15px; } }
    .me-off { color: var(--muted); font-size: 13px; }
    .me-check { display: flex; align-items: center; gap: 10px; cursor: pointer; width: 100%;
      input { width: 22px; height: 22px; accent-color: var(--accent); flex: none; } span { display: grid; } b { font-size: 15px; } }
    .hero { display: grid; justify-items: center; text-align: center; gap: 4px; padding-top: 6px;
      .emo { font-size: 44px; animation: pop .5s cubic-bezier(.2, 1.6, .4, 1) both; }
      strong { font-size: 20px; } small { color: var(--muted); font-size: 14px; } }
    @keyframes pop { from { transform: scale(.3); opacity: 0; } }
    .opts { display: grid; gap: 8px; }
    .opt { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); color: var(--text); text-decoration: none;
      .ico { font-size: 24px; } > span:nth-child(2) { flex: 1; display: grid; gap: 2px; }
      b { font-size: 15px; } small { color: var(--muted); font-size: 12.5px; } .go { font-size: 24px; color: var(--muted); }
      &.main { background: linear-gradient(135deg, rgba(198,241,53,.18), rgba(198,241,53,.04)); border-color: rgba(198,241,53,.45); .go { color: var(--accent); } } }
    .link-btn { background: none; border: 0; color: var(--muted); font: inherit; font-size: 14px; text-decoration: underline; text-underline-offset: 3px; padding: 8px; cursor: pointer; }
  `,
})
export class PlayersPage {
  protected readonly data = inject(DataService);
  protected readonly POSITIONS = POSITIONS;
  protected readonly edit = signal<Player | null>(null);
  protected readonly isNew = signal(false);
  protected readonly preview = signal<string | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly toast = signal<string | null>(null);
  private photo: Blob | null = null;
  protected query = '';
  protected readonly legacy = signal(0);
  protected readonly nextOpen = signal(false);
  protected readonly meToggle = signal(false);
  protected get me(): string | null {
    return this.data.myId();
  }

  protected async unlinkMe(e: Player): Promise<void> {
    try {
      await this.data.releaseOwnPlayer(e.id);
      this.edit.set({ ...e, user_id: null });
      this.flash('Listo, ya no estás vinculado a ' + e.name);
    } catch (err) {
      this.flash(errMsg(err));
    }
  }
  private readonly router = inject(Router);

  /** El formato más grande que ya pueden jugar con este plantel */
  protected readonly maxFormat = computed(() => {
    const n = this.data.players().length;
    return [11, 9, 8, 7, 6, 5].find((f) => n >= f) ?? 5;
  });

  protected readonly hint = computed(() => {
    const n = this.data.players().length;
    if (!n) return 'Suma a tus amigos una vez y úsalos en todos los partidos.';
    if (n < 5) return `Te faltan ${5 - n} para un F5. Los perfiles quedan guardados en tu cuenta.`;
    return `Alcanza para un F${this.maxFormat()}. Toca a alguien para editarlo.`;
  });

  protected closeNext(): void {
    this.nextOpen.set(false);
    this.data.writeFlag('next-after-players');
  }

  constructor() {
    this.data.legacyCount().then((n) => this.legacy.set(n));
  }

  protected async claim(): Promise<void> {
    this.busy.set('Importando…');
    try {
      const r = await this.data.claimLegacy();
      this.legacy.set(0);
      this.flash(`Importados ${r.players} jugadores y ${r.lineups} alineaciones ✅`);
    } catch (e) {
      this.flash(errMsg(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected visible(): Player[] {
    const q = this.query.trim().toLowerCase();
    const list = this.data.players();
    if (!q) return list;
    return list.filter((p) => p.name.toLowerCase().includes(q) || (p.nickname ?? '').toLowerCase().includes(q) || String(p.number) === q);
  }

  protected posLabel(id: string): string {
    return POSITIONS.find((p) => p.id === id)?.label ?? '';
  }

  protected open(p?: Player): void {
    this.isNew.set(!p);
    this.meToggle.set(false);
    this.photo = null;
    this.preview.set(null);
    if (p) {
      this.edit.set({ ...p });
      return;
    }
    const used = new Set(this.data.players().map((x) => x.number));
    let n = 1;
    while (used.has(n) && n < 99) n++;
    this.edit.set({ id: uid(), name: '', nickname: '', number: n, position: 'MED', photo: null });
  }

  protected close(): void {
    const prev = this.preview();
    if (prev) URL.revokeObjectURL(prev);
    this.edit.set(null);
  }

  protected async pickPhoto(ev: Event): Promise<void> {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      this.photo = await resizePhoto(file);
      const old = this.preview();
      if (old) URL.revokeObjectURL(old);
      this.preview.set(URL.createObjectURL(this.photo));
    } catch {
      this.flash('No se pudo leer esa imagen');
    }
  }

  protected async save(): Promise<void> {
    const e = this.edit();
    if (!e) return;
    const dup = this.data.players().find((p) => p.number === e.number && p.id !== e.id);
    this.busy.set('Guardando…');
    try {
      const wasNew = this.isNew();
      const claim = this.meToggle() && !e.user_id;
      await this.data.savePlayer(e, this.photo);
      if (claim) await this.data.claimOwnPlayer(e.id);
      this.close();
      if (claim) {
        this.flash(`¡Listo! Eres ${e.nickname || e.name} 🙋 · Edita tu perfil en Mi perfil`);
        return;
      }
      // al completar un plantel mínimo, mostrar qué más se puede hacer (una sola vez)
      if (wasNew && this.data.players().length >= 5 && !this.data.readFlag('next-after-players')) {
        setTimeout(() => this.nextOpen.set(true), 450);
      }
      this.flash(dup ? `Ojo: ${dup.name} también usa el ${e.number}` : 'Jugador guardado');
    } catch (err) {
      this.flash(errMsg(err));
    } finally {
      this.busy.set(null);
    }
  }

  protected async remove(): Promise<void> {
    const e = this.edit();
    if (!e || !confirm(`¿Eliminar a ${e.name}?`)) return;
    this.busy.set('Eliminando…');
    try {
      await this.data.deletePlayer(e.id);
      this.close();
    } catch (err) {
      this.flash(errMsg(err));
    } finally {
      this.busy.set(null);
    }
  }

  private flash(t: string): void {
    this.toast.set(t);
    setTimeout(() => this.toast() === t && this.toast.set(null), 2800);
  }
}
