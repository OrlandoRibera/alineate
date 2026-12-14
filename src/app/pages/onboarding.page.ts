import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DataService } from '../core/data.service';
import { FORMATIONS, FORMATS, spots } from '../core/formations';
import { fillRandom, makeTeam, newLineup } from '../core/lineup';
import { KIT_PRESETS, Kit, Lineup } from '../core/models';
import { errMsg, uid } from '../core/utils';
import { JerseyComponent } from '../ui/jersey.component';

const STEPS = ['Equipo', 'Jugadores', 'Alineación', 'Acomodar'];

@Component({
  selector: 'app-onboarding',
  standalone: true,
  imports: [FormsModule, JerseyComponent],
  template: `
    <div class="wrap">
      <header class="top">
        @if (step() > 0) {
          <button type="button" class="back" (click)="go(step() - 1)" aria-label="Atrás">‹</button>
        } @else {
          <span class="back"></span>
        }
        <div class="progress" role="progressbar" [attr.aria-valuenow]="step() + 1" aria-valuemin="1" aria-valuemax="4">
          @for (s of STEPS; track s; let i = $index) {
            <span [class.done]="i < step()" [class.on]="i === step()"></span>
          }
        </div>
        <button type="button" class="skip-all" (click)="exit()">Salir</button>
      </header>

      <p class="kicker">Paso {{ step() + 1 }} de 4 · {{ STEPS[step()] }}</p>

      <!-- 1. Equipo -->
      @if (step() === 0) {
        <section class="step">
          <app-jersey class="hero" [kit]="kit()" [number]="10" />
          <h1>¿Cómo se llama tu equipo?</h1>
          <p class="lead">Aparece en la imagen que compartes en el chat.</p>
          <input #teamInput class="big-input" placeholder="Ej: Los Galácticos" maxlength="24" autocapitalize="words"
                 enterkeyhint="next" [(ngModel)]="teamName" (keyup.enter)="go(1)" />
          <p class="lbl">Elige la camiseta</p>
          <div class="kits">
            @for (k of PRESETS; track $index) {
              <button type="button" class="kit" [class.on]="kit() === k" (click)="kit.set(k)" aria-label="Camiseta">
                <app-jersey [kit]="k" />
              </button>
            }
          </div>
        </section>
        <footer class="foot">
          <button type="button" class="ghost" (click)="teamName = ''; go(1)">Saltar</button>
          <button type="button" class="primary" (click)="go(1)">Siguiente</button>
        </footer>
      }

      <!-- 2. Jugadores -->
      @if (step() === 1) {
        <section class="step">
          <h1>Agrega a tus amigos</h1>
          <p class="lead">Solo nombre y número. Las fotos las puedes poner después en <b>Jugadores</b>.</p>
          <form class="add" (ngSubmit)="addPlayer()">
            <input #nameInput name="n" placeholder="Nombre" maxlength="40" autocapitalize="words" enterkeyhint="done" [(ngModel)]="newName" />
            <input name="num" type="number" inputmode="numeric" min="0" max="99" placeholder="#" [(ngModel)]="newNumber" />
            <button type="submit" class="primary" [disabled]="!newName.trim() || adding()">+</button>
          </form>
          <ul class="roster">
            @for (p of data.players(); track p.id) {
              <li>
                <b>{{ p.number }}</b>
                <span>{{ p.nickname || p.name }}</span>
                @if (addedIds().has(p.id)) {
                  <small>nuevo</small>
                }
              </li>
            } @empty {
              <li class="empty">Aún no hay nadie. Escribe un nombre y toca +</li>
            }
          </ul>
          @if (data.players().length > 0 && data.players().length < need()) {
            <p class="note">Te faltan {{ need() - data.players().length }} para llenar un F{{ format() }}, pero puedes seguir igual.</p>
          }
        </section>
        <footer class="foot">
          @if (data.players().length) {
            <button type="button" class="primary wide" (click)="go(2)">Siguiente · {{ data.players().length }} jugadores</button>
          } @else {
            <button type="button" class="ghost" (click)="go(2)">Saltar</button>
            <button type="button" class="primary" disabled>Siguiente</button>
          }
        </footer>
      }

      <!-- 3. Alineación -->
      @if (step() === 2) {
        <section class="step">
          <h1>¿Cómo van a jugar?</h1>
          <p class="lbl">Jugadores por equipo</p>
          <div class="chips">
            @for (n of FORMATS; track n) {
              <button type="button" class="chip" [class.on]="format() === n" (click)="setFormat(n)">F{{ n }}</button>
            }
          </div>
          <p class="lbl">Modo</p>
          <div class="seg">
            <button type="button" [class.on]="teams() === 1" (click)="teams.set(1)">Mi equipo</button>
            <button type="button" [class.on]="teams() === 2" (click)="teams.set(2)">Partido A vs B</button>
          </div>
          <p class="lbl">Formación</p>
          <div class="formations">
            @for (f of FORMATIONS[format()]; track f) {
              <button type="button" class="form-card" [class.on]="formation() === f" (click)="formation.set(f)">
                <svg viewBox="0 0 68 100" aria-hidden="true">
                  <rect x="1" y="1" width="66" height="98" rx="4" />
                  <line x1="1" y1="50" x2="67" y2="50" />
                  @for (s of preview(f); track $index) {
                    <circle [attr.cx]="s.x * 0.68" [attr.cy]="s.y" r="4.5" [class.gk]="$index === 0" />
                  }
                </svg>
                <span>{{ f }}</span>
              </button>
            }
          </div>
        </section>
        <footer class="foot">
          <button type="button" class="primary wide" (click)="go(3)">Siguiente</button>
        </footer>
      }

      <!-- 4. Acomodar -->
      @if (step() === 3) {
        <section class="step">
          <h1>Ahora a acomodarlos</h1>
          <p class="lead">Elige cómo empezar. Después puedes cambiar todo lo que quieras.</p>
          <button type="button" class="option" (click)="finish(true)" [disabled]="!data.players().length">
            <span class="ico">🎲</span>
            <span>
              <strong>{{ teams() === 2 ? 'Sortear los equipos' : 'Repartir al azar' }}</strong>
              <small>Los pongo en la cancha y tú ajustas</small>
            </span>
          </button>
          <button type="button" class="option" (click)="finish(false)">
            <span class="ico">✋</span>
            <span>
              <strong>Lo armo yo</strong>
              <small>Toca cada posición y elige quién juega</small>
            </span>
          </button>
          <div class="insight">
            <span class="hand">👆</span>
            <p><strong>Tip:</strong> en la cancha, <b>mantén presionado un jugador y arrástralo</b> sobre otro para intercambiar sus posiciones.</p>
          </div>
        </section>
      }
    </div>

    @if (toast()) {
      <div class="toast">{{ toast() }}</div>
    }
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: 50; background: var(--bg); overflow-y: auto; overscroll-behavior: contain; }
    .wrap { max-width: 520px; margin: 0 auto; min-height: 100dvh; display: flex; flex-direction: column; padding: calc(10px + env(safe-area-inset-top)) 18px 0; }
    .top { display: flex; align-items: center; gap: 12px; height: 44px; }
    .back { width: 40px; height: 40px; border: 0; border-radius: 50%; background: rgba(255,255,255,.07); color: var(--text); font-size: 26px; line-height: 1; cursor: pointer; display: grid; place-items: center; }
    span.back { background: none; }
    .progress { flex: 1; display: flex; gap: 6px; }
    .progress span { flex: 1; height: 5px; border-radius: 3px; background: rgba(255,255,255,.12); transition: background .25s; }
    .progress span.done, .progress span.on { background: var(--accent); }
    .skip-all { background: none; border: 0; color: var(--muted); font-weight: 700; padding: 8px; cursor: pointer; }
    .kicker { color: var(--accent); font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; margin: 18px 0 0; }
    .step { flex: 1; animation: slide .25s ease-out; padding-bottom: 20px; }
    @keyframes slide { from { opacity: 0; transform: translateX(16px); } }
    h1 { font-size: 27px; line-height: 1.15; letter-spacing: -.02em; margin: 6px 0 8px; }
    .lead { color: var(--muted); margin: 0 0 18px; line-height: 1.4; }
    .hero { width: 96px; margin: 18px 0 4px; }
    .big-input { font-size: 20px; font-weight: 700; padding: 14px 16px; }
    .lbl { font-size: 12px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; margin: 20px 0 8px; }
    .kits { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
    .kit { padding: 6px; border-radius: 12px; border: 2px solid var(--line); background: rgba(255,255,255,.04); cursor: pointer; }
    .kit.on { border-color: var(--accent); background: rgba(198,241,53,.1); }
    .add { display: grid; grid-template-columns: 1fr 70px 52px; gap: 6px; }
    .add .primary { font-size: 24px; padding: 0; }
    .roster { list-style: none; margin: 14px 0 0; padding: 0; display: grid; gap: 6px; }
    .roster li { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; background: var(--card); border: 1px solid var(--line); animation: slide .2s ease-out; }
    .roster b { min-width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: #0c1f14; font-size: 13px; }
    .roster span { flex: 1; font-weight: 700; }
    .roster small { color: var(--accent); font-size: 11px; font-weight: 700; }
    .roster .empty { justify-content: center; color: var(--muted); border-style: dashed; background: none; }
    .note { color: #f9c74f; font-size: 13px; margin-top: 12px; }
    .seg button { padding: 11px 8px; }
    .formations { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .form-card { display: grid; justify-items: center; gap: 6px; padding: 10px 8px; border-radius: 14px; border: 2px solid var(--line); background: rgba(255,255,255,.04); color: var(--text); font-weight: 800; cursor: pointer; }
    .form-card.on { border-color: var(--accent); background: rgba(198,241,53,.1); }
    .form-card svg { width: 64%; }
    .form-card rect { fill: #2f8f4e; stroke: rgba(255,255,255,.5); }
    .form-card line { stroke: rgba(255,255,255,.5); }
    .form-card circle { fill: #fff; }
    .form-card circle.gk { fill: #f9c74f; }
    .option { width: 100%; display: flex; align-items: center; gap: 14px; text-align: left; padding: 16px; margin-bottom: 10px; border-radius: 16px; border: 1px solid var(--line); background: var(--card); color: var(--text); cursor: pointer; }
    .option:disabled { opacity: .45; }
    .option .ico { font-size: 30px; }
    .option span:last-child { display: grid; gap: 2px; }
    .option strong { font-size: 17px; }
    .option small { color: var(--muted); }
    .insight { display: flex; gap: 12px; align-items: flex-start; margin-top: 18px; padding: 14px; border-radius: 14px; background: rgba(198,241,53,.1); border: 1px dashed rgba(198,241,53,.5); }
    .insight p { margin: 0; line-height: 1.4; font-size: 14px; }
    .hand { font-size: 26px; animation: drag 1.6s ease-in-out infinite; }
    @keyframes drag { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(10px, -6px); } }
    .foot { position: sticky; bottom: 0; display: flex; gap: 8px; padding: 12px 0 calc(14px + env(safe-area-inset-bottom)); background: linear-gradient(transparent, var(--bg) 30%); }
    .foot button { flex: 1; min-height: 52px; font-size: 16px; }
    .foot .primary { flex: 1.6; }
    .toast { bottom: calc(90px + env(safe-area-inset-bottom)); z-index: 60; }
  `,
})
export class OnboardingPage {
  protected readonly data = inject(DataService);
  private readonly router = inject(Router);

  protected readonly STEPS = STEPS;
  protected readonly FORMATS = FORMATS;
  protected readonly FORMATIONS = FORMATIONS;
  protected readonly PRESETS = KIT_PRESETS;

  protected readonly step = signal(0);
  protected readonly kit = signal<Kit>(KIT_PRESETS[0]);
  protected readonly format = signal(7);
  protected readonly formation = signal(FORMATIONS[7][0]);
  protected readonly teams = signal<1 | 2>(1);
  protected readonly adding = signal(false);
  protected readonly addedIds = signal(new Set<string>());
  protected readonly toast = signal<string | null>(null);
  protected readonly need = computed(() => this.format() * this.teams());

  protected teamName = '';
  protected newName = '';
  protected newNumber: number | null = null;

  private readonly teamInput = viewChild<ElementRef<HTMLInputElement>>('teamInput');
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  protected preview(f: string) {
    return spots(f);
  }

  protected go(i: number): void {
    this.step.set(i);
    scrollTo({ top: 0 });
    // enfoca el campo del paso para escribir sin tocar más
    setTimeout(() => (i === 0 ? this.teamInput() : i === 1 ? this.nameInput() : undefined)?.nativeElement.focus(), 260);
  }

  protected setFormat(n: number): void {
    this.format.set(n);
    this.formation.set(FORMATIONS[n][0]);
  }

  protected async addPlayer(): Promise<void> {
    const name = this.newName.trim();
    if (!name) return;
    this.adding.set(true);
    try {
      const used = new Set(this.data.players().map((p) => p.number));
      let n = this.newNumber ?? 1;
      if (this.newNumber == null) while (used.has(n) && n < 99) n++;
      const p = await this.data.savePlayer({ id: uid(), name, nickname: null, number: n, position: 'MED', photo: null });
      this.addedIds.update((s) => new Set(s).add(p.id));
      this.newName = '';
      this.newNumber = null;
      navigator.vibrate?.(8);
      this.nameInput()?.nativeElement.focus();
    } catch (e) {
      this.flash(errMsg(e));
    } finally {
      this.adding.set(false);
    }
  }

  /** Crea el equipo con su plantel y la alineación "Titular", y abre el editor */
  protected async finish(random: boolean): Promise<void> {
    const l: Lineup = newLineup();
    const f = this.format();
    const name = this.teamName.trim() || 'Mi equipo';
    l.format = f;
    l.teams = [makeTeam(this.teams() === 2 && !this.teamName.trim() ? 'Equipo A' : name, this.kit(), f, this.formation())];
    if (this.teams() === 2) {
      const other = KIT_PRESETS.find((k) => k !== this.kit()) ?? KIT_PRESETS[1];
      l.teams.push(makeTeam('Equipo B', other, f, this.formation()));
    }
    if (random) fillRandom(l, this.data.players());
    try {
      await this.data.ensureSquads();
      const sq = await this.data.saveSquad({ ...this.data.newSquad(name), kit: { ...this.kit() } });
      const sl = { ...this.data.blankSquadLineup(sq, 'Titular', f), data: l };
      await this.data.saveSquadLineup(sq.id, sl);
      this.data.selectSquad(sq.id);
      this.data.writeFlag('onboarded');
      this.router.navigate(['/equipo', sq.id, 'alineacion', sl.id]);
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  protected exit(): void {
    this.data.writeFlag('onboarded');
    this.router.navigateByUrl('/');
  }

  private flash(t: string): void {
    this.toast.set(t);
    setTimeout(() => this.toast() === t && this.toast.set(null), 2800);
  }
}
