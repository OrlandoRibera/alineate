import { Component, ElementRef, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { FORMATIONS, FORMATS } from '../core/formations';
import { KIT_PRESETS, Kit, Lineup, PATTERNS, POSITIONS, Player, Team } from '../core/models';
import { daysLeft, errMsg as msg, readLocal, shuffle, shareOrDownload, slug, uid, writeLocal } from '../core/utils';
import { JerseyComponent } from '../ui/jersey.component';
import { PitchComponent, SlotRef } from '../ui/pitch.component';

function makeTeam(name: string, kit: Kit, format: number): Team {
  return { name, kit: { ...kit }, formation: FORMATIONS[format][0], slots: Array(format).fill(null), bench: [] };
}

function newLineup(): Lineup {
  return {
    id: null,
    title: '',
    date: '',
    place: '',
    format: 7,
    display: 'kit',
    teams: [makeTeam('Mi equipo', KIT_PRESETS[0], 7)],
    snap: {},
  };
}

type Where = { team: number; slot: number; bench: boolean } | null;

@Component({
  selector: 'app-editor',
  standalone: true,
  imports: [FormsModule, PitchComponent, JerseyComponent, RouterLink],
  templateUrl: './editor.page.html',
  styleUrl: './editor.page.scss',
})
export class EditorPage implements OnInit {
  protected readonly data = inject(DataService);
  private readonly router = inject(Router);
  readonly id = input<string>();

  protected readonly FORMATS = FORMATS;
  protected readonly FORMATIONS = FORMATIONS;
  protected readonly PATTERNS = PATTERNS;
  protected readonly PRESETS = KIT_PRESETS;

  protected readonly lineup = signal<Lineup>(readLocal<Lineup>('draft') ?? newLineup());
  protected readonly selected = signal<SlotRef | null>(null);
  protected readonly kitOpen = signal<number | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly toast = signal<{ text: string; undo: boolean } | null>(null);
  private readonly history = signal<Lineup[]>([]);
  protected readonly canUndo = computed(() => this.history().length > 0);
  protected readonly link = signal<string | null>(null);
  protected query = '';
  protected quickName = '';
  protected quickNumber: number | null = null;

  private readonly pitch = viewChild.required(PitchComponent);
  private readonly info = viewChild.required<ElementRef<HTMLElement>>('info');
  private readonly titleInput = viewChild.required<ElementRef<HTMLInputElement>>('titleInput');

  protected readonly placedCount = computed(
    () => this.lineup().teams.reduce((n, t) => n + t.slots.filter(Boolean).length, 0),
  );
  protected readonly expiresIn = computed(() => daysLeft(this.lineup().expires_at));

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) return;
    this.busy.set('Cargando…');
    try {
      const l = await this.data.getLineup(id);
      if (l) this.lineup.set(l);
      else this.flash('Esa alineación ya venció o no existe');
    } catch (e) {
      this.flash(msg(e));
    } finally {
      this.busy.set(null);
    }
  }

  // ---------- estado ----------
  protected mut(fn: (l: Lineup) => void, track = true): void {
    if (track) this.history.update((h) => [...h.slice(-29), this.lineup()]);
    const next = structuredClone(this.lineup());
    fn(next);
    this.lineup.set(next);
    writeLocal('draft', next);
  }

  protected setField<K extends 'title' | 'date' | 'place' | 'display'>(k: K, v: Lineup[K]): void {
    this.mut((l) => (l[k] = v), k === 'display');
  }

  protected undo(): void {
    const h = this.history();
    if (!h.length) return;
    this.lineup.set(h[h.length - 1]);
    writeLocal('draft', h[h.length - 1]);
    this.history.set(h.slice(0, -1));
    this.selected.set(null);
    this.toast.set(null);
  }

  protected focusInfo(): void {
    this.info().nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => this.titleInput().nativeElement.focus({ preventScroll: true }), 350);
  }

  protected swapSlots(a: SlotRef, b: SlotRef): void {
    this.mut((l) => {
      const ta = l.teams[a.team].slots;
      const tb = l.teams[b.team].slots;
      const x = ta[a.slot];
      ta[a.slot] = tb[b.slot];
      tb[b.slot] = x;
    });
  }

  protected posLabel(id: string): string {
    return POSITIONS.find((p) => p.id === id)?.label ?? '';
  }

  /** Disponibles primero, luego los que ya están en el partido */
  protected sortedPlayers(): Player[] {
    const l = this.lineup();
    const list = this.visiblePlayers();
    const free = list.filter((p) => !locate(l, p.id));
    const used = list.filter((p) => !!locate(l, p.id));
    this.placedFrom = used.length && free.length ? free.length : used.length ? 0 : -1;
    return [...free, ...used];
  }
  private placedFrom = -1;
  protected firstPlacedIndex(): number {
    return this.placedFrom;
  }

  protected setTeamField<K extends 'name' | 'formation'>(ti: number, k: K, v: Team[K]): void {
    this.mut((l) => (l.teams[ti][k] = v), k !== 'name');
  }

  protected onPitch(t: Team): number {
    return t.slots.filter(Boolean).length;
  }

  protected setFormat(n: number): void {
    this.mut((l) => {
      l.format = n;
      for (const t of l.teams) {
        t.formation = FORMATIONS[n][0];
        const extra = t.slots.slice(n).filter((x): x is string => !!x);
        t.slots = Array.from({ length: n }, (_, i) => t.slots[i] ?? null);
        t.bench = [...t.bench, ...extra];
      }
    });
    this.selected.set(null);
  }

  protected setTeams(count: number): void {
    this.mut((l) => {
      if (count === 2 && l.teams.length === 1) {
        if (l.teams[0].name === 'Mi equipo') l.teams[0].name = 'Equipo A';
        l.teams.push(makeTeam('Equipo B', KIT_PRESETS[1], l.format));
      } else if (count === 1 && l.teams.length === 2) {
        l.teams.pop();
      }
    });
    this.kitOpen.set(null);
    this.selected.set(null);
  }

  protected setKit(ti: number, patch: Partial<Kit>, track = true): void {
    this.mut((l) => Object.assign(l.teams[ti].kit, patch), track);
  }

  protected reset(): void {
    this.history.update((h) => [...h.slice(-29), this.lineup()]);
    this.lineup.set(newLineup());
    writeLocal('draft', this.lineup());
    this.flash('Alineación nueva', true);
    scrollTo({ top: 0, behavior: 'smooth' });
    this.link.set(null);
    this.selected.set(null);
    if (this.id()) this.router.navigateByUrl('/');
  }

  // ---------- selección de jugadores ----------
  protected whereLabel(id: string): string {
    const l = this.lineup();
    const w = locate(l, id);
    if (!w) return '';
    const team = l.teams.length === 2 ? l.teams[w.team].name + ' · ' : '';
    return team + (w.bench ? 'Suplente' : w.slot === 0 ? 'En el arco' : 'En cancha');
  }

  protected visiblePlayers(): Player[] {
    const q = this.query.trim().toLowerCase();
    const list = this.data.players();
    if (!q) return list;
    return list.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.nickname ?? '').toLowerCase().includes(q) || String(p.number) === q,
    );
  }

  protected currentId(): string | null {
    const s = this.selected();
    if (!s || s.slot < 0) return null;
    return this.lineup().teams[s.team].slots[s.slot];
  }

  protected choose(playerId: string): void {
    const ref = this.selected();
    if (!ref) return;
    this.mut((l) => {
      const from = locate(l, playerId);
      if (ref.slot === -1) {
        removeFrom(l, playerId);
        l.teams[ref.team].bench.push(playerId);
        return;
      }
      const target = l.teams[ref.team];
      const prev = target.slots[ref.slot];
      if (prev === playerId) return;
      removeFrom(l, playerId);
      target.slots[ref.slot] = playerId;
      // si venía de otra posición, intercambia
      if (prev && from) {
        if (from.bench) l.teams[from.team].bench.push(prev);
        else l.teams[from.team].slots[from.slot] = prev;
      }
    });
    this.selected.set(null);
    this.query = '';
    navigator.vibrate?.(10);
  }

  protected clearSlot(toBench: boolean): void {
    const ref = this.selected();
    const id = this.currentId();
    if (!ref || !id) return;
    this.mut((l) => {
      l.teams[ref.team].slots[ref.slot] = null;
      if (toBench) l.teams[ref.team].bench.push(id);
    });
    this.selected.set(null);
  }

  protected removeBench(ti: number, id: string): void {
    this.mut((l) => (l.teams[ti].bench = l.teams[ti].bench.filter((x) => x !== id)));
  }

  protected async quickAdd(): Promise<void> {
    const name = this.quickName.trim();
    if (!name) return;
    this.busy.set('Creando jugador…');
    try {
      const used = new Set(this.data.players().map((p) => p.number));
      let n = this.quickNumber ?? 1;
      if (this.quickNumber == null) while (used.has(n) && n < 99) n++;
      const p = await this.data.savePlayer({ id: uid(), name, nickname: null, number: n, position: 'MED', photo: null });
      this.quickName = '';
      this.quickNumber = null;
      this.choose(p.id);
    } catch (e) {
      this.flash(msg(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected randomize(): void {
    const players = this.data.players();
    if (!players.length) {
      this.flash('Primero agrega jugadores');
      return;
    }
    const gks = shuffle(players.filter((p) => p.position === 'POR'));
    const rest = shuffle(players.filter((p) => p.position !== 'POR'));
    this.mut((l) => {
      const n = l.teams.length;
      for (const t of l.teams) {
        t.slots = Array(l.format).fill(null);
        t.bench = [];
      }
      const pool = [...rest];
      l.teams.forEach((t) => (t.slots[0] = gks.shift()?.id ?? null));
      pool.push(...gks); // arqueros sobrantes juegan de campo
      const shuffled = shuffle(pool);
      let i = 0;
      for (let s = 1; s < l.format; s++) {
        for (let t = 0; t < n; t++) {
          if (i < shuffled.length) l.teams[t].slots[s] = shuffled[i++].id;
        }
      }
      // si faltó arquero, usa a alguien que sobre
      for (const t of l.teams) if (!t.slots[0] && i < shuffled.length) t.slots[0] = shuffled[i++].id;
      let t = 0;
      while (i < shuffled.length) {
        l.teams[t % n].bench.push(shuffled[i++].id);
        t++;
      }
    });
    this.selected.set(null);
    this.flash(this.lineup().teams.length === 2 ? 'Equipos sorteados 🎲' : 'Alineación al azar 🎲', true);
  }

  protected clearAll(): void {
    this.mut((l) =>
      l.teams.forEach((t) => {
        t.slots = Array(l.format).fill(null);
        t.bench = [];
      }),
    );
    this.selected.set(null);
    this.flash('Cancha vaciada', true);
  }

  // ---------- guardar / exportar ----------
  protected async save(): Promise<void> {
    this.busy.set('Guardando…');
    try {
      const saved = await this.data.saveLineup(this.lineup());
      this.lineup.set(saved);
      writeLocal('draft', saved);
      this.link.set(location.origin + '/a/' + saved.id);
      this.flash(this.data.online ? 'Guardada · se borra en 7 días' : 'Guardada en este dispositivo');
    } catch (e) {
      this.flash(msg(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected async exportImage(): Promise<void> {
    this.selected.set(null);
    this.busy.set('Generando imagen…');
    try {
      await new Promise((r) => setTimeout(r, 50));
      const blob = await this.pitch().toBlob();
      const title = this.lineup().title || 'Alineación';
      const r = await shareOrDownload(blob, slug(title) + '.png', title);
      if (r === 'downloaded') this.flash('Imagen descargada');
    } catch (e) {
      this.flash('No se pudo generar la imagen: ' + msg(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected async shareLink(): Promise<void> {
    const url = this.link();
    if (!url) return;
    const title = this.lineup().title || 'Alineación';
    try {
      if (navigator.share) {
        await navigator.share({ title, text: `⚽ ${title}`, url });
        return;
      }
    } catch {
      return;
    }
    await navigator.clipboard?.writeText(url);
    this.flash('Link copiado');
  }

  private flash(text: string, undo = false): void {
    const t = { text, undo };
    this.toast.set(t);
    setTimeout(() => this.toast() === t && this.toast.set(null), undo ? 4500 : 2800);
  }
}

function locate(l: Lineup, id: string): Where {
  for (let t = 0; t < l.teams.length; t++) {
    const s = l.teams[t].slots.indexOf(id);
    if (s >= 0) return { team: t, slot: s, bench: false };
    if (l.teams[t].bench.includes(id)) return { team: t, slot: -1, bench: true };
  }
  return null;
}

function removeFrom(l: Lineup, id: string): void {
  for (const t of l.teams) {
    t.slots = t.slots.map((x) => (x === id ? null : x));
    t.bench = t.bench.filter((x) => x !== id);
  }
}
