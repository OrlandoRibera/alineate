import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { Availability, KIT_PRESETS, Lineup, MyProfile, Player, PlayerSnap, Squad, SquadLineup, SquadMember, SquadPreview, SquadRole, Tactic } from './models';
import { makeTeam } from './lineup';
import { supabase } from './supabase';
import { hasTime, parseWhen } from './when';
import { blobToDataUrl, readLocal, uid, writeLocal } from './utils';

interface LineupRow {
  id: string;
  title: string;
  data: Lineup;
  shared: boolean;
  owner_name: string | null;
  squad_id?: string | null;
  created_at: string;
  updated_at: string;
}

const LINEUP_COLS = 'id,title,data,shared,owner_name,squad_id,created_at,updated_at';
const SQUAD_COLS = 'id,name,kit,logo,player_ids,lineups,owner_id,invite_code,created_at,updated_at';

export interface SharedLineup {
  lineup: Lineup;
  availability: Record<string, Availability>;
  isOwner: boolean;
  ownerName: string | null;
  /** jugadores que ya se vincularon a una cuenta */
  claimed: Record<string, boolean>;
  /** el jugador vinculado a la cuenta actual, si hay */
  me: string | null;
}

/**
 * Acceso a datos. Con Supabase todo queda en el perfil del usuario (RLS por owner_id).
 * Sin Supabase (modo demo) se guarda en este dispositivo.
 */
@Injectable({ providedIn: 'root' })
export class DataService {
  private readonly auth = inject(AuthService);
  private readonly sb = supabase;

  readonly online = !!this.sb;
  readonly players = signal<Player[]>([]);
  readonly loaded = signal(false);
  /** jugadores de equipos ajenos donde soy miembro (para ver nombres y fotos) */
  readonly squadPlayers = signal<Record<string, Player[]>>({});
  readonly playerMap = computed(() => {
    const m = new Map<string, Player>();
    for (const list of Object.values(this.squadPlayers())) for (const p of list) m.set(p.id, p);
    for (const p of this.players()) m.set(p.id, p);
    return m;
  });

  // ---------- equipos ----------
  readonly squads = signal<Squad[]>([]);
  readonly squadsLoaded = signal(false);
  private squadsReady: Promise<void> = Promise.resolve();
  /** equipo que el usuario está usando (se recuerda en este dispositivo) */
  readonly currentSquadId = signal<string | null>(null);
  readonly currentSquad = computed(() => {
    const list = this.squads();
    return list.find((s) => s.id === this.currentSquadId()) ?? list[0] ?? null;
  });

  constructor() {
    // recarga el plantel cada vez que cambia el usuario
    effect(() => {
      const u = this.auth.user();
      untracked(() => {
        this.players.set([]);
        this.loaded.set(false);
        this.squads.set([]);
        this.squadsLoaded.set(false);
        this.currentSquadId.set(u ? readLocal<string>(this.key('squad')) : null);
        if (u) {
          this.loadPlayers();
          this.squadsReady = this.loadSquads();
        }
      });
    });
  }

  private get uidOrThrow(): string {
    const u = this.auth.user();
    if (!u) throw new Error('Inicia sesión primero');
    return u.id;
  }

  private key(k: string): string {
    return `${this.auth.user()?.id ?? 'anon'}:${k}`;
  }

  // ---------- jugadores ----------
  async loadPlayers(): Promise<void> {
    try {
      if (!this.sb) {
        this.players.set(readLocal<Player[]>(this.key('players')) ?? []);
        return;
      }
      // solo los míos (como miembro también puedo leer los del plantel de otros equipos)
      const { data, error } = await this.sb
        .from('players')
        .select('id,name,nickname,number,position,photo,user_id')
        .eq('owner_id', this.uidOrThrow)
        .order('number')
        .order('name');
      if (error) throw error;
      this.players.set((data ?? []) as Player[]);
    } catch (e) {
      console.error(e);
    } finally {
      this.loaded.set(true);
    }
  }

  async savePlayer(p: Player, photo?: Blob | null): Promise<Player> {
    let photoUrl = p.photo;
    if (photo) photoUrl = await this.upload('fotos', `${p.id}.jpg`, photo, 'image/jpeg');
    const row: Player = {
      id: p.id,
      name: p.name.trim(),
      nickname: p.nickname?.trim() || null,
      number: p.number,
      position: p.position,
      photo: photoUrl,
    };
    if (this.sb) {
      const { error } = await this.sb.from('players').upsert(row);
      row.user_id = p.user_id ?? null;
      if (error) throw error;
    }
    const list = this.players()
      .filter((x) => x.id !== row.id)
      .concat(row)
      .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name));
    this.players.set(list);
    if (!this.sb) writeLocal(this.key('players'), list);
    return row;
  }

  async deletePlayer(id: string): Promise<void> {
    if (this.sb) {
      const { error } = await this.sb.from('players').delete().eq('id', id);
      if (error) throw error;
      await this.sb.storage.from('fotos').remove([`${this.uidOrThrow}/${id}.jpg`]);
    }
    const list = this.players().filter((p) => p.id !== id);
    this.players.set(list);
    if (!this.sb) writeLocal(this.key('players'), list);
  }

  async loadSquads(): Promise<void> {
    try {
      if (!this.sb) {
        this.squads.set(readLocal<Squad[]>(this.key('squads')) ?? []);
        return;
      }
      const me = this.uidOrThrow;
      const [{ data, error }, mem] = await Promise.all([
        this.sb.from('squads').select(SQUAD_COLS).order('created_at'),
        this.sb.rpc('my_memberships'),
      ]);
      if (error) throw error;
      const roles = new Map<string, { role: SquadRole; player_id: string | null; owner_name: string }>(
        ((mem.data ?? []) as { squad_id: string; role: SquadRole; player_id: string | null; owner_name: string }[]).map((r) => [r.squad_id, r]),
      );
      const list = ((data ?? []) as Squad[]).map(normSquad).map((sq) => {
        const r = roles.get(sq.id);
        return sq.owner_id === me || !r ? { ...sq, role: 'owner' as const } : { ...sq, role: r.role, owner_name: r.owner_name, my_player_id: r.player_id };
      });
      // primero mis equipos, después donde juego
      list.sort((a, b) => Number(a.role !== 'owner') - Number(b.role !== 'owner'));
      this.squads.set(list);
      this.loadSquadPlayers(list.filter((x) => x.role !== 'owner'));
    } catch (e) {
      console.error(e);
    } finally {
      this.squadsLoaded.set(true);
    }
  }

  /** Nombres y fotos del plantel de los equipos donde soy miembro */
  private async loadSquadPlayers(list: Squad[]): Promise<void> {
    if (!this.sb || !list.length) return;
    const ids = [...new Set(list.flatMap((s) => s.player_ids))];
    if (!ids.length) return;
    const { data } = await this.sb.from('players').select('id,name,nickname,number,position,photo,user_id').in('id', ids);
    const all = (data ?? []) as Player[];
    const byId = new Map(all.map((p) => [p.id, p]));
    const out: Record<string, Player[]> = {};
    for (const s of list) out[s.id] = s.player_ids.map((id) => byId.get(id)).filter((p): p is Player => !!p).sort((a, b) => a.number - b.number);
    this.squadPlayers.set(out);
  }

  /** Plantel de un equipo (mío o ajeno) */
  rosterOf(sq: Squad | null | undefined): Player[] {
    if (!sq) return [];
    if (sq.role && sq.role !== 'owner') return this.squadPlayers()[sq.id] ?? [];
    const set = new Set(sq.player_ids);
    return this.players().filter((p) => set.has(p.id));
  }

  canEdit(sq: Squad | null | undefined): boolean {
    return !!sq && (sq.role ?? 'owner') !== 'player';
  }

  // ---------- miembros ----------
  async squadPreview(code: string): Promise<SquadPreview | null> {
    if (!this.sb) return null;
    const { data, error } = await this.sb.rpc('squad_preview', { p_code: code });
    if (error) throw error;
    return (data as SquadPreview) ?? null;
  }

  async joinSquad(code: string, playerId: string | null): Promise<string> {
    if (!this.sb) throw new Error('Necesitas conexión');
    const { data, error } = await this.sb.rpc('join_squad', { p_code: code, p_player: playerId });
    if (error) throw error;
    await this.loadSquads();
    return data as string;
  }

  async leaveSquad(id: string): Promise<void> {
    if (this.sb) {
      const { error } = await this.sb.rpc('leave_squad', { p_squad: id });
      if (error) throw error;
    }
    this.squads.update((l) => l.filter((s) => s.id !== id));
    if (this.currentSquadId() === id) this.currentSquadId.set(this.squads()[0]?.id ?? null);
  }

  async squadMembers(id: string): Promise<SquadMember[]> {
    if (!this.sb) return [];
    const { data, error } = await this.sb.rpc('squad_members_list', { p_squad: id });
    if (error) throw error;
    return (data ?? []) as SquadMember[];
  }

  async setMemberRole(squad: string, user: string, role: 'captain' | 'player'): Promise<void> {
    const { error } = await this.sb!.rpc('set_member_role', { p_squad: squad, p_user: user, p_role: role });
    if (error) throw error;
  }

  async removeMember(squad: string, user: string): Promise<void> {
    const { error } = await this.sb!.rpc('remove_member', { p_squad: squad, p_user: user });
    if (error) throw error;
  }

  async resetInvite(squad: string): Promise<string> {
    const { data, error } = await this.sb!.rpc('reset_invite', { p_squad: squad });
    if (error) throw error;
    this.squads.update((l) => l.map((s) => (s.id === squad ? { ...s, invite_code: data as string } : s)));
    return data as string;
  }

  inviteUrl(sq: Squad): string | null {
    return sq.invite_code ? `${location.origin}/unirse/${sq.invite_code}` : null;
  }

  /** Espera a que estén cargados los equipos */
  async ensureSquads(): Promise<Squad[]> {
    await this.squadsReady;
    return this.squads();
  }

  selectSquad(id: string): void {
    this.currentSquadId.set(id);
    writeLocal(this.key('squad'), id);
  }

  newSquad(name = 'Mi equipo', playerIds?: string[]): Squad {
    const used = new Set(this.squads().map((s) => s.kit?.primary));
    const kit = KIT_PRESETS.find((k) => !used.has(k.primary)) ?? KIT_PRESETS[0];
    return { id: uid(), name, kit: { ...kit }, logo: null, player_ids: playerIds ?? this.players().map((p) => p.id), lineups: [] };
  }

  async saveSquad(sq: Squad): Promise<Squad> {
    const row = { id: sq.id, name: sq.name.trim() || 'Mi equipo', kit: sq.kit, logo: sq.logo ?? null, player_ids: sq.player_ids, lineups: sq.lineups };
    let saved: Squad = { ...sq, ...row };
    if (this.sb) {
      const { data, error } = await this.sb.from('squads').upsert(row).select(SQUAD_COLS).single();
      if (error) throw error;
      saved = { ...normSquad(data as Squad), role: 'owner' };
    } else {
      saved = { ...saved, created_at: sq.created_at ?? new Date().toISOString(), updated_at: new Date().toISOString() };
    }
    const list = this.squads().some((x) => x.id === saved.id) ? this.squads().map((x) => (x.id === saved.id ? saved : x)) : [...this.squads(), saved];
    this.squads.set(list);
    if (!this.sb) writeLocal(this.key('squads'), list);
    return saved;
  }

  async deleteSquad(id: string): Promise<void> {
    if (this.sb) {
      const { error } = await this.sb.from('squads').delete().eq('id', id);
      if (error) throw error;
    }
    const list = this.squads().filter((s) => s.id !== id);
    this.squads.set(list);
    if (!this.sb) writeLocal(this.key('squads'), list);
    if (this.currentSquadId() === id && list[0]) this.selectSquad(list[0].id);
  }

  /** Alineación vacía con el nombre y la camiseta del equipo */
  blankSquadLineup(sq: Squad, name: string, format = 7): SquadLineup {
    return {
      id: uid(),
      name,
      updated_at: new Date().toISOString(),
      data: { id: null, title: '', date: '', place: '', format, display: 'kit', teams: [makeTeam(sq.name, sq.kit, format)], snap: {} },
    };
  }

  /** Guarda (o crea) una alineación con nombre dentro del equipo */
  async saveSquadLineup(squadId: string, sl: SquadLineup): Promise<SquadLineup> {
    const found = this.squads().find((s) => s.id === squadId);
    if (!found) throw new Error('No encontramos el equipo');
    const sq = { ...found };
    const data: Lineup = { ...sl.data, id: null, title: '', date: '', place: '', snap: {} };
    delete data.look;
    delete data.source;
    delete data.squad_id;
    // el equipo principal usa siempre el nombre y la camiseta del equipo
    if (data.teams[0]) {
      sq.name = data.teams[0].name?.trim() || sq.name;
      sq.kit = { ...data.teams[0].kit };
    }
    const used = new Set(data.teams.flatMap((t) => [...t.slots, ...t.bench]).filter((x): x is string => !!x));
    const roster = [...sq.player_ids, ...[...used].filter((id) => !sq.player_ids.includes(id))];
    const next: SquadLineup = { ...sl, name: sl.name.trim() || 'Alineación', updated_at: new Date().toISOString(), data };
    const lineups = sq.lineups.some((x) => x.id === sl.id) ? sq.lineups.map((x) => (x.id === sl.id ? next : x)) : [...sq.lineups, next];
    if (sq.role && sq.role !== 'owner') {
      // capitán: solo puede tocar las alineaciones
      if (this.sb) {
        const { error } = await this.sb.rpc('save_squad_lineups', { p_squad: sq.id, p_lineups: lineups });
        if (error) throw error;
      }
      this.squads.update((l) => l.map((x) => (x.id === sq.id ? { ...found, lineups } : x)));
      return next;
    }
    await this.saveSquad({ ...sq, player_ids: roster, lineups });
    return next;
  }

  async deleteSquadLineup(squadId: string, lineupId: string): Promise<void> {
    const sq = this.squads().find((s) => s.id === squadId);
    if (!sq) return;
    await this.saveSquad({ ...sq, lineups: sq.lineups.filter((l) => l.id !== lineupId) });
  }

  // ---------- partidos ----------
  /** Crea un partido con una copia de la alineación del equipo */
  async createMatch(sq: Squad, sl: SquadLineup, info: { date: string; place: string; rival: string }): Promise<Lineup> {
    const rival = info.rival.trim();
    const l: Lineup = {
      ...structuredClone(sl.data),
      id: null,
      title: rival ? `${sq.name} vs ${rival}` : sq.name,
      date: info.date,
      place: info.place.trim(),
      snap: {},
      look: { format: 'post', theme: 'matchday', logo: sq.logo ?? null, rival: rival || null },
      squad_id: sq.id,
      source: { lineupId: sl.id, name: sl.name, at: sl.updated_at },
    };
    return this.saveLineup(l);
  }

  /** ¿El partido todavía no se jugó? (sin fecha cuenta como pendiente) */
  isUpcoming(m: Lineup): boolean {
    const d = parseWhen(m.date);
    if (!d) return true;
    // sin hora: cuenta como pendiente todo ese día
    const end = hasTime(m.date) ? d.getTime() + 3 * 3600_000 : d.getTime() + 24 * 3600_000;
    return end > Date.now();
  }

  /** La alineación del equipo de la que salió el partido, si cambió después de copiarla */
  newerSource(m: Lineup): { squad: Squad; lineup: SquadLineup } | null {
    if (!m.source || !m.squad_id) return null;
    const squad = this.squads().find((s) => s.id === m.squad_id);
    const sl = squad?.lineups.find((x) => x.id === m.source!.lineupId);
    if (!squad || !sl) return null;
    return new Date(sl.updated_at).getTime() > new Date(m.source.at).getTime() + 1000 ? { squad, lineup: sl } : null;
  }

  /** Reemplaza la copia del partido por la versión actual de la alineación (mantiene fecha, lugar, rival y asistencia) */
  applySource(m: Lineup, sl: SquadLineup): Lineup {
    const d = structuredClone(sl.data);
    return { ...m, format: d.format, display: d.display, teams: d.teams, tactic: d.tactic ?? null, showTactic: d.showTactic, source: { lineupId: sl.id, name: sl.name, at: sl.updated_at } };
  }

  /** Partidos pendientes que usan una versión anterior de esta alineación */
  async staleMatches(squadId: string, lineupId: string): Promise<Lineup[]> {
    const all = await this.listLineups();
    return all.filter((m) => m.squad_id === squadId && m.source?.lineupId === lineupId && this.isUpcoming(m) && !!this.newerSource(m));
  }

  // ---------- archivos ----------
  /** Sube a la carpeta del usuario y devuelve la URL pública */
  async upload(bucket: 'fotos' | 'camisetas', name: string, blob: Blob, type: string): Promise<string> {
    if (!this.sb) return blobToDataUrl(blob);
    const path = `${this.uidOrThrow}/${name}`;
    const { error } = await this.sb.storage.from(bucket).upload(path, blob, { upsert: true, contentType: type, cacheControl: '3600' });
    if (error) throw error;
    return this.sb.storage.from(bucket).getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
  }

  uploadKit(blob: Blob): Promise<string> {
    return this.upload('camisetas', `${uid()}.png`, blob, 'image/png');
  }

  // ---------- alineaciones ----------
  /** Guarda en el perfil (sin vencimiento). Copia los datos de los jugadores para el link compartido. */
  async saveLineup(l: Lineup): Promise<Lineup> {
    const used = new Set(l.teams.flatMap((t) => [...t.slots, ...t.bench]).filter((x): x is string => !!x));
    const snap: Record<string, PlayerSnap> = {};
    for (const id of used) {
      const p = this.playerMap().get(id) ?? l.snap[id];
      if (p) snap[id] = { name: p.name, nickname: p.nickname, number: p.number, photo: p.photo };
    }
    const id = l.id ?? uid();
    const data: Lineup = { ...l, id, snap };
    for (const k of ['created_at', 'updated_at', 'shared', 'owner_name', 'squad_id'] as const) delete data[k];

    if (this.sb) {
      const { data: row, error } = await this.sb
        .from('lineups')
        .upsert({ id, title: l.title, data, squad_id: l.squad_id ?? null, ...this.matchOwner(l) })
        .select(LINEUP_COLS)
        .single();
      if (error) throw error;
      return fromRow(row as LineupRow);
    }
    const all = this.localLineups();
    const prev = all.find((x) => x.id === id);
    const now = new Date().toISOString();
    const saved: Lineup = { ...data, squad_id: l.squad_id ?? null, shared: prev?.shared ?? false, created_at: prev?.created_at ?? now, updated_at: now };
    writeLocal(this.key('lineups'), [saved, ...all.filter((x) => x.id !== id)]);
    return saved;
  }

  /** Un capitán guarda los partidos a nombre del dueño del equipo */
  private matchOwner(l: Lineup): { owner_id?: string; owner_name: string | null } {
    const sq = this.squads().find((s) => s.id === l.squad_id);
    if (sq && sq.role && sq.role !== 'owner' && sq.owner_id) return { owner_id: sq.owner_id, owner_name: sq.owner_name ?? null };
    return { owner_name: this.auth.user()?.name ?? null };
  }

  async getLineup(id: string): Promise<Lineup | null> {
    if (this.sb) {
      const { data, error } = await this.sb
        .from('lineups')
        .select(LINEUP_COLS)
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      return data ? fromRow(data as LineupRow) : null;
    }
    return this.localLineups().find((l) => l.id === id) ?? null;
  }

  async listLineups(): Promise<Lineup[]> {
    if (this.sb) {
      const { data, error } = await this.sb
        .from('lineups')
        .select(LINEUP_COLS)
        .order('updated_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data as LineupRow[]).map(fromRow);
    }
    return this.localLineups();
  }

  async deleteLineup(id: string): Promise<void> {
    if (this.sb) {
      const { error } = await this.sb.from('lineups').delete().eq('id', id);
      if (error) throw error;
      return;
    }
    writeLocal(this.key('lineups'), this.localLineups().filter((l) => l.id !== id));
  }

  /** Activa o desactiva el link público de una alineación */
  async setShared(id: string, shared: boolean): Promise<void> {
    if (this.sb) {
      const { error } = await this.sb.from('lineups').update({ shared }).eq('id', id);
      if (error) throw error;
      return;
    }
    writeLocal(this.key('lineups'), this.localLineups().map((l) => (l.id === id ? { ...l, shared } : l)));
  }

  /** Lectura por link: funciona sin sesión si la alineación está compartida */
  async getShared(id: string): Promise<SharedLineup | null> {
    if (this.sb) {
      const { data, error } = await this.sb.rpc('get_shared_lineup', { p_id: id });
      if (error) throw error;
      if (!data) return null;
      const r = data as LineupRow & {
        availability: Record<string, Availability>;
        is_owner: boolean;
        claimed: Record<string, boolean>;
        me: string | null;
      };
      return {
        lineup: fromRow(r),
        availability: r.availability ?? {},
        isOwner: !!r.is_owner,
        ownerName: r.owner_name,
        claimed: r.claimed ?? {},
        me: r.me ?? null,
      };
    }
    const l = this.localLineups().find((x) => x.id === id);
    return l
      ? { lineup: l, availability: readLocal(this.key('av:' + id)) ?? {}, isOwner: true, ownerName: this.auth.user()?.name ?? null, claimed: {}, me: null }
      : null;
  }

  // ---------- disponibilidad ----------
  async getAvailability(lineupId: string): Promise<Record<string, Availability>> {
    if (this.sb) {
      const { data, error } = await this.sb.from('availability').select('player_id,status').eq('lineup_id', lineupId);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((r) => [r.player_id, r.status as Availability]));
    }
    return readLocal(this.key('av:' + lineupId)) ?? {};
  }

  /** Marca voy/duda/no (null = sin respuesta). Lo puede usar el dueño o cualquiera con el link. */
  async setAvailability(lineupId: string, playerId: string, status: Availability | null): Promise<void> {
    if (this.sb) {
      const { error } = await this.sb.rpc('set_availability', { p_lineup: lineupId, p_player: playerId, p_status: status });
      if (error) throw error;
      return;
    }
    const av = readLocal<Record<string, Availability>>(this.key('av:' + lineupId)) ?? {};
    if (status) av[playerId] = status;
    else delete av[playerId];
    writeLocal(this.key('av:' + lineupId), av);
  }

  // ---------- perfil propio del jugador ----------
  /** "Este soy yo": vincula mi cuenta a un jugador de una alineación compartida */
  async claimPlayer(lineupId: string, playerId: string): Promise<void> {
    if (!this.sb) return;
    const { error } = await this.sb.rpc('claim_player', { p_lineup: lineupId, p_player: playerId });
    if (error) throw error;
  }

  /** "Este soy yo": vincula mi cuenta a un jugador de mi propia lista (mueve el vínculo si ya tenía otro) */
  async claimOwnPlayer(playerId: string): Promise<void> {
    const me = this.auth.user()?.id ?? null;
    if (this.sb) {
      const { error } = await this.sb.rpc('claim_own_player', { p_player: playerId });
      if (error) throw error;
    }
    this.players.update((list) => list.map((p) => (p.id === playerId ? { ...p, user_id: me } : p.user_id === me ? { ...p, user_id: null } : p)));
    if (!this.sb) writeLocal(this.key('players'), this.players());
  }

  async releaseOwnPlayer(playerId: string): Promise<void> {
    await this.releasePlayer(playerId);
    this.players.update((list) => list.map((p) => (p.id === playerId ? { ...p, user_id: null } : p)));
    if (!this.sb) writeLocal(this.key('players'), this.players());
  }

  /** id de mi cuenta, para marcar "Tú" en la lista */
  myId(): string | null {
    return this.auth.user()?.id ?? null;
  }

  async releasePlayer(playerId: string): Promise<void> {
    if (!this.sb) return;
    const { error } = await this.sb.rpc('release_player', { p_player: playerId });
    if (error) throw error;
  }

  async myProfiles(): Promise<MyProfile[]> {
    if (!this.sb) {
      const me = this.myId();
      const owner = this.auth.user()?.name ?? 'Tú';
      return this.players()
        .filter((p) => p.user_id && p.user_id === me)
        .map((p) => ({ id: p.id, name: p.name, nickname: p.nickname ?? null, number: p.number, position: p.position, photo: p.photo ?? null, owner_name: owner }) as MyProfile);
    }
    const { data, error } = await this.sb.rpc('my_profiles');
    if (error) throw error;
    return (data ?? []) as MyProfile[];
  }

  async updateMyProfile(p: MyProfile, photo?: Blob | null): Promise<MyProfile> {
    let url = p.photo;
    if (photo) url = await this.upload('fotos', `perfil-${p.id}.jpg`, photo, 'image/jpeg');
    if (this.sb) {
      const { error } = await this.sb.rpc('update_my_profile', {
        p_player: p.id,
        p_nickname: p.nickname ?? '',
        p_number: p.number,
        p_photo: url,
      });
      if (error) throw error;
    }
    return { ...p, photo: url };
  }

  /** Logo del equipo para la imagen compartida */
  uploadLogo(blob: Blob): Promise<string> {
    return this.upload('camisetas', `logo-${uid()}.png`, blob, 'image/png');
  }

  // ---------- tácticas ----------
  async listTactics(): Promise<Tactic[]> {
    if (this.sb) {
      const { data, error } = await this.sb
        .from('tactics')
        .select('id,name,format,formation,notes,shapes,positions,extras,frames,squad_id')
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Tactic[];
    }
    return readLocal<Tactic[]>(this.key('tactics')) ?? [];
  }

  async saveTactic(t: Tactic): Promise<Tactic> {
    const row: Tactic = {
      id: t.id,
      name: t.name.trim() || 'Mi táctica',
      format: t.format,
      formation: t.formation,
      notes: t.notes,
      shapes: t.shapes,
      positions: t.positions ?? null,
      extras: t.extras ?? [],
      frames: t.frames ?? [],
      squad_id: t.squad_id ?? this.currentSquad()?.id ?? null,
    };
    if (this.sb) {
      const { error } = await this.sb.from('tactics').upsert(row);
      if (error) throw error;
      return row;
    }
    const all = readLocal<Tactic[]>(this.key('tactics')) ?? [];
    writeLocal(this.key('tactics'), [row, ...all.filter((x) => x.id !== t.id)]);
    return row;
  }

  async deleteTactic(id: string): Promise<void> {
    if (this.sb) {
      const { error } = await this.sb.from('tactics').delete().eq('id', id);
      if (error) throw error;
      return;
    }
    writeLocal(this.key('tactics'), (readLocal<Tactic[]>(this.key('tactics')) ?? []).filter((t) => t.id !== id));
  }

  // ---------- datos anteriores al login ----------
  async legacyCount(): Promise<number> {
    if (!this.sb) return 0;
    const { data, error } = await this.sb.rpc('legacy_count');
    if (error) return 0;
    return (data as number) ?? 0;
  }

  async claimLegacy(): Promise<{ players: number; lineups: number }> {
    if (!this.sb) return { players: 0, lineups: 0 };
    const { data, error } = await this.sb.rpc('claim_legacy');
    if (error) throw error;
    await this.loadPlayers();
    return data as { players: number; lineups: number };
  }

  /** Borrador en curso, separado por usuario */
  readDraft(): Lineup | null {
    return readLocal<Lineup>(this.key('draft'));
  }

  writeDraft(l: Lineup): void {
    writeLocal(this.key('draft'), l);
  }

  readFlag(k: string): boolean {
    return !!readLocal<boolean>(this.key(k));
  }

  writeFlag(k: string): void {
    writeLocal(this.key(k), true);
  }

  private localLineups(): Lineup[] {
    return readLocal<Lineup[]>(this.key('lineups')) ?? [];
  }
}

function normSquad(s: Squad): Squad {
  return { ...s, kit: s.kit && 'primary' in s.kit ? s.kit : { ...KIT_PRESETS[0] }, player_ids: s.player_ids ?? [], lineups: s.lineups ?? [] };
}

function fromRow(r: LineupRow): Lineup {
  return {
    ...r.data,
    squad_id: r.squad_id ?? null,
    id: r.id,
    title: r.title,
    shared: r.shared,
    owner_name: r.owner_name,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}
