import { Injectable, computed, signal } from '@angular/core';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { Lineup, Player, PlayerSnap } from './models';
import { blobToDataUrl, readLocal, uid, writeLocal } from './utils';

const WEEK = 7 * 86400000;

interface LineupRow {
  id: string;
  title: string;
  data: Lineup;
  created_at: string;
  expires_at: string;
}

@Injectable({ providedIn: 'root' })
export class DataService {
  private readonly sb: SupabaseClient | null =
    environment.supabaseUrl && environment.supabaseKey
      ? createClient(environment.supabaseUrl, environment.supabaseKey, { auth: { persistSession: false } })
      : null;

  /** true = Supabase; false = modo local (solo este dispositivo) */
  readonly online = !!this.sb;
  readonly players = signal<Player[]>([]);
  readonly loaded = signal(false);
  readonly playerMap = computed(() => new Map(this.players().map((p) => [p.id, p])));

  constructor() {
    this.loadPlayers();
  }

  async loadPlayers(): Promise<void> {
    try {
      if (!this.sb) {
        this.players.set(readLocal<Player[]>('players') ?? []);
        return;
      }
      const { data, error } = await this.sb.from('players').select('*').order('number').order('name');
      if (error) throw error;
      this.players.set((data ?? []) as Player[]);
    } finally {
      this.loaded.set(true);
    }
  }

  async savePlayer(p: Player, photo?: Blob | null): Promise<Player> {
    let photoUrl = p.photo;
    if (photo) {
      if (this.sb) {
        const path = `${p.id}.jpg`;
        const { error } = await this.sb.storage
          .from('fotos')
          .upload(path, photo, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' });
        if (error) throw error;
        photoUrl = this.sb.storage.from('fotos').getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
      } else {
        photoUrl = await blobToDataUrl(photo);
      }
    }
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
      if (error) throw error;
    }
    const list = this.players()
      .filter((x) => x.id !== row.id)
      .concat(row)
      .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name));
    this.players.set(list);
    if (!this.sb) writeLocal('players', list);
    return row;
  }

  async deletePlayer(id: string): Promise<void> {
    if (this.sb) {
      const { error } = await this.sb.from('players').delete().eq('id', id);
      if (error) throw error;
      await this.sb.storage.from('fotos').remove([`${id}.jpg`]);
    }
    const list = this.players().filter((p) => p.id !== id);
    this.players.set(list);
    if (!this.sb) writeLocal('players', list);
  }

  /** Guarda (o actualiza) una alineación. Vence 7 días después de creada. */
  async saveLineup(l: Lineup): Promise<Lineup> {
    const used = new Set(l.teams.flatMap((t) => [...t.slots, ...t.bench]).filter((x): x is string => !!x));
    const snap: Record<string, PlayerSnap> = {};
    for (const id of used) {
      const p = this.playerMap().get(id) ?? l.snap[id];
      if (p) snap[id] = { name: p.name, nickname: p.nickname, number: p.number, photo: p.photo };
    }
    const id = l.id ?? uid();
    const data: Lineup = { ...l, id, snap };
    delete data.created_at;
    delete data.expires_at;

    if (this.sb) {
      const { data: row, error } = await this.sb
        .from('lineups')
        .upsert({ id, title: l.title, data })
        .select()
        .single();
      if (error) throw error;
      return this.fromRow(row as LineupRow);
    }
    const all = this.localLineups();
    const prev = all.find((x) => x.id === id);
    const created = prev?.created_at ?? new Date().toISOString();
    const saved: Lineup = { ...data, created_at: created, expires_at: new Date(new Date(created).getTime() + WEEK).toISOString() };
    writeLocal('lineups', [saved, ...all.filter((x) => x.id !== id)]);
    return saved;
  }

  async getLineup(id: string): Promise<Lineup | null> {
    if (this.sb) {
      const { data, error } = await this.sb.from('lineups').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? this.fromRow(data as LineupRow) : null;
    }
    return this.localLineups().find((l) => l.id === id) ?? null;
  }

  async listLineups(): Promise<Lineup[]> {
    if (this.sb) {
      const { data, error } = await this.sb.from('lineups').select('*').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return (data as LineupRow[]).map((r) => this.fromRow(r));
    }
    return this.localLineups();
  }

  async deleteLineup(id: string): Promise<void> {
    if (this.sb) {
      const { error } = await this.sb.from('lineups').delete().eq('id', id);
      if (error) throw error;
      return;
    }
    writeLocal('lineups', this.localLineups().filter((l) => l.id !== id));
  }

  private fromRow(r: LineupRow): Lineup {
    return { ...r.data, id: r.id, title: r.title, created_at: r.created_at, expires_at: r.expires_at };
  }

  private localLineups(): Lineup[] {
    const now = Date.now();
    const all = (readLocal<Lineup[]>('lineups') ?? []).filter((l) => !l.expires_at || new Date(l.expires_at).getTime() > now);
    writeLocal('lineups', all);
    return all;
  }
}
