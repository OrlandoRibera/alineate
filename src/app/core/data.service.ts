import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { Availability, Lineup, MyProfile, Player, PlayerSnap, Tactic } from './models';
import { supabase } from './supabase';
import { blobToDataUrl, readLocal, uid, writeLocal } from './utils';

interface LineupRow {
  id: string;
  title: string;
  data: Lineup;
  shared: boolean;
  owner_name: string | null;
  created_at: string;
  updated_at: string;
}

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
  readonly playerMap = computed(() => new Map(this.players().map((p) => [p.id, p])));

  constructor() {
    // recarga el plantel cada vez que cambia el usuario
    effect(() => {
      const u = this.auth.user();
      untracked(() => {
        this.players.set([]);
        this.loaded.set(false);
        if (u) this.loadPlayers();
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
      const { data, error } = await this.sb.from('players').select('id,name,nickname,number,position,photo,user_id').order('number').order('name');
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
    for (const k of ['created_at', 'updated_at', 'shared', 'owner_name'] as const) delete data[k];

    if (this.sb) {
      const { data: row, error } = await this.sb
        .from('lineups')
        .upsert({ id, title: l.title, data, owner_name: this.auth.user()?.name ?? null })
        .select('id,title,data,shared,owner_name,created_at,updated_at')
        .single();
      if (error) throw error;
      return fromRow(row as LineupRow);
    }
    const all = this.localLineups();
    const prev = all.find((x) => x.id === id);
    const now = new Date().toISOString();
    const saved: Lineup = { ...data, shared: prev?.shared ?? false, created_at: prev?.created_at ?? now, updated_at: now };
    writeLocal(this.key('lineups'), [saved, ...all.filter((x) => x.id !== id)]);
    return saved;
  }

  async getLineup(id: string): Promise<Lineup | null> {
    if (this.sb) {
      const { data, error } = await this.sb
        .from('lineups')
        .select('id,title,data,shared,owner_name,created_at,updated_at')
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
        .select('id,title,data,shared,owner_name,created_at,updated_at')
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
        .select('id,name,format,formation,notes,shapes,positions,extras,frames')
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

function fromRow(r: LineupRow): Lineup {
  return {
    ...r.data,
    id: r.id,
    title: r.title,
    shared: r.shared,
    owner_name: r.owner_name,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}
