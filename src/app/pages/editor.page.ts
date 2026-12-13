import { Component, ElementRef, HostListener, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { PushService } from '../core/push.service';
import { FORMATIONS, FORMATS } from '../core/formations';
import { fillRandom, makeTeam, newLineup } from '../core/lineup';
import { Availability, ExportTheme, KIT_PRESETS, Kit, Lineup, Look, PATTERNS, POSITIONS, Player, PlayerSnap, Tactic, Team } from '../core/models';
import { lineupText } from '../core/share';
import { suggestedTactics } from '../core/tactics';
import { errMsg as msg, resizeKit, shareOrDownload, slug, uid } from '../core/utils';
import { JerseyComponent } from '../ui/jersey.component';
import { PitchComponent, SlotRef } from '../ui/pitch.component';
import { TacticBoardComponent } from '../ui/tactic-board.component';

interface PlanStep { id: string; label: string; done: boolean; missing?: number }
interface NextCard { id: string; icon: string; title: string; text: string; cta: string; alt?: string; noSkip?: boolean; done?: boolean; ctaAlt?: boolean }

type Where = { team: number; slot: number; bench: boolean } | null;

@Component({
  selector: 'app-editor',
  standalone: true,
  imports: [FormsModule, PitchComponent, JerseyComponent, RouterLink, TacticBoardComponent],
  templateUrl: './editor.page.html',
  styleUrl: './editor.page.scss',
})
export class EditorPage implements OnInit {
  protected readonly data = inject(DataService);
  private readonly router = inject(Router);
  readonly id = input<string>();
  /** ?tactic=<id> desde la pantalla de tácticas */
  readonly tactic = input<string>();
  readonly paso = input<string>();

  protected readonly FORMATS = FORMATS;
  protected readonly FORMATIONS = FORMATIONS;
  protected readonly PATTERNS = PATTERNS;
  protected readonly PRESETS = KIT_PRESETS;
  protected readonly AV: { id: Availability; icon: string; label: string }[] = [
    { id: 'si', icon: '✓', label: 'Voy' },
    { id: 'duda', icon: '?', label: 'Duda' },
    { id: 'no', icon: '✕', label: 'No' },
  ];

  protected readonly lineup = signal<Lineup>(this.data.readDraft() ?? newLineup());
  protected readonly availability = signal<Record<string, Availability>>({});
  protected readonly selected = signal<SlotRef | null>(null);
  protected readonly kitOpen = signal<number | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly toast = signal<{ text: string; undo: boolean } | null>(null);
  protected readonly shareOpen = signal(false);
  protected readonly imageOpen = signal(false);
  protected readonly tacticOpen = signal(false);
  protected readonly myTactics = signal<Tactic[]>([]);
  private readonly history = signal<Lineup[]>([]);
  protected readonly canUndo = computed(() => this.history().length > 0);
  protected query = '';
  protected quickName = '';
  protected quickNumber: number | null = null;

  private readonly pitch = viewChild.required(PitchComponent);
  private readonly exportPitch = viewChild<PitchComponent>('exportPitch');
  private readonly expBox = viewChild<ElementRef<HTMLElement>>('expBox');
  /** la cancha del editor siempre se ve normal; la plantilla solo afecta la imagen */
  protected readonly EDIT_LOOK: Look = { format: 'post', theme: 'dark', logo: null };
  /** la imagen se arma a 400 px de ancho y la vista previa es esa misma imagen reducida */
  protected readonly EXPORT_W = 400;
  protected readonly previewK = signal(0.6);
  protected readonly previewH = signal(400);
  private readonly info = viewChild.required<ElementRef<HTMLElement>>('info');
  private readonly titleInput = viewChild.required<ElementRef<HTMLInputElement>>('titleInput');

  protected readonly placedCount = computed(() => this.lineup().teams.reduce((n, t) => n + t.slots.filter(Boolean).length, 0));
  protected readonly link = computed(() => (this.lineup().id && this.lineup().shared ? location.origin + '/a/' + this.lineup().id : null));
  protected readonly suggested = computed(() => suggestedTactics(this.lineup().format));

  /** Todos los convocados (titulares y suplentes) para marcar quién viene */
  protected readonly roster = computed(() =>
    this.lineup().teams.map((t, ti) => ({ ti, name: t.name, starters: t.slots.filter((x): x is string => !!x), bench: t.bench })),
  );
  protected readonly avCount = computed(() => {
    const av = this.availability();
    const ids = this.roster().flatMap((r) => [...r.starters, ...r.bench]);
    return {
      si: ids.filter((i) => av[i] === 'si').length,
      duda: ids.filter((i) => av[i] === 'duda').length,
      no: ids.filter((i) => av[i] === 'no').length,
      total: ids.length,
    };
  });

  protected readonly tipSeen = signal(this.data.readFlag('tip-drag'));
  protected readonly showTip = computed(() => !this.tipSeen() && this.placedCount() >= 2);

  // ---------- plan del partido: progreso + siguiente paso sugerido ----------
  protected readonly push = inject(PushService);
  private readonly skipped = signal<Set<string>>(new Set(JSON.parse(sessionStorage.getItem('alineate:skip') ?? '[]')));
  protected readonly avOpen = signal(false);

  protected readonly steps = computed<PlanStep[]>(() => {
    const l = this.lineup();
    const full = l.teams.every((t) => t.slots.every(Boolean));
    const missing = l.teams.reduce((n, t) => n + t.slots.filter((x) => !x).length, 0);
    const players = this.data.players().length;
    const list: PlanStep[] = [
      { id: 'players', label: 'Plantel', done: players >= Math.min(5, l.format) },
      { id: 'pitch', label: 'Cancha', done: full, missing },
      { id: 'info', label: 'Fecha', done: !!(l.date && l.place) },
      { id: 'confirm', label: 'Confirmar', done: !!l.shared },
      { id: 'tactic', label: 'Táctica', done: !!l.tactic },
    ];
    return list;
  });
  protected readonly doneCount = computed(() => this.steps().filter((s) => s.done || this.skipped().has(s.id)).length);

  /** El primer paso pendiente (o el aviso de notificaciones / afiche cuando ya está todo) */
  protected readonly nextStep = computed<NextCard | null>(() => {
    if (!this.data.loaded()) return null;
    const sk = this.skipped();
    const st = this.steps().find((s) => !s.done && !sk.has(s.id));
    const players = this.data.players().length;
    const f = this.lineup().format;
    if (st) {
      switch (st.id) {
        case 'players':
          return players
            ? { id: st.id, icon: '👥', title: `Te faltan ${Math.max(1, Math.min(5, f) - players)} para armar el equipo`, text: 'Suma al resto de tus amigos: quedan guardados para todos los partidos.', cta: 'Agregar jugadores' }
            : { id: st.id, icon: '👋', title: 'Primero, tu plantel', text: 'Agrega a tus amigos con número y foto. Se guardan para siempre.', cta: 'Agregar jugadores', noSkip: true };
        case 'pitch': {
          const used = this.lineup().teams.reduce((n, t) => n + t.slots.filter(Boolean).length + t.bench.length, 0);
          const free = players - used;
          if (st.missing! > free) {
            const fit = [11, 9, 8, 7, 6, 5].find((x) => players >= x * this.lineup().teams.length);
            if (fit && fit < f) {
              return { id: 'pitch-small', icon: '🧩', title: `Son ${players}: no alcanzan para un F${f}`, text: `Pasa a F${fit} o suma ${f * this.lineup().teams.length - players} jugadores más.`, cta: `Cambiar a F${fit}`, alt: 'Agregar jugadores' };
            }
            return { id: 'pitch-small', icon: '🧩', title: `Te faltan ${st.missing! - free} jugadores`, text: 'Agrégalos en Jugadores y vuelve: quedan guardados para siempre.', cta: 'Agregar jugadores', ctaAlt: true };
          }
        }
          return { id: st.id, icon: '🎲', title: st.missing === 1 ? 'Falta 1 en la cancha' : `Faltan ${st.missing} en la cancha`, text: 'Toca cada + para elegir, o sortea y después acomodas arrastrando.', cta: 'Sortear equipo' };
        case 'info':
          return { id: st.id, icon: '📅', title: '¿Cuándo y dónde juegan?', text: 'Con fecha y cancha, la imagen sale como afiche de partido y el link avisa a todos.', cta: 'Poner fecha y cancha' };
        case 'confirm':
          return { id: st.id, icon: '🙋', title: '¿Quién viene?', text: 'Manda un link al grupo: cada uno toca su nombre y confirma. Tú lo ves acá al instante.', cta: 'Pedir confirmación' };
        case 'tactic':
          return { id: st.id, icon: '🧠', title: '¿Cómo van a jugar?', text: 'Elige una táctica lista o dibuja una jugada paso a paso y compártela como GIF.', cta: 'Elegir táctica', alt: 'Dibujar jugada' };
      }
    }
    if (this.lineup().shared && this.push.state() === 'off' && !sk.has('push')) {
      return { id: 'push', icon: '🔔', title: 'Entérate cuando confirmen', text: 'Te llega un aviso al celular cada vez que alguien responde el link.', cta: 'Activar avisos' };
    }
    if (!sk.has('poster')) {
      return { id: 'poster', icon: '🔥', title: '¡Partido listo!', text: 'Comparte el afiche en el grupo con los colores de tu equipo.', cta: 'Crear afiche', done: true };
    }
    return null;
  });

  protected async runStep(id: string, alt = false): Promise<void> {
    switch (id) {
      case 'players':
        this.router.navigateByUrl('/jugadores');
        break;
      case 'pitch':
        if (!this.data.players().length) this.router.navigateByUrl('/jugadores');
        else this.randomize();
        break;
      case 'pitch-small': {
        const players = this.data.players().length;
        const fit = [11, 9, 8, 7, 6, 5].find((x) => players >= x * this.lineup().teams.length);
        if (alt || !fit || fit >= this.lineup().format || this.nextStep()?.ctaAlt) this.router.navigateByUrl('/jugadores');
        else {
          this.setFormat(fit);
          if (!this.lineup().teams.every((t) => t.slots.every(Boolean))) this.randomize();
        }
        break;
      }
      case 'info':
        this.focusDate();
        break;
      case 'confirm':
        await this.shareLink();
        break;
      case 'tactic':
        if (alt) this.router.navigate(['/tacticas', 'nueva'], { queryParams: { format: this.lineup().format } });
        else this.tacticOpen.set(true);
        break;
      case 'push':
        await this.push.enable().catch(() => null);
        if (this.push.state() === 'on') this.flash('Listo, te avisamos cuando confirmen 🔔');
        else if (this.push.state() === 'ios-install') this.flash('En iPhone: Compartir → "Agregar a inicio" y abre la app desde ahí');
        else this.skip('push');
        break;
      case 'poster':
        if (!this.lineup().look?.theme || ['dark', 'light'].includes(this.lineup().look!.theme)) this.setLook({ theme: 'matchday' });
        this.openImage();
        break;
    }
  }

  protected skip(id: string): void {
    const next = new Set(this.skipped()).add(id);
    this.skipped.set(next);
    sessionStorage.setItem('alineate:skip', JSON.stringify([...next]));
  }

  private clearSkips(): void {
    this.skipped.set(new Set());
    sessionStorage.removeItem('alineate:skip');
  }

  private readonly avail = viewChild<ElementRef<HTMLElement>>('avail');
  private readonly dateInput = viewChild<ElementRef<HTMLInputElement>>('dateInput');
  protected focusDate(): void {
    this.info().nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const l = this.lineup();
    setTimeout(() => {
      const el = l.date ? null : this.dateInput()?.nativeElement;
      if (el) {
        el.focus();
        try {
          el.showPicker?.();
        } catch {
          /* algunos navegadores no permiten abrirlo sin gesto */
        }
      }
    }, 350);
  }

  protected dismissTip(): void {
    this.tipSeen.set(true);
    this.data.writeFlag('tip-drag');
  }

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id && !this.data.readFlag('onboarded')) {
      this.router.navigateByUrl('/empezar', { replaceUrl: true });
      return;
    }
    this.data.listTactics().then((t) => this.myTactics.set(t)).catch(() => null);
    if (id) {
      this.busy.set('Cargando…');
      try {
        const l = await this.data.getLineup(id);
        if (l) {
          this.lineup.set(l);
          this.data.writeDraft(l);
        } else this.flash('No encontramos esa alineación');
      } catch (e) {
        this.flash(msg(e));
      } finally {
        this.busy.set(null);
      }
    }
    await this.loadAvailability();
    const t = this.tactic();
    if (t) await this.applyTacticById(t);
    if (this.paso() === 'confirmar') {
      if (!this.placedCount() && this.data.players().length) this.randomize();
      setTimeout(() => this.avail()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    }
  }

  private async loadAvailability(): Promise<void> {
    const id = this.lineup().id;
    if (!id) {
      this.availability.set({});
      return;
    }
    try {
      this.availability.set(await this.data.getAvailability(id));
    } catch {
      /* sin conexión: se mantiene lo que había */
    }
  }

  // ---------- estado ----------
  protected mut(fn: (l: Lineup) => void, track = true): void {
    if (track) this.history.update((h) => [...h.slice(-29), this.lineup()]);
    const next = structuredClone(this.lineup());
    fn(next);
    this.lineup.set(next);
    this.data.writeDraft(next);
  }

  protected setField<K extends 'title' | 'date' | 'place' | 'display' | 'showTactic'>(k: K, v: Lineup[K]): void {
    this.mut((l) => (l[k] = v), k === 'display' || k === 'showTactic');
  }

  protected undo(): void {
    const h = this.history();
    if (!h.length) return;
    this.lineup.set(h[h.length - 1]);
    this.data.writeDraft(h[h.length - 1]);
    this.history.set(h.slice(0, -1));
    this.selected.set(null);
    this.toast.set(null);
  }

  protected focusInfo(): void {
    this.info().nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => this.titleInput().nativeElement.focus({ preventScroll: true }), 350);
  }

  protected swapSlots(a: SlotRef, b: SlotRef): void {
    if (this.showTip()) this.dismissTip();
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

  protected resolve(id: string): PlayerSnap | null {
    return this.data.playerMap().get(id) ?? this.lineup().snap[id] ?? null;
  }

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
        if (l.tactic) l.tactic.team = 0;
      }
    });
    this.kitOpen.set(null);
    this.selected.set(null);
  }

  protected setKit(ti: number, patch: Partial<Kit>, track = true): void {
    this.mut((l) => Object.assign(l.teams[ti].kit, patch), track);
  }

  // ---------- foto de camiseta ----------
  protected async pickKitPhoto(ti: number, ev: Event): Promise<void> {
    const el = ev.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    this.busy.set('Subiendo camiseta…');
    try {
      const blob = await resizeKit(file);
      const url = await this.data.uploadKit(blob);
      this.setKit(ti, { image: url, imageMode: this.lineup().teams[ti].kit.imageMode ?? 'shape' });
      this.flash('Camiseta actualizada 👕');
    } catch (e) {
      this.flash('No se pudo subir: ' + msg(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected reset(): void {
    this.history.update((h) => [...h.slice(-29), this.lineup()]);
    this.lineup.set(newLineup());
    this.availability.set({});
    this.clearSkips();
    this.data.writeDraft(this.lineup());
    this.flash('Alineación nueva', true);
    scrollTo({ top: 0, behavior: 'smooth' });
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
    return list.filter((p) => p.name.toLowerCase().includes(q) || (p.nickname ?? '').toLowerCase().includes(q) || String(p.number) === q);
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

  /** Sube un suplente a una posición vacía del equipo */
  protected promote(ti: number, id: string): void {
    const slots = this.lineup().teams[ti].slots;
    const free = slots.findIndex((x, i) => !x && i > 0);
    const slot = free >= 0 ? free : slots[0] ? -1 : 0;
    if (slot < 0) {
      this.flash('No hay posiciones libres: arrastra o cambia a alguien');
      return;
    }
    this.mut((l) => {
      l.teams[ti].bench = l.teams[ti].bench.filter((x) => x !== id);
      l.teams[ti].slots[slot] = id;
    });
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
    const av = this.availability();
    // no sortea a quienes dijeron que no vienen
    const players = this.data.players().filter((p) => av[p.id] !== 'no');
    if (!players.length) {
      this.flash('Primero agrega jugadores');
      return;
    }
    this.mut((l) => fillRandom(l, players));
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

  // ---------- disponibilidad ----------
  protected async setAv(playerId: string, status: Availability): Promise<void> {
    if (!this.lineup().id && !(await this.save(true))) return;
    const id = this.lineup().id!;
    const prev = this.availability()[playerId] ?? null;
    const next = prev === status ? null : status;
    this.availability.update((a) => {
      const c = { ...a };
      if (next) c[playerId] = next;
      else delete c[playerId];
      return c;
    });
    try {
      // el jugador debe estar en la copia guardada para que el servidor lo acepte
      if (!this.lineup().snap[playerId]) await this.save(true);
      await this.data.setAvailability(id, playerId, next);
    } catch (e) {
      this.availability.update((a) => {
        const c = { ...a };
        if (prev) c[playerId] = prev;
        else delete c[playerId];
        return c;
      });
      this.flash(msg(e));
    }
  }

  // ---------- tácticas ----------
  protected applyTactic(t: Tactic, team = 0): void {
    this.mut((l) => {
      const tm = Math.min(team, l.teams.length - 1);
      l.tactic = { name: t.name, notes: t.notes, shapes: t.shapes, positions: t.positions ?? null, extras: t.extras ?? [], team: tm };
      l.showTactic = true;
      if (t.format === l.format && FORMATIONS[l.format].includes(t.formation)) l.teams[tm].formation = t.formation;
    });
    this.tacticOpen.set(false);
    this.flash(`Táctica "${t.name}" aplicada`, true);
  }

  private async applyTacticById(id: string): Promise<void> {
    const t =
      this.suggested().find((x) => x.id === id) ??
      this.myTactics().find((x) => x.id === id) ??
      (await this.data.listTactics().catch(() => [])).find((x) => x.id === id);
    if (t) this.applyTactic(t);
    this.router.navigate(['/'], { replaceUrl: true });
  }

  protected removeTactic(): void {
    this.mut((l) => {
      l.tactic = null;
      l.showTactic = false;
    });
  }

  protected setTacticTeam(team: number): void {
    this.mut((l) => {
      if (l.tactic) l.tactic.team = team;
    });
  }

  // ---------- guardar / compartir ----------
  protected async save(silent = false): Promise<boolean> {
    this.busy.set('Guardando…');
    try {
      const saved = await this.data.saveLineup(this.lineup());
      this.lineup.set(saved);
      this.data.writeDraft(saved);
      if (!silent) this.flash('Guardada en Mis partidos ✅');
      return true;
    } catch (e) {
      this.flash(msg(e));
      return false;
    } finally {
      this.busy.set(null);
    }
  }

  protected readonly STYLES: { id: ExportTheme; label: string; icon: string }[] = [
    { id: 'matchday', label: 'Matchday', icon: 'VS' },
    { id: 'neon', label: 'Neón', icon: '✦' },
    { id: 'retro', label: 'Retro', icon: '★' },
    { id: 'dark', label: 'Clásico', icon: '⚽' },
    { id: 'light', label: 'Claro', icon: '☀' },
  ];
  protected readonly isPoster = computed(() => ['matchday', 'neon', 'retro'].includes(this.look().theme));

  protected readonly look = computed<Look>(() => ({ format: 'post', theme: 'dark', logo: null, ...this.lineup().look }));

  protected setLook(patch: Partial<Look>): void {
    this.mut((l) => (l.look = { format: 'post', theme: 'dark', logo: null, ...l.look, ...patch }));
  }

  protected openImage(): void {
    this.shareOpen.set(false);
    this.selected.set(null);
    this.imageOpen.set(true);
    setTimeout(() => this.fitPreview(), 30);
  }

  @HostListener('window:resize')
  protected fitPreview(): void {
    const box = this.expBox()?.nativeElement;
    if (!box) return;
    const ar = 1.8; // alto/ancho aproximado de la imagen
    const maxH = window.innerHeight * 0.5;
    const k = Math.min(1, box.clientWidth / this.EXPORT_W, maxH / (this.EXPORT_W * ar));
    this.previewK.set(k);
    this.previewH.set(Math.round(this.EXPORT_W * ar * k) + 6);
  }

  protected async pickLogo(ev: Event): Promise<void> {
    const el = ev.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    this.busy.set('Subiendo logo…');
    try {
      const url = await this.data.uploadLogo(await resizeKit(file, 256));
      this.setLook({ logo: url });
    } catch (e) {
      this.flash('No se pudo subir el logo: ' + msg(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected async exportImage(): Promise<void> {
    this.shareOpen.set(false);
    this.selected.set(null);
    this.busy.set('Generando imagen…');
    try {
      await new Promise((r) => setTimeout(r, 60));
      const blob = await (this.exportPitch() ?? this.pitch()).toBlob();
      this.imageOpen.set(false);
      const title = this.lineup().title || 'Alineación';
      const r = await shareOrDownload(blob, slug(title) + '.png', title);
      if (r === 'downloaded') this.flash('Imagen descargada');
    } catch (e) {
      this.flash('No se pudo generar la imagen: ' + msg(e));
    } finally {
      this.busy.set(null);
    }
  }

  /** Activa el link (guardando si hace falta) y lo comparte para que confirmen */
  protected async shareLink(): Promise<void> {
    this.shareOpen.set(false);
    if (!(await this.save(true))) return;
    const id = this.lineup().id!;
    if (!this.lineup().shared) {
      try {
        await this.data.setShared(id, true);
        this.lineup.update((l) => ({ ...l, shared: true }));
        this.data.writeDraft(this.lineup());
      } catch (e) {
        this.flash(msg(e));
        return;
      }
    }
    const title = this.lineup().title || 'Alineación';
    await this.shareText(`⚽ ${title}\n¿Juegas? Confirma aquí 👇`, location.origin + '/a/' + id, 'Link copiado');
  }

  protected async shareAsText(): Promise<void> {
    this.shareOpen.set(false);
    const text = lineupText(this.lineup(), (id) => this.resolve(id), this.availability(), this.link());
    await this.shareText(text, undefined, 'Texto copiado: pégalo en el chat');
  }

  protected async unshare(): Promise<void> {
    const id = this.lineup().id;
    if (!id) return;
    try {
      await this.data.setShared(id, false);
      this.lineup.update((l) => ({ ...l, shared: false }));
      this.data.writeDraft(this.lineup());
      this.flash('Link desactivado: ya nadie más puede abrirlo');
    } catch (e) {
      this.flash(msg(e));
    }
  }

  private async shareText(text: string, url: string | undefined, copied: string): Promise<void> {
    try {
      if (navigator.share) {
        await navigator.share({ text, url });
        return;
      }
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url ? `${text}\n${url}` : text);
      this.flash(copied);
    } catch {
      this.flash(url ? 'Copia este link: ' + url : 'No se pudo copiar el texto');
    }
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
