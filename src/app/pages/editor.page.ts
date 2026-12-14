import { Component, ElementRef, HostListener, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { PushService } from '../core/push.service';
import { FORMATIONS, FORMATS } from '../core/formations';
import { fillRandom, makeTeam, newLineup } from '../core/lineup';
import { Availability, ExportTheme, KIT_PRESETS, Kit, Lineup, Look, PATTERNS, POSITIONS, Player, PlayerSnap, SquadLineup, Tactic, Team } from '../core/models';
import { NewMatchComponent } from '../ui/new-match.component';
import { datePart, joinWhen, timePart } from '../core/when';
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
  imports: [FormsModule, PitchComponent, JerseyComponent, RouterLink, TacticBoardComponent, NewMatchComponent],
  templateUrl: './editor.page.html',
  styleUrl: './editor.page.scss',
})
export class EditorPage implements OnInit {
  protected readonly data = inject(DataService);
  private readonly router = inject(Router);
  /** /partido/:id */
  readonly id = input<string>();
  /** /equipo/:squadId/alineacion/:lineupId */
  readonly squadId = input<string>();
  readonly lineupId = input<string>();
  /** 'lineup' = alineación guardada en el equipo · 'match' = copia del partido con fecha y asistencia */
  protected readonly mode = computed<'lineup' | 'match'>(() => (this.lineupId() ? 'lineup' : 'match'));
  protected readonly squad = computed(() => {
    const id = this.mode() === 'lineup' ? this.squadId() : this.lineup().squad_id;
    return this.data.squads().find((s) => s.id === id) ?? null;
  });
  protected readonly lineupName = signal('');
  /** lo que muestra la cancha: en el equipo, el nombre de la alineación hace de título */
  protected readonly shown = computed<Lineup>(() =>
    this.mode() === 'lineup' ? { ...this.lineup(), title: this.lineupName() || 'Alineación' } : this.lineup(),
  );
  protected readonly matchOpen = signal(false);
  /** el afiche no muestra la táctica (las jugadas se comparten como GIF) */
  protected readonly exportLineup = computed<Lineup>(() => ({ ...this.shown(), tactic: null, showTactic: false }));
  /** partidos próximos que usan una versión anterior de esta alineación */
  protected readonly stale = signal<Lineup[]>([]);
  private readonly keepCopy = signal(false);
  /** en un partido: la alineación del equipo cambió después de copiarla */
  protected readonly newer = computed(() => {
    const l = this.lineup();
    if (this.mode() !== 'match' || !l.id || this.keepCopy() || !this.data.isUpcoming(l)) return null;
    return this.data.newerSource(l);
  });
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

  protected readonly lineup = signal<Lineup>(newLineup());
  protected readonly saveState = signal<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle');
  protected readonly saveLabel = computed(() => ({ idle: '', pending: '…', saving: 'Guardando…', saved: '✓ Guardado', error: '⚠ Sin guardar' })[this.saveState()]);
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
  private readonly info = viewChild<ElementRef<HTMLElement>>('info');
  private readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');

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

  /** jugadores del plantel del equipo (si no tiene plantel, todos) */
  protected readonly pool = computed<Player[]>(() => {
    const sq = this.squad();
    if (sq && sq.role && sq.role !== 'owner') return this.data.rosterOf(sq);
    const ids = sq?.player_ids ?? [];
    const all = this.data.players();
    if (!ids.length) return all;
    const set = new Set(ids);
    return all.filter((p) => set.has(p.id));
  });
  private readonly hasMatch = signal(false);

  protected readonly steps = computed<PlanStep[]>(() => {
    const l = this.lineup();
    const full = l.teams.every((t) => t.slots.every(Boolean));
    const missing = l.teams.reduce((n, t) => n + t.slots.filter((x) => !x).length, 0);
    const players = this.pool().length;
    if (this.mode() === 'lineup') {
      return [
        { id: 'players', label: 'Plantel', done: players >= Math.min(5, l.format) },
        { id: 'pitch', label: 'Cancha', done: full, missing },
        { id: 'tactic', label: 'Táctica', done: !!l.tactic },
        { id: 'match', label: 'Partido', done: this.hasMatch() },
      ];
    }
    return [
      { id: 'pitch', label: 'Cancha', done: full, missing },
      { id: 'info', label: 'Fecha', done: !!(l.date && l.place) },
      { id: 'confirm', label: 'Confirmar', done: !!l.shared },
    ];
  });
  protected readonly doneCount = computed(() => this.steps().filter((s) => s.done || this.skipped().has(this.k(s.id))).length);

  /** El primer paso pendiente (o el aviso de notificaciones / afiche cuando ya está todo) */
  protected readonly nextStep = computed<NextCard | null>(() => {
    if (!this.data.loaded() || !this.ready()) return null;
    const sk = this.skipped();
    const st = this.steps().find((s) => !s.done && !sk.has(this.k(s.id)));
    const players = this.pool().length;
    const f = this.lineup().format;
    if (st) {
      switch (st.id) {
        case 'players':
          return this.data.players().length
            ? { id: st.id, icon: '👥', title: players ? `El plantel tiene ${players}: faltan ${Math.max(1, Math.min(5, f) - players)}` : 'Elige el plantel del equipo', text: 'Suma jugadores de tu lista a este equipo.', cta: 'Editar plantel' }
            : { id: st.id, icon: '👋', title: 'Primero, tu plantel', text: 'Agrega a tus amigos con número y foto. Se guardan para siempre.', cta: 'Agregar jugadores', noSkip: true };
        case 'pitch': {
          const used = this.lineup().teams.reduce((n, t) => n + t.slots.filter(Boolean).length + t.bench.length, 0);
          const free = players - used;
          if (st.missing! > free) {
            const fit = [11, 9, 8, 7, 6, 5].find((x) => players >= x * this.lineup().teams.length);
            if (fit && fit < f) {
              return { id: 'pitch-small', icon: '🧩', title: `Son ${players}: no alcanzan para un F${f}`, text: `Pasa a F${fit} o suma ${f * this.lineup().teams.length - players} jugadores al plantel.`, cta: `Cambiar a F${fit}`, alt: 'Editar plantel' };
            }
            return { id: 'pitch-small', icon: '🧩', title: `Te faltan ${st.missing! - free} jugadores`, text: 'Súmalos al plantel del equipo y vuelve.', cta: 'Editar plantel', ctaAlt: true };
          }
        }
          return { id: st.id, icon: '🎲', title: st.missing === 1 ? 'Falta 1 en la cancha' : `Faltan ${st.missing} en la cancha`, text: 'Toca cada + para elegir, o sortea y después acomodas arrastrando.', cta: 'Sortear equipo' };
        case 'info':
          return { id: st.id, icon: '📅', title: '¿Cuándo y dónde juegan?', text: 'Con fecha y cancha, la imagen sale como afiche de partido y el link avisa a todos.', cta: 'Poner fecha y cancha' };
        case 'confirm':
          return { id: st.id, icon: '🙋', title: '¿Quién viene?', text: 'Manda un link al grupo: cada uno toca su nombre y confirma. Tú lo ves acá al instante.', cta: 'Pedir confirmación' };
        case 'tactic':
          return { id: st.id, icon: '🧠', title: '¿Cómo van a jugar?', text: 'Elige una táctica lista o dibuja una jugada paso a paso y compártela como GIF.', cta: 'Elegir táctica', alt: 'Dibujar jugada' };
        case 'match':
          return { id: st.id, icon: '📅', title: '¿Cuándo juegan con esta alineación?', text: 'Crea el partido: tendrá su propia lista de quién viene y su link.', cta: 'Crear partido' };
      }
    }
    if (this.mode() === 'lineup') return null;
    if (this.lineup().shared && this.push.state() === 'off' && !sk.has(this.k('push'))) {
      return { id: 'push', icon: '🔔', title: 'Entérate cuando confirmen', text: 'Te llega un aviso al celular cada vez que alguien responde el link.', cta: 'Activar avisos' };
    }
    if (!sk.has(this.k('poster'))) {
      return { id: 'poster', icon: '🔥', title: '¡Partido listo!', text: 'Comparte el afiche en el grupo con los colores de tu equipo.', cta: 'Crear afiche', done: true };
    }
    return null;
  });

  protected async runStep(id: string, alt = false): Promise<void> {
    switch (id) {
      case 'players':
        this.goRoster();
        break;
      case 'match':
        this.matchOpen.set(true);
        break;
      case 'pitch':
        if (!this.pool().length) this.goRoster();
        else this.randomize();
        break;
      case 'pitch-small': {
        const players = this.data.players().length;
        const fit = [11, 9, 8, 7, 6, 5].find((x) => players >= x * this.lineup().teams.length);
        if (alt || !fit || fit >= this.lineup().format || this.nextStep()?.ctaAlt) this.goRoster();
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

  /** las sugerencias descartadas son por alineación / partido */
  private k(id: string): string {
    return `${this.lineupId() ?? this.id() ?? ''}:${id}`;
  }

  protected skip(id: string): void {
    const next = new Set(this.skipped()).add(this.k(id));
    this.skipped.set(next);
    sessionStorage.setItem('alineate:skip', JSON.stringify([...next]));
  }


  /** Plantel: en el equipo se edita desde su página; sin jugadores, en Jugadores */
  private goRoster(): void {
    if (this.squad()?.role && this.squad()!.role !== 'owner') {
      this.flash('El plantel lo arma el dueño del equipo');
      return;
    }
    if (!this.data.players().length) this.router.navigateByUrl('/jugadores');
    else this.router.navigate(['/equipo', this.squad()?.id ?? ''], { queryParams: { plantel: 1 } });
  }

  private readonly avail = viewChild<ElementRef<HTMLElement>>('avail');
  private readonly dateInput = viewChild<ElementRef<HTMLInputElement>>('dateInput');
  protected focusDate(): void {
    this.info()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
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

  protected readonly ready = signal(false);

  async ngOnInit(): Promise<void> {
    this.data.listTactics().then((t) => this.myTactics.set(t)).catch(() => null);
    const squads = await this.data.ensureSquads();
    if (this.mode() === 'lineup') {
      const sq = squads.find((s) => s.id === this.squadId());
      const sl = sq?.lineups.find((l) => l.id === this.lineupId());
      if (!sq || !sl || !this.data.canEdit(sq)) {
        this.router.navigateByUrl('/', { replaceUrl: true });
        return;
      }
      this.data.selectSquad(sq.id);
      this.lineup.set(structuredClone(sl.data));
      this.lineupName.set(sl.name);
      this.ready.set(true);
      this.refreshMatches();
    } else {
      const id = this.id();
      if (!id) {
        this.router.navigateByUrl('/partidos', { replaceUrl: true });
        return;
      }
      this.busy.set('Cargando…');
      try {
        const l = await this.data.getLineup(id);
        const sq = squads.find((s) => s.id === l?.squad_id);
        if (l && sq && !this.data.canEdit(sq)) {
          // los jugadores ven el partido y confirman en la vista del link
          this.router.navigate(['/a', id], { replaceUrl: true });
          return;
        }
        if (l) this.lineup.set(l);
        else this.flash('No encontramos ese partido');
      } catch (e) {
        this.flash(msg(e));
      } finally {
        this.busy.set(null);
      }
      this.ready.set(true);
      await this.loadAvailability();
    }
    const t = this.tactic();
    if (t) await this.applyTacticById(t);
    if (this.paso() === 'confirmar') setTimeout(() => this.scrollAvail(), 300);
  }

  /** ¿Hay partidos con esta alineación? ¿Alguno quedó con una versión anterior? */
  private async refreshMatches(): Promise<void> {
    const sq = this.squadId();
    const lid = this.lineupId();
    if (!sq || !lid) return;
    try {
      const all = await this.data.listLineups();
      this.hasMatch.set(all.some((m) => m.squad_id === sq && m.source?.lineupId === lid && this.data.isUpcoming(m)));
      this.stale.set(all.filter((m) => m.squad_id === sq && m.source?.lineupId === lid && this.data.isUpcoming(m) && !!this.data.newerSource(m)));
    } catch {
      /* sin conexión */
    }
  }

  protected scrollAvail(): void {
    this.avail()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected setName(v: string): void {
    this.lineupName.set(v);
    this.scheduleSave();
  }

  protected goMatch(m: Lineup): void {
    this.matchOpen.set(false);
    this.router.navigate(['/partido', m.id]);
  }

  /** Partido: reemplaza su copia por la versión actual de la alineación del equipo */
  protected async updateFromSource(): Promise<void> {
    const nw = this.newer();
    if (!nw) return;
    this.history.update((h) => [...h.slice(-29), this.lineup()]);
    this.lineup.set(this.data.applySource(this.lineup(), nw.lineup));
    await this.save(true);
    this.flash(`Actualizado con «${nw.lineup.name}»`, true);
  }

  protected skipNewer(): void {
    this.keepCopy.set(true);
  }

  /** Alineación del equipo: pasa la versión nueva a los partidos próximos que la usan */
  protected async updateStale(): Promise<void> {
    const sq = this.squad();
    const sl = sq?.lineups.find((l) => l.id === this.lineupId());
    if (!sl) return;
    this.busy.set('Actualizando partidos…');
    try {
      for (const m of this.stale()) await this.data.saveLineup(this.data.applySource(m, sl));
      this.flash(this.stale().length === 1 ? 'Partido actualizado ✅' : `${this.stale().length} partidos actualizados ✅`);
      this.stale.set([]);
    } catch (e) {
      this.flash(msg(e));
    } finally {
      this.busy.set(null);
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
    this.scheduleSave();
  }

  // ---------- guardado automático ----------
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private scheduleSave(): void {
    if (!this.ready()) return;
    this.saveState.set('pending');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(true), 900);
  }

  protected readonly datePart = datePart;
  protected readonly timePart = timePart;

  protected setDate(d: string): void {
    this.setField('date', joinWhen(d, timePart(this.lineup().date)));
  }

  protected setTime(t: string): void {
    this.setField('date', joinWhen(datePart(this.lineup().date), t));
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
    this.scheduleSave();
    this.selected.set(null);
    this.toast.set(null);
  }

  protected focusInfo(): void {
    const el = this.info()?.nativeElement;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => this.titleInput()?.nativeElement.focus({ preventScroll: true }), 350);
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
    // sin búsqueda: el plantel del equipo; buscando: cualquiera de tu lista
    const list = q ? this.data.players() : this.pool();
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
    const players = this.pool().filter((p) => av[p.id] !== 'no');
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
    this.router.navigate([], { queryParams: { tactic: null }, queryParamsHandling: 'merge', replaceUrl: true });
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
  private saving: Promise<boolean> | null = null;
  protected async save(silent = false): Promise<boolean> {
    clearTimeout(this.saveTimer);
    if (this.saving) await this.saving; // no pisar un guardado en curso
    this.saving = this.doSave(silent);
    try {
      return await this.saving;
    } finally {
      this.saving = null;
    }
  }

  private async doSave(silent: boolean): Promise<boolean> {
    this.saveState.set('saving');
    try {
      if (this.mode() === 'lineup') {
        const sq = this.squad();
        const prev = sq?.lineups.find((l) => l.id === this.lineupId());
        if (!sq) throw new Error('No encontramos el equipo');
        await this.data.saveSquadLineup(sq.id, { id: this.lineupId()!, name: this.lineupName(), updated_at: prev?.updated_at ?? '', data: this.lineup() });
        this.refreshMatches();
      } else {
        const saved = await this.data.saveLineup(this.lineup());
        // conserva lo que se editó mientras se guardaba; solo toma lo que asigna el servidor
        this.lineup.update((l) => ({ ...l, id: saved.id, shared: saved.shared, created_at: saved.created_at, updated_at: saved.updated_at }));
        if (!this.id() && saved.id) this.router.navigate(['/partido', saved.id], { replaceUrl: true });
      }
      this.saveState.set('saved');
      if (!silent) this.flash('Guardado ✅');
      return true;
    } catch (e) {
      this.saveState.set('error');
      this.flash(msg(e));
      return false;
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
