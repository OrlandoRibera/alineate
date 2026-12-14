import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { Availability, KIT_PRESETS, Kit, Lineup, Squad, SquadLineup, SquadMember, SquadRole } from '../core/models';
import { effect, untracked } from '@angular/core';
import { errMsg, resizeKit, uid } from '../core/utils';
import { JerseyComponent } from '../ui/jersey.component';
import { NewMatchComponent } from '../ui/new-match.component';

interface NextCard { id: string; icon: string; title: string; text: string; cta: string }

/** Inicio: el equipo actual con su plantel, alineaciones, tácticas y próximo partido */
import { WhenPipe } from '../core/when';

@Component({
  selector: 'app-team',
  standalone: true,
  imports: [WhenPipe, FormsModule, RouterLink, DatePipe, JerseyComponent, NewMatchComponent],
  template: `
    <div class="page">
      @if (sq(); as s) {
        <!-- selector de equipos -->
        <div class="squads scroller" role="tablist" aria-label="Mis equipos">
          @for (x of data.squads(); track x.id) {
            <button type="button" role="tab" class="chip" [class.on]="x.id === s.id" [attr.aria-selected]="x.id === s.id" (click)="data.selectSquad(x.id)">
              <span class="dot" [style.background]="x.kit.primary"></span>{{ x.name }}
              @if (x.role === 'captain') { <small class="rb">C</small> } @else if (x.role === 'player') { <small class="rb">👤</small> }
            </button>
          }
          <button type="button" class="chip add" (click)="createSquad()">+ Equipo</button>
        </div>

        <!-- cabecera -->
        <section class="hero">
          <app-jersey class="kit" [kit]="s.kit" [number]="10" />
          <div class="who">
            <h1>{{ s.name }}</h1>
            <small>
              @if (role() !== 'owner') { de {{ s.owner_name }} · {{ role() === 'captain' ? 'eres capitán' : 'eres jugador' }} } @else {
                {{ roster().length }} jugadores · {{ s.lineups.length }} {{ s.lineups.length === 1 ? 'alineación' : 'alineaciones' }}
              }
            </small>
          </div>
          @if (role() !== 'player') {
            <button type="button" class="ghost invite" (click)="invite()">🤝 Invitar</button>
          }
          @if (role() === 'owner') {
            <button type="button" class="ghost edit" (click)="openEdit()" aria-label="Editar equipo">✏️</button>
          }
        </section>

        <!-- siguiente paso -->
        @if (next(); as n) {
          <section class="plan-card">
            <span class="pc-ico" aria-hidden="true">{{ n.icon }}</span>
            <div class="pc-txt">
              <strong>{{ n.title }}</strong>
              <small>{{ n.text }}</small>
              <div class="pc-btns"><button type="button" class="primary" (click)="runNext(n.id)">{{ n.cta }}</button></div>
            </div>
          </section>
        }

        <!-- próximo partido -->
        @if (upcoming(); as m) {
          <a class="match" [routerLink]="role() === 'player' ? ['/a', m.id] : ['/partido', m.id]">
            <span class="cal">
              @if (m.date) {
                <b>{{ m.date | when: 'day' }}</b><span>{{ m.date | when: 'month' }}</span>
              } @else {
                <b>?</b><span>fecha</span>
              }
            </span>
            <span class="mi">
              <small>Próximo partido</small>
              <strong>{{ m.look?.rival ? 'vs ' + m.look?.rival : m.title || 'Partido' }}</strong>
              <small>
                @if (m.date) { {{ m.date | when: 'long' }} }
                @if (m.place) { · 📍 {{ m.place }} }
              </small>
              @if (role() !== 'player' && data.newerSource(m)) {
                <span class="warn">↻ Hay una versión nueva de "{{ m.source?.name }}"</span>
              }
            </span>
            <span class="go">›</span>
          </a>
          @if (role() !== 'owner') {
            <div class="rsvp">
              @if (myInMatch()) {
                <span class="q">¿Vas?</span>
                @for (a of AV; track a.id) {
                  <button type="button" [class]="'avb ' + a.id" [class.on]="myAv() === a.id" (click)="setMyAv(a.id)">{{ a.icon }} {{ a.label }}</button>
                }
              } @else {
                <a class="q link" [routerLink]="['/a', m.id]">{{ s.my_player_id ? 'No estás en la convocatoria · ver partido' : '¿Cuál eres tú? Elígelo para confirmar ›' }}</a>
              }
            </div>
          }
        }

        <!-- alineaciones -->
        <section class="block">
          <div class="bh"><h2>Alineaciones</h2>
            @if (role() !== 'player') { <button type="button" class="link-btn" (click)="newLineup()">+ Nueva</button> }
          </div>
          <ul class="lineups">
            @for (l of s.lineups; track l.id) {
              <li>
                <a class="li" [routerLink]="role() === 'player' ? null : ['/equipo', s.id, 'alineacion', l.id]">
                  <span class="mini" aria-hidden="true">
                    @for (p of dots(l); track $index) {
                      <i [style.left.%]="p.x" [style.top.%]="p.y" [class.e]="!p.on"></i>
                    }
                  </span>
                  <span class="lt">
                    <strong>{{ l.name }}</strong>
                    <small>F{{ l.data.format }} · {{ l.data.teams[0].formation }} · {{ filled(l) }}/{{ l.data.format * l.data.teams.length }} en cancha</small>
                    @if (l.data.tactic) {
                      <small class="tac">🧠 {{ l.data.tactic.name }}</small>
                    }
                  </span>
                </a>
                @if (role() !== 'player') {
                  <button type="button" class="ghost more" (click)="menuFor.set(l.id)" [attr.aria-label]="'Opciones de ' + l.name">⋯</button>
                }
              </li>
            } @empty {
              <li class="empty">Todavía no hay alineaciones. Guarda varias: "Titular", "Sin arquero"…</li>
            }
          </ul>
        </section>

        <!-- plantel -->
        <section class="block">
          <div class="bh"><h2>Plantel</h2>
            @if (role() === 'owner') { <button type="button" class="link-btn" (click)="rosterOpen.set(true)">Editar</button> }
          </div>
          <button type="button" class="roster" (click)="role() === 'owner' && rosterOpen.set(true)">
            @for (p of roster().slice(0, 9); track p.id) {
              @if (p.photo) {
                <img [src]="p.photo" alt="" />
              } @else {
                <span class="av">{{ p.number }}</span>
              }
            }
            @if (roster().length > 9) {
              <span class="av more">+{{ roster().length - 9 }}</span>
            }
            @if (!roster().length) {
              <span class="none">Elige quiénes juegan en este equipo</span>
            }
          </button>
        </section>

        <!-- miembros -->
        <section class="block">
          <div class="bh"><h2>Miembros</h2>
            @if (role() !== 'player') { <button type="button" class="link-btn" (click)="invite()">+ Invitar</button> }
          </div>
          <ul class="members">
            @for (u of members(); track u.user_id) {
              <li>
                <button type="button" class="mem" (click)="role() === 'owner' && u.role !== 'owner' && memberFor.set(u)">
                  @if (u.avatar) { <img [src]="u.avatar" alt="" referrerpolicy="no-referrer" /> } @else { <span class="av">{{ u.name[0] }}</span> }
                  <span class="mn">
                    <strong>{{ u.name }}</strong>
                    <small>{{ playerName(u.player_id) || 'Sin jugador elegido' }}</small>
                  </span>
                  <span class="badge" [attr.data-r]="u.role">{{ ROLE[u.role] }}</span>
                </button>
              </li>
            } @empty {
              <li class="none">{{ data.online ? 'Cargando…' : 'Los miembros funcionan con la cuenta conectada.' }}</li>
            }
          </ul>
          @if (members().length === 1 && role() === 'owner') {
            <p class="hint">Invita a tus amigos: con el link se unen, eligen quién son en el plantel y les avisamos de cada partido.</p>
          }
        </section>

        <!-- tácticas -->
        <a class="block row-link" routerLink="/tacticas">
          <span>🧠 <b>Tácticas del equipo</b><small>{{ tacticCount() }} guardadas · jugadas animadas para compartir</small></span>
          <span class="go">›</span>
        </a>
        @if (role() !== 'owner') {
          <button type="button" class="leave" (click)="leave()">Salir de {{ s.name }}</button>
        }
      } @else if (data.squadsLoaded()) {
        <p class="sub">Creando tu equipo…</p>
      } @else {
        <p class="sub">Cargando…</p>
      }
    </div>

    @if (sq() && role() !== 'player') {
      <button type="button" class="fab" (click)="matchOpen.set(true)">+ Partido</button>
    }

    <!-- miembro: rol y quitar -->
    @if (memberFor(); as u) {
      <div class="sheet-backdrop" (click)="memberFor.set(null)"></div>
      <div class="sheet opts" role="dialog" aria-label="Opciones del miembro">
        <div class="sheet-head"><strong>{{ u.name }}</strong><button type="button" class="x" (click)="memberFor.set(null)" aria-label="Cerrar">×</button></div>
        @if (u.role === 'player') {
          <button type="button" class="ghost row" (click)="setRole(u, 'captain')">⭐ Hacer capitán <small>· edita alineaciones y crea partidos</small></button>
        } @else {
          <button type="button" class="ghost row" (click)="setRole(u, 'player')">Quitar capitán</button>
        }
        <button type="button" class="ghost row danger" (click)="removeMember(u)">Quitar del equipo</button>
      </div>
    }

    <!-- invitar -->
    @if (inviteOpen() && sq(); as s) {
      <div class="sheet-backdrop" (click)="inviteOpen.set(false)"></div>
      <div class="sheet inv" role="dialog" aria-label="Invitar al equipo">
        <div class="sheet-head"><strong>Invitar a {{ s.name }}</strong><button type="button" class="x" (click)="inviteOpen.set(false)" aria-label="Cerrar">×</button></div>
        <p class="hint">Quien abra el link entra con Google, elige quién es del plantel y queda en el equipo. Le avisamos de cada partido nuevo.</p>
        <div class="link-box">{{ data.inviteUrl(s) }}</div>
        <button type="button" class="primary wide" (click)="shareInvite()">📤 Compartir link</button>
        @if (role() === 'owner') {
          <button type="button" class="link-btn" (click)="newInvite()">Cambiar el link (el anterior deja de servir)</button>
        }
      </div>
    }

    <!-- opciones de una alineación -->
    @if (menuFor(); as lid) {
      <div class="sheet-backdrop" (click)="menuFor.set(null)"></div>
      <div class="sheet opts" role="dialog" aria-label="Opciones de la alineación">
        <button type="button" class="ghost row" (click)="renameLineup(lid)">✏️ Cambiar nombre</button>
        <button type="button" class="ghost row" (click)="duplicateLineup(lid)">⧉ Duplicar</button>
        <button type="button" class="ghost row" (click)="matchFrom(lid)">📅 Crear partido con esta</button>
        <button type="button" class="ghost row danger" (click)="deleteLineup(lid)">🗑 Eliminar</button>
        <button type="button" class="primary row" (click)="menuFor.set(null)">Listo</button>
      </div>
    }

    <!-- plantel -->
    @if (rosterOpen() && sq(); as s) {
      <div class="sheet-backdrop" (click)="rosterOpen.set(false)"></div>
      <div class="sheet roster-sheet" role="dialog" aria-label="Plantel del equipo">
        <div class="sheet-head">
          <strong>Plantel de {{ s.name }} <small>{{ s.player_ids.length }}</small></strong>
          <button type="button" class="x" (click)="rosterOpen.set(false)" aria-label="Cerrar">×</button>
        </div>
        <div class="quick">
          <button type="button" class="chip sm" (click)="setRoster(allIds())">Todos</button>
          <button type="button" class="chip sm" (click)="setRoster([])">Ninguno</button>
          <a class="chip sm" routerLink="/jugadores" (click)="rosterOpen.set(false)">+ Crear jugador</a>
        </div>
        <ul class="pick">
          @for (p of data.players(); track p.id) {
            <li>
              <label [class.on]="s.player_ids.includes(p.id)">
                <input type="checkbox" [checked]="s.player_ids.includes(p.id)" (change)="toggle(p.id)" />
                <span class="n">{{ p.number }}</span>
                <span class="nm">{{ p.nickname || p.name }}</span>
              </label>
            </li>
          } @empty {
            <li class="none">Todavía no hay jugadores. <a routerLink="/jugadores">Agrégalos aquí</a>.</li>
          }
        </ul>
        <button type="button" class="primary wide" (click)="rosterOpen.set(false)">Listo</button>
      </div>
    }

    <!-- editar equipo -->
    @if (edit(); as e) {
      <div class="sheet-backdrop" (click)="edit.set(null)"></div>
      <form class="sheet editsq" (ngSubmit)="saveEdit()" role="dialog" aria-label="Editar equipo">
        <div class="sheet-head">
          <strong>{{ isNew() ? 'Nuevo equipo' : 'Editar equipo' }}</strong>
          <button type="button" class="x" (click)="edit.set(null)" aria-label="Cerrar">×</button>
        </div>
        <div class="ed-top">
          <app-jersey class="kit" [kit]="e.kit" [number]="10" />
          <label class="nm"><span>Nombre</span><input name="name" maxlength="40" required [(ngModel)]="e.name" autocapitalize="words" /></label>
        </div>
        <p class="lbl">Camiseta</p>
        <div class="presets">
          @for (k of PRESETS; track $index) {
            <button type="button" class="pre" [class.on]="k.primary === e.kit.primary && k.secondary === e.kit.secondary" (click)="setKit(k)" aria-label="Elegir camiseta">
              <app-jersey [kit]="k" />
            </button>
          }
        </div>
        <div class="colors">
          <label><span>Principal</span><input type="color" [value]="e.kit.primary" (input)="setKit({ primary: $any($event.target).value })" /></label>
          <label><span>Detalles</span><input type="color" [value]="e.kit.secondary" (input)="setKit({ secondary: $any($event.target).value })" /></label>
          <label class="logo">
            @if (e.logo) {
              <img [src]="e.logo" alt="" />
            }
            <span>{{ e.logo ? 'Cambiar logo' : '🛡️ Subir logo' }}</span>
            <input type="file" accept="image/*" hidden (change)="pickLogo($event)" />
          </label>
        </div>
        <div class="btns">
          @if (!isNew() && data.squads().length > 1) {
            <button type="button" class="ghost danger" (click)="removeSquad()">Eliminar</button>
          }
          <button type="submit" class="primary" [disabled]="!e.name.trim()">{{ isNew() ? 'Crear equipo' : 'Guardar' }}</button>
        </div>
      </form>
    }

    @if (matchOpen() && sq(); as s) {
      <app-new-match [squad]="s.id" [lineup]="matchLineup()" (closed)="matchOpen.set(false)" (created)="openMatch($event)" />
    }

    @if (busy()) {
      <div class="busy"><span class="spin"></span>{{ busy() }}</div>
    }
    @if (toast()) {
      <div class="toast">{{ toast() }}</div>
    }
  `,
  styles: `
    :host { display: block; padding-bottom: 96px; }
    .squads { margin: 0 -16px 12px; padding: 0 16px; }
    .scroller { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; > * { flex: none; } }
    .chip .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; border: 1px solid rgba(255,255,255,.4); vertical-align: -1px; }
    .chip.add { border-style: dashed; color: var(--accent); }
    .hero { display: flex; align-items: center; gap: 12px; margin-bottom: 12px;
      .kit { width: 64px; flex: none; }
      .who { flex: 1; min-width: 0; h1 { margin: 0; font-size: 24px; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } small { color: var(--muted); } }
      .edit { padding: 10px 12px; } }
    .plan-card { display: flex; gap: 10px; padding: 12px; border-radius: 16px; margin-bottom: 12px;
      background: linear-gradient(135deg, rgba(198,241,53,.14), rgba(198,241,53,.03) 60%), var(--card); border: 1px solid rgba(198,241,53,.35);
      .pc-ico { font-size: 24px; } .pc-txt { flex: 1; display: grid; gap: 2px; } strong { font-size: 15px; } small { color: var(--muted); font-size: 12.5px; line-height: 1.35; }
      .pc-btns { margin-top: 7px; button { min-height: 40px; padding: 8px 14px; } } }
    .match { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 16px; margin-bottom: 14px; text-decoration: none; color: var(--text);
      background: var(--card); border: 1px solid var(--line);
      .cal { width: 50px; flex: none; text-align: center; border-radius: 12px; overflow: hidden; background: #fff; color: #111;
        b { display: block; font: 400 24px/1.25 'Anton', Impact, sans-serif; } span { display: block; background: var(--accent); font-size: 10px; font-weight: 900; text-transform: uppercase; padding: 2px 0; } }
      .mi { flex: 1; min-width: 0; display: grid; gap: 1px; small { color: var(--muted); font-size: 12px; text-transform: capitalize; } strong { font-size: 16px; } }
      .warn { font-size: 12px; color: #ffd60a; font-weight: 700; } }
    .go { font-size: 24px; color: var(--muted); }
    .block { margin-bottom: 14px; }
    .bh { display: flex; align-items: center; justify-content: space-between; h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin: 0 0 6px; } }
    .link-btn { background: none; border: 0; color: var(--accent); font: inherit; font-weight: 700; font-size: 14px; padding: 6px; cursor: pointer; }
    .lineups { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .lineups li { display: flex; align-items: center; gap: 6px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 8px; }
    .li { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; color: inherit; text-decoration: none; }
    .mini { position: relative; width: 44px; height: 62px; flex: none; border-radius: 6px; background: repeating-linear-gradient(180deg, #2f8f4e 0 12.5%, #2a8447 12.5% 25%); border: 1px solid rgba(255,255,255,.25);
      i { position: absolute; width: 7px; height: 7px; margin: -3.5px; border-radius: 50%; background: var(--accent); } i.e { background: transparent; border: 1px dashed rgba(255,255,255,.7); } }
    .lt { display: grid; gap: 2px; min-width: 0; strong { font-size: 16px; } small { color: var(--muted); font-size: 12px; } .tac { color: var(--accent); } }
    .more { padding: 10px 12px; font-size: 18px; }
    .empty { justify-content: center; padding: 18px !important; color: var(--muted); font-size: 14px; text-align: center; }
    .roster { width: 100%; display: flex; flex-wrap: wrap; gap: 6px; padding: 10px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); cursor: pointer; color: var(--text);
      img, .av { width: 36px; height: 36px; border-radius: 50%; object-fit: cover; } .av { display: grid; place-items: center; background: #24553a; font-weight: 800; font-size: 13px; }
      .more { background: rgba(255,255,255,.1); } .none { color: var(--muted); font-size: 14px; padding: 8px 4px; } }
    .row-link { display: flex; align-items: center; justify-content: space-between; padding: 14px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); color: var(--text); text-decoration: none;
      > span:first-child { display: grid; } small { color: var(--muted); font-size: 12px; } }
    .fab { text-decoration: none; }
    .rb { margin-left: 5px; font-size: 10px; font-weight: 900; color: var(--accent); }
    .hero .invite { padding: 8px 10px; white-space: nowrap; font-size: 14px; }
    .hero .kit { width: 54px !important; }
    .rsvp { display: flex; align-items: center; gap: 6px; margin: -6px 0 14px; padding: 10px 12px; border-radius: 0 0 16px 16px; background: rgba(255,255,255,.04); border: 1px solid var(--line); border-top: 0;
      .q { font-weight: 800; margin-right: auto; font-size: 14px; } .link { color: var(--accent); text-decoration: none; font-weight: 700; }
      .avb { min-height: 38px; padding: 6px 10px; border-radius: 10px; border: 1px solid var(--line); background: rgba(255,255,255,.05); color: var(--text); font-weight: 700; font-size: 13px; cursor: pointer; }
      .avb.si.on { background: #22c55e; border-color: #22c55e; color: #052e14; } .avb.duda.on { background: #facc15; border-color: #facc15; color: #2b2300; } .avb.no.on { background: #ef4444; border-color: #ef4444; color: #fff; } }
    .match:has(+ .rsvp) { border-radius: 16px 16px 0 0; margin-bottom: 6px; }
    .members { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px;
      .mem { width: 100%; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; background: var(--card); border: 1px solid var(--line); color: var(--text); text-align: left; cursor: pointer; }
      img, .av { width: 34px; height: 34px; border-radius: 50%; object-fit: cover; flex: none; } .av { display: grid; place-items: center; background: #24553a; font-weight: 800; }
      .mn { flex: 1; min-width: 0; display: grid; strong { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } small { color: var(--muted); font-size: 12px; } }
      .badge { font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 999px; background: rgba(255,255,255,.08); color: var(--muted); }
      .badge[data-r='owner'] { background: var(--accent); color: #0c1f14; } .badge[data-r='captain'] { background: rgba(198,241,53,.18); color: var(--accent); }
      .none { color: var(--muted); font-size: 13px; padding: 6px; } }
    .hint { color: var(--muted); font-size: 13px; line-height: 1.4; margin: 8px 0 0; }
    .inv { display: grid; gap: 10px; .hint { margin: 0; } }
    .link-box { padding: 12px; border-radius: 12px; background: rgba(255,255,255,.05); border: 1px dashed var(--line); font-size: 13px; word-break: break-all; user-select: all; }
    .leave { display: block; margin: 18px auto 0; background: none; border: 0; color: #ff8a8a; font: inherit; font-size: 14px; text-decoration: underline; cursor: pointer; }
    .opts { display: grid; gap: 8px; }
    .row { width: 100%; text-align: left; justify-content: flex-start; }
    .roster-sheet { display: grid; gap: 10px; max-height: 85dvh; }
    .quick { display: flex; gap: 6px; flex-wrap: wrap; a { text-decoration: none; } }
    .pick { list-style: none; margin: 0; padding: 0; overflow-y: auto; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; max-height: 52dvh;
      label { display: flex; align-items: center; gap: 8px; padding: 10px; border-radius: 12px; background: rgba(255,255,255,.04); border: 1px solid var(--line); cursor: pointer; min-width: 0; }
      label.on { border-color: rgba(198,241,53,.6); background: rgba(198,241,53,.1); }
      input { width: 18px; height: 18px; accent-color: var(--accent); flex: none; }
      .n { font-weight: 900; color: var(--accent); font-size: 13px; } .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
      .none { grid-column: 1 / -1; color: var(--muted); a { color: var(--accent); } } }
    .wide { width: 100%; min-height: 48px; }
    .editsq { display: grid; gap: 10px; }
    .ed-top { display: flex; gap: 12px; align-items: center; .kit { width: 64px; flex: none; } .nm { flex: 1; } }
    label { display: grid; gap: 4px; span { font-size: 12px; color: var(--muted); } }
    .lbl { margin: 0; font-size: 12px; color: var(--muted); font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }
    .presets { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none;
      .pre { flex: none; width: 52px; padding: 4px; border-radius: 12px; border: 1.5px solid var(--line); background: rgba(255,255,255,.04); cursor: pointer; }
      .pre.on { border-color: var(--accent); } }
    .colors { display: flex; gap: 10px; align-items: end;
      input[type=color] { width: 56px; height: 40px; border-radius: 10px; border: 1px solid var(--line); background: none; padding: 2px; }
      .logo { margin-left: auto; display: flex; align-items: center; gap: 8px; cursor: pointer; span { color: var(--accent); font-size: 14px; font-weight: 700; } img { width: 36px; height: 36px; object-fit: contain; } } }
    .btns { display: flex; gap: 8px; button { flex: 1; padding: 13px; } }
  `,
})
export class TeamPage implements OnInit {
  protected readonly data = inject(DataService);
  private readonly router = inject(Router);
  /** /equipo/:id para abrir un equipo concreto */
  readonly id = input<string>();
  /** ?plantel=1 abre el plantel (desde el editor) */
  readonly plantel = input<string>();
  protected readonly PRESETS = KIT_PRESETS;

  protected readonly sq = computed(() => this.data.currentSquad());
  protected readonly matches = signal<Lineup[]>([]);
  protected readonly tactics = signal<{ squad_id?: string | null }[]>([]);
  protected readonly menuFor = signal<string | null>(null);
  protected readonly rosterOpen = signal(false);
  protected readonly matchOpen = signal(false);
  protected readonly matchLineup = signal<string | null>(null);
  protected readonly edit = signal<Squad | null>(null);
  protected readonly isNew = signal(false);
  protected readonly busy = signal<string | null>(null);
  protected readonly toast = signal<string | null>(null);

  protected readonly roster = computed(() => this.data.rosterOf(this.sq()));
  protected readonly role = computed<SquadRole>(() => this.sq()?.role ?? 'owner');
  protected readonly ROLE: Record<SquadRole, string> = { owner: 'Dueño', captain: 'Capitán', player: 'Jugador' };
  protected readonly AV: { id: Availability; icon: string; label: string }[] = [
    { id: 'si', icon: '✓', label: 'Voy' },
    { id: 'duda', icon: '?', label: 'Duda' },
    { id: 'no', icon: '✕', label: 'No' },
  ];
  protected readonly members = signal<SquadMember[]>([]);
  protected readonly memberFor = signal<SquadMember | null>(null);
  protected readonly inviteOpen = signal(false);
  private readonly matchAv = signal<Record<string, Availability>>({});

  /** ¿Mi jugador está convocado en el próximo partido? */
  protected readonly myInMatch = computed(() => {
    const m = this.upcoming();
    const me = this.sq()?.my_player_id;
    return !!m && !!me && m.teams.some((t) => t.slots.includes(me) || t.bench.includes(me));
  });
  protected readonly myAv = computed(() => {
    const me = this.sq()?.my_player_id;
    return me ? (this.matchAv()[me] ?? null) : null;
  });

  constructor() {
    // miembros del equipo elegido
    effect(() => {
      const id = this.sq()?.id;
      untracked(() => {
        this.members.set([]);
        if (id && this.data.online) this.data.squadMembers(id).then((m) => this.members.set(m)).catch(() => null);
      });
    });
    // asistencia del próximo partido (para confirmar desde aquí)
    effect(() => {
      const id = this.upcoming()?.id;
      untracked(() => {
        this.matchAv.set({});
        if (id) this.data.getAvailability(id).then((a) => this.matchAv.set(a)).catch(() => null);
      });
    });
  }

  protected playerName(id: string | null): string {
    if (!id) return '';
    const p = this.data.playerMap().get(id);
    return p ? `${p.number} · ${p.nickname || p.name}` : '';
  }

  protected async setMyAv(st: Availability): Promise<void> {
    const m = this.upcoming();
    const me = this.sq()?.my_player_id;
    if (!m?.id || !me) return;
    const prev = this.matchAv()[me] ?? null;
    const next = prev === st ? null : st;
    this.matchAv.update((a) => {
      const c = { ...a };
      if (next) c[me] = next;
      else delete c[me];
      return c;
    });
    try {
      await this.data.setAvailability(m.id, me, next);
      if (next === 'si') this.flash('¡Nos vemos en la cancha! ⚽');
    } catch (e) {
      this.matchAv.update((a) => ({ ...a, ...(prev ? { [me]: prev } : {}) }));
      this.flash(errMsg(e));
    }
  }

  // ---------- invitar y miembros ----------
  protected invite(): void {
    if (!this.data.online) {
      this.flash('Las invitaciones funcionan con la cuenta conectada');
      return;
    }
    this.inviteOpen.set(true);
  }

  protected async shareInvite(): Promise<void> {
    const s = this.sq();
    const url = s && this.data.inviteUrl(s);
    if (!s || !url) return;
    const text = `⚽ Únete a ${s.name} en alineate: te avisamos de cada partido y confirmas con un toque.`;
    try {
      if (navigator.share) {
        await navigator.share({ text, url });
        return;
      }
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      this.flash('Link copiado: pégalo en el grupo');
    } catch {
      this.flash('Copia este link: ' + url);
    }
  }

  protected async newInvite(): Promise<void> {
    const s = this.sq();
    if (!s || !confirm('¿Crear un link nuevo? El anterior deja de funcionar (los que ya se unieron siguen).')) return;
    try {
      await this.data.resetInvite(s.id);
      this.flash('Link nuevo listo');
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  protected async setRole(u: SquadMember, role: 'captain' | 'player'): Promise<void> {
    const s = this.sq();
    this.memberFor.set(null);
    if (!s) return;
    try {
      await this.data.setMemberRole(s.id, u.user_id, role);
      this.members.update((l) => l.map((x) => (x.user_id === u.user_id ? { ...x, role } : x)));
      this.flash(role === 'captain' ? `${u.name} ahora es capitán ⭐` : `${u.name} ya no es capitán`);
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  protected async removeMember(u: SquadMember): Promise<void> {
    const s = this.sq();
    this.memberFor.set(null);
    if (!s || !confirm(`¿Quitar a ${u.name} del equipo?`)) return;
    try {
      await this.data.removeMember(s.id, u.user_id);
      this.members.update((l) => l.filter((x) => x.user_id !== u.user_id));
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  protected async leave(): Promise<void> {
    const s = this.sq();
    if (!s || !confirm(`¿Salir de ${s.name}? Ya no verás sus partidos.`)) return;
    try {
      await this.data.leaveSquad(s.id);
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  protected readonly upcoming = computed(() => {
    const s = this.sq();
    const list = this.matches().filter((m) => m.squad_id === s?.id && this.data.isUpcoming(m));
    return list.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))[0] ?? null;
  });

  protected readonly tacticCount = computed(() => this.tactics().filter((t) => t.squad_id === this.sq()?.id).length);

  protected readonly next = computed<NextCard | null>(() => {
    const s = this.sq();
    if (!s || !this.data.loaded() || this.role() === 'player') return null;
    if (this.role() === 'captain') return null;
    if (!this.data.players().length) return { id: 'players', icon: '👋', title: 'Primero, tu plantel', text: 'Agrega a tus amigos con número y foto. Se usan en todos tus equipos.', cta: 'Agregar jugadores' };
    if (!s.player_ids.length) return { id: 'roster', icon: '👥', title: '¿Quiénes juegan en este equipo?', text: 'Elige de tu lista de jugadores. Puedes tener varios equipos con planteles distintos.', cta: 'Elegir plantel' };
    if (!s.lineups.length) return { id: 'lineup', icon: '⚽', title: 'Arma la alineación titular', text: 'Guárdala en el equipo y úsala en todos los partidos que quieras.', cta: 'Armar alineación' };
    if (!this.upcoming()) return { id: 'match', icon: '📅', title: '¿Cuándo es el próximo partido?', text: 'Crea el partido, manda el link y ve quién confirma.', cta: 'Crear partido' };
    if (this.data.online && this.members().length === 1 && !this.data.readFlag('invite-hint-' + s.id)) {
      return { id: 'invite', icon: '🤝', title: 'Suma a tus amigos al equipo', text: 'Con un link se unen y les llega cada partido: confirman sin que tengas que mandarles nada.', cta: 'Invitar' };
    }
    return null;
  });

  async ngOnInit(): Promise<void> {
    const list = await this.data.ensureSquads();
    // el paso a paso solo para quien empieza de cero (en otro celular ya tiene sus equipos)
    if (!list.length && !this.data.readFlag('onboarded')) {
      await this.waitPlayers();
      if (!this.data.players().length) {
        this.router.navigateByUrl('/empezar', { replaceUrl: true });
        return;
      }
    }
    if (list.length) this.data.writeFlag('onboarded');
    const id = this.id();
    if (id && list.some((s) => s.id === id)) this.data.selectSquad(id);
    if (!list.length) {
      // primera vez con el modelo de equipos: uno con todo el plantel
      try {
        await this.waitPlayers();
        const s = await this.data.saveSquad(this.data.newSquad('Mi equipo'));
        this.data.selectSquad(s.id);
      } catch (e) {
        this.flash(errMsg(e));
      }
    }
    if (this.plantel()) this.rosterOpen.set(true);
    this.data.listLineups().then((m) => this.matches.set(m)).catch(() => null);
    this.data.listTactics().then((t) => this.tactics.set(t)).catch(() => null);
  }

  private async waitPlayers(): Promise<void> {
    for (let i = 0; i < 40 && !this.data.loaded(); i++) await new Promise((r) => setTimeout(r, 100));
  }

  // ---------- siguiente paso ----------
  protected runNext(id: string): void {
    if (id === 'players') this.router.navigateByUrl('/jugadores');
    else if (id === 'roster') this.rosterOpen.set(true);
    else if (id === 'lineup') this.newLineup('Titular');
    else if (id === 'match') this.matchOpen.set(true);
    else if (id === 'invite') {
      this.data.writeFlag('invite-hint-' + this.sq()!.id);
      this.invite();
    }
  }

  // ---------- alineaciones ----------
  protected filled(l: SquadLineup): number {
    return l.data.teams.reduce((n, t) => n + t.slots.filter(Boolean).length, 0);
  }

  /** Puntitos de la mini cancha (solo el primer equipo) */
  protected dots(l: SquadLineup): { x: number; y: number; on: boolean }[] {
    const t = l.data.teams[0];
    const rows = t.formation.split('-').map(Number);
    const out = [{ x: 50, y: 90, on: !!t.slots[0] }];
    let k = 1;
    rows.forEach((count, r) => {
      const y = rows.length === 1 ? 45 : 72 - (52 * r) / (rows.length - 1);
      for (let i = 0; i < count; i++) out.push({ x: count === 1 ? 50 : 50 + ((i + 1) / (count + 1) - 0.5) * 100, y, on: !!t.slots[k++] });
    });
    return out;
  }

  protected async newLineup(name?: string): Promise<void> {
    const s = this.sq();
    if (!s) return;
    const n = name ?? (s.lineups.length ? `Alineación ${s.lineups.length + 1}` : 'Titular');
    const base = s.lineups[s.lineups.length - 1];
    const sl = this.data.blankSquadLineup(s, n, base?.data.format ?? 7);
    this.busy.set('Creando…');
    try {
      await this.data.saveSquadLineup(s.id, sl);
      this.router.navigate(['/equipo', s.id, 'alineacion', sl.id]);
    } catch (e) {
      this.flash(errMsg(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected async renameLineup(lid: string): Promise<void> {
    const s = this.sq();
    const l = s?.lineups.find((x) => x.id === lid);
    this.menuFor.set(null);
    if (!s || !l) return;
    const name = prompt('Nombre de la alineación', l.name)?.trim();
    if (!name) return;
    await this.data.saveSquadLineup(s.id, { ...l, name }).catch((e) => this.flash(errMsg(e)));
  }

  protected async duplicateLineup(lid: string): Promise<void> {
    const s = this.sq();
    const l = s?.lineups.find((x) => x.id === lid);
    this.menuFor.set(null);
    if (!s || !l) return;
    await this.data.saveSquadLineup(s.id, { ...structuredClone(l), id: uid(), name: l.name + ' (copia)' }).catch((e) => this.flash(errMsg(e)));
    this.flash('Alineación duplicada');
  }

  protected async deleteLineup(lid: string): Promise<void> {
    const s = this.sq();
    const l = s?.lineups.find((x) => x.id === lid);
    this.menuFor.set(null);
    if (!s || !l || !confirm(`¿Eliminar la alineación "${l.name}"? Los partidos ya creados mantienen su copia.`)) return;
    await this.data.deleteSquadLineup(s.id, lid).catch((e) => this.flash(errMsg(e)));
  }

  protected matchFrom(lid: string): void {
    this.menuFor.set(null);
    this.matchLineup.set(lid);
    this.matchOpen.set(true);
  }

  protected openMatch(m: Lineup): void {
    this.matchOpen.set(false);
    this.router.navigate(['/partido', m.id]);
  }

  // ---------- plantel ----------
  protected allIds(): string[] {
    return this.data.players().map((p) => p.id);
  }

  protected toggle(id: string): void {
    const s = this.sq();
    if (!s) return;
    this.setRoster(s.player_ids.includes(id) ? s.player_ids.filter((x) => x !== id) : [...s.player_ids, id]);
  }

  private rosterTimer: ReturnType<typeof setTimeout> | undefined;
  protected setRoster(ids: string[]): void {
    const s = this.sq();
    if (!s) return;
    // se ve al instante y se guarda un momento después
    const next = { ...s, player_ids: ids };
    this.data.squads.update((l) => l.map((x) => (x.id === s.id ? next : x)));
    clearTimeout(this.rosterTimer);
    this.rosterTimer = setTimeout(() => this.data.saveSquad(this.data.squads().find((x) => x.id === s.id)!).catch((e) => this.flash(errMsg(e))), 600);
  }

  // ---------- equipo ----------
  protected openEdit(): void {
    const s = this.sq();
    if (!s) return;
    this.isNew.set(false);
    this.edit.set(structuredClone(s));
  }

  protected createSquad(): void {
    this.isNew.set(true);
    this.edit.set(this.data.newSquad('', []));
  }

  protected setKit(patch: Partial<Kit>): void {
    this.edit.update((e) => (e ? { ...e, kit: { ...e.kit, ...patch } } : e));
  }

  protected async pickLogo(ev: Event): Promise<void> {
    const el = ev.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    this.busy.set('Subiendo logo…');
    try {
      const url = await this.data.uploadLogo(await resizeKit(file, 256));
      this.edit.update((e) => (e ? { ...e, logo: url } : e));
    } catch (e) {
      this.flash(errMsg(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected async saveEdit(): Promise<void> {
    const e = this.edit();
    if (!e) return;
    this.busy.set('Guardando…');
    try {
      // el nombre y la camiseta del equipo se aplican a sus alineaciones
      const lineups = e.lineups.map((l) => {
        const d = structuredClone(l.data);
        if (d.teams[0]) {
          d.teams[0].name = e.name.trim();
          d.teams[0].kit = { ...e.kit };
        }
        return { ...l, data: d };
      });
      const s = await this.data.saveSquad({ ...e, lineups });
      this.data.selectSquad(s.id);
      this.edit.set(null);
      if (this.isNew()) this.rosterOpen.set(true);
    } catch (err) {
      this.flash(errMsg(err));
    } finally {
      this.busy.set(null);
    }
  }

  protected async removeSquad(): Promise<void> {
    const e = this.edit();
    if (!e || !confirm(`¿Eliminar el equipo "${e.name}" con sus alineaciones? Los partidos y jugadores no se borran.`)) return;
    try {
      await this.data.deleteSquad(e.id);
      this.edit.set(null);
    } catch (err) {
      this.flash(errMsg(err));
    }
  }

  private flash(t: string): void {
    this.toast.set(t);
    setTimeout(() => this.toast() === t && this.toast.set(null), 2800);
  }
}
