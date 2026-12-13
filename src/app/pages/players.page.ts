import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataService } from '../core/data.service';
import { POSITIONS, Player } from '../core/models';
import { errMsg, resizePhoto, uid } from '../core/utils';

@Component({
  selector: 'app-players',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="page">
      <h1>Jugadores <small>{{ data.players().length }}</small></h1>
      <p class="sub">Los perfiles se guardan siempre. Solo las alineaciones se borran a la semana.</p>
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
              <small>{{ posLabel(p.position) }}@if (p.user_id) { · 🔗 tiene cuenta }</small>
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
        <div class="btns">
          @if (!isNew()) {
            <button type="button" class="ghost danger" (click)="remove()">Eliminar</button>
          }
          <button type="submit" class="primary" [disabled]="!e.name.trim() || e.number == null || e.number < 0 || e.number > 99">Guardar</button>
        </div>
      </form>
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
      await this.data.savePlayer(e, this.photo);
      this.close();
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
