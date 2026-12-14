import { Component, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';
import { Availability, Lineup, PlayerSnap } from '../core/models';
import { lineupText } from '../core/share';
import { errMsg, readLocal, shareOrDownload, slug, writeLocal } from '../core/utils';
import { PitchComponent } from '../ui/pitch.component';

@Component({
  selector: 'app-view',
  standalone: true,
  imports: [PitchComponent, RouterLink],
  template: `
    <div class="page">
      @if (lineup(); as l) {
        @if (owner()) {
          <p class="by">Organiza <b>{{ owner() }}</b></p>
        }
        <app-pitch [lineup]="l" [availability]="availability()" />

        <section class="rsvp">
          <h2>¿Juegas este partido?</h2>
          <p class="lead">Toca tu nombre y responde. {{ count().si }} confirmados de {{ count().total }}.</p>
          <ul>
            @for (p of people(); track p.id) {
              <li [class.me]="me() === p.id" [attr.data-st]="availability()[p.id] || null">
                <button type="button" class="name" (click)="pick(p.id)">
                  @if (p.snap.photo) {
                    <img class="av-img" [src]="p.snap.photo" alt="" />
                  } @else {
                    <span class="num">{{ p.snap.number }}</span>
                  }
                  <span class="who">
                    <strong>{{ p.snap.nickname || p.snap.name }}
                      @if (myId() === p.id) {
                        <em class="you">tú</em>
                      } @else if (claimed()[p.id]) {
                        <em class="linked" title="Tiene cuenta vinculada">🔗</em>
                      }
                    </strong>
                    <small>#{{ p.snap.number }} · {{ p.role }}</small>
                  </span>
                  <span class="st">{{ label(availability()[p.id]) }}</span>
                </button>
                @if (canClaim(p.id)) {
                  <button type="button" class="claim" (click)="claim(p.id)">🙋 Este soy yo</button>
                }
                @if (open() === p.id) {
                  <div class="answers">
                    <button type="button" class="si" [class.on]="availability()[p.id] === 'si'" (click)="answer(p.id, 'si')">✓ Voy</button>
                    <button type="button" class="duda" [class.on]="availability()[p.id] === 'duda'" (click)="answer(p.id, 'duda')">? Duda</button>
                    <button type="button" class="no" [class.on]="availability()[p.id] === 'no'" (click)="answer(p.id, 'no')">✕ No voy</button>
                  </div>
                }
              </li>
            }
          </ul>
          @if (!auth.loggedIn()) {
            <a class="join" [routerLink]="['/login']" [queryParams]="{ next: '/a/' + l.id }">
              🙋 ¿Quieres tu foto y tu número? <b>Entra con Google</b> y toca "Este soy yo"
            </a>
          } @else if (myId()) {
            <a class="join" routerLink="/perfil">✏️ Editar mi foto, apodo y número</a>
          }
        </section>

        @if (l.tactic && l.showTactic && l.tactic.notes) {
          <section class="card-sec">
            <h3>📋 {{ l.tactic.name }}</h3>
            <p class="notes">{{ l.tactic.notes }}</p>
          </section>
        }

        <div class="btns">
          @if (isOwner()) {
            <a class="ghost" [routerLink]="['/editar', l.id]">✏️ Editar</a>
          } @else if (auth.loggedIn()) {
            <button type="button" class="ghost" (click)="copyToMine()">📥 Guardar copia</button>
          }
          <button type="button" class="ghost" (click)="shareText()">💬 Texto</button>
          <button type="button" class="primary" (click)="exportImage()" [disabled]="busy()">🖼️ Imagen</button>
        </div>

        @if (!auth.loggedIn()) {
          <a class="cta" routerLink="/login">⚽ Arma tus propias alineaciones · Entrar con Google</a>
        }
      } @else if (missing()) {
        <div class="missing">
          <p>🔒 Este link no existe o el organizador lo desactivó.</p>
          <a class="primary" routerLink="/">Ir a alineate</a>
        </div>
      } @else {
        <p class="lead center">Cargando…</p>
      }
      @if (toast()) {
        <div class="toast">{{ toast() }}</div>
      }
    </div>
  `,
  styles: `
    .page { padding-top: calc(10px + env(safe-area-inset-top)); padding-bottom: 30px; }
    .by { color: var(--muted); font-size: 13px; text-align: center; margin: 4px 0 10px; }
    .rsvp { margin-top: 16px; background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 14px; }
    h2 { margin: 0 0 4px; font-size: 19px; }
    .lead { color: var(--muted); font-size: 13px; margin: 0 0 10px; }
    .center { text-align: center; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    li { border-radius: 12px; background: rgba(255,255,255,.04); border: 1px solid transparent; }
    li.me { border-color: var(--accent); }
    .name { width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px; background: none; border: 0; color: inherit; text-align: left; cursor: pointer; }
    .av-img { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; flex: none; }
    .you { font-style: normal; font-size: 10px; font-weight: 900; color: #0c1f14; background: var(--accent); border-radius: 999px; padding: 1px 6px; margin-left: 4px; vertical-align: middle; }
    .linked { font-style: normal; font-size: 11px; margin-left: 4px; }
    .claim { display: block; width: calc(100% - 20px); margin: 0 10px 10px; min-height: 40px; border-radius: 10px; border: 1px dashed rgba(198,241,53,.6); background: none; color: var(--accent); font-weight: 800; cursor: pointer; }
    .join { display: block; margin-top: 12px; padding: 12px; border-radius: 12px; text-align: center; font-size: 13px; color: var(--accent); background: rgba(198,241,53,.08); text-decoration: none; line-height: 1.4; }
    .num { min-width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: rgba(255,255,255,.12); font-weight: 800; font-size: 12px; }
    .who { flex: 1; display: grid; small { color: var(--muted); font-size: 11px; } }
    .st { font-size: 12px; font-weight: 800; color: var(--muted); }
    li[data-st='si'] .st { color: #4ade80; }
    li[data-st='duda'] .st { color: #fbbf24; }
    li[data-st='no'] .st { color: #f87171; }
    .answers { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 0 10px 10px; }
    .answers button { min-height: 44px; border-radius: 10px; border: 1px solid var(--line); background: rgba(255,255,255,.05); color: var(--text); font-weight: 800; cursor: pointer; }
    .answers .si.on { background: #16a34a; border-color: #16a34a; }
    .answers .duda.on { background: #d97706; border-color: #d97706; }
    .answers .no.on { background: #dc2626; border-color: #dc2626; }
    .card-sec { margin-top: 12px; background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 14px; }
    .card-sec h3 { margin: 0 0 6px; font-size: 15px; }
    .notes { white-space: pre-line; color: var(--muted); font-size: 13px; line-height: 1.5; margin: 0; }
    .btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 14px; }
    .btns a, .btns button { text-align: center; text-decoration: none; padding: 13px 6px; font-size: 14px; }
    .cta { display: block; margin-top: 16px; text-align: center; padding: 14px; border-radius: 14px; background: rgba(198,241,53,.1); border: 1px dashed rgba(198,241,53,.5); color: var(--accent); font-weight: 800; text-decoration: none; }
    .missing { text-align: center; padding: 60px 10px; a { display: inline-block; text-decoration: none; } }
    .toast { bottom: calc(24px + env(safe-area-inset-bottom)); }
  `,
})
export class ViewPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly data = inject(DataService);
  private readonly router = inject(Router);
  readonly id = input.required<string>();

  protected readonly lineup = signal<Lineup | null>(null);
  protected readonly availability = signal<Record<string, Availability>>({});
  protected readonly isOwner = signal(false);
  protected readonly owner = signal<string | null>(null);
  protected readonly missing = signal(false);
  protected readonly busy = signal(false);
  protected readonly open = signal<string | null>(null);
  protected readonly me = signal<string | null>(null);
  protected readonly toast = signal<string | null>(null);
  protected readonly claimed = signal<Record<string, boolean>>({});
  /** jugador vinculado a mi cuenta en esta alineación */
  protected readonly myId = signal<string | null>(null);
  private readonly pitch = viewChild(PitchComponent);

  /** Convocados: suplentes primero (son los que más necesitan confirmar) */
  protected readonly people = computed(() => {
    const l = this.lineup();
    if (!l) return [];
    const out: { id: string; snap: PlayerSnap; role: string }[] = [];
    const multi = l.teams.length === 2;
    for (const t of l.teams) {
      for (const id of t.bench) if (l.snap[id]) out.push({ id, snap: l.snap[id], role: (multi ? t.name + ' · ' : '') + 'Suplente' });
    }
    for (const t of l.teams) {
      t.slots.forEach((id, i) => {
        if (id && l.snap[id]) out.push({ id, snap: l.snap[id], role: (multi ? t.name + ' · ' : '') + (i === 0 ? 'Arquero' : 'Titular') });
      });
    }
    return out;
  });
  protected readonly count = computed(() => ({
    si: this.people().filter((p) => this.availability()[p.id] === 'si').length,
    total: this.people().length,
  }));

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    this.me.set(readLocal<string>('me:' + this.id()));
    try {
      const r = await this.data.getShared(this.id());
      if (!r) {
        this.missing.set(true);
        return;
      }
      this.lineup.set(r.lineup);
      this.availability.set(r.availability);
      this.isOwner.set(r.isOwner);
      this.owner.set(r.ownerName);
      this.claimed.set(r.claimed);
      this.myId.set(r.me);
      if (r.me) this.me.set(r.me);
    } catch (e) {
      this.missing.set(true);
      this.flash(errMsg(e));
    }
  }

  /** Mostrar "Este soy yo" solo a quien tiene sesión, no es el organizador y aún no eligió a nadie */
  protected canClaim(id: string): boolean {
    return this.auth.loggedIn() && !this.auth.demo && !this.isOwner() && !this.myId() && !this.claimed()[id] && this.open() === id;
  }

  protected async claim(playerId: string): Promise<void> {
    try {
      await this.data.claimPlayer(this.id(), playerId);
      this.claimed.update((c) => ({ ...c, [playerId]: true }));
      this.myId.set(playerId);
      this.me.set(playerId);
      writeLocal('me:' + this.id(), playerId);
      this.data.loadSquads(); // si es partido de un equipo donde soy miembro, queda como mi jugador
      this.flash('¡Listo! Ahora puedes poner tu foto en Mi perfil 🙌');
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  protected label(st?: Availability): string {
    return st === 'si' ? '✓ Va' : st === 'duda' ? '? Duda' : st === 'no' ? '✕ No va' : 'Sin responder';
  }

  protected pick(id: string): void {
    this.open.set(this.open() === id ? null : id);
  }

  protected async answer(playerId: string, status: Availability): Promise<void> {
    const prev = this.availability()[playerId];
    const next = prev === status ? null : status;
    this.availability.update((a) => {
      const c = { ...a };
      if (next) c[playerId] = next;
      else delete c[playerId];
      return c;
    });
    this.me.set(playerId);
    writeLocal('me:' + this.id(), playerId);
    this.open.set(null);
    try {
      await this.data.setAvailability(this.id(), playerId, next);
      navigator.vibrate?.(12);
      this.flash(next === 'si' ? '¡Nos vemos en la cancha! ⚽' : next === 'no' ? 'Anotado, será la próxima' : next ? 'Anotado' : 'Respuesta borrada');
    } catch (e) {
      this.availability.update((a) => {
        const c = { ...a };
        if (prev) c[playerId] = prev;
        else delete c[playerId];
        return c;
      });
      this.flash('No se pudo guardar: ' + errMsg(e));
    }
  }

  protected async exportImage(): Promise<void> {
    const pitch = this.pitch();
    const l = this.lineup();
    if (!pitch || !l) return;
    this.busy.set(true);
    try {
      const blob = await pitch.toBlob();
      await shareOrDownload(blob, slug(l.title) + '.png', l.title || 'Alineación');
    } catch (e) {
      this.flash(errMsg(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async shareText(): Promise<void> {
    const l = this.lineup();
    if (!l) return;
    const text = lineupText(l, (id) => l.snap[id] ?? null, this.availability(), location.href);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      this.flash('Texto copiado');
    } catch {
      this.flash('No se pudo copiar el texto');
    }
  }

  protected async copyToMine(): Promise<void> {
    const l = this.lineup();
    if (!l) return;
    try {
      const copy = await this.data.saveLineup({ ...l, id: null, shared: false });
      this.router.navigate(['/editar', copy.id]);
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  private flash(t: string): void {
    this.toast.set(t);
    setTimeout(() => this.toast() === t && this.toast.set(null), 2800);
  }
}
