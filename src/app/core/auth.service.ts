import { Injectable, computed, signal } from '@angular/core';
import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';

export interface AppUser {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
}

const DEMO_USER: AppUser = { id: 'demo', name: 'Modo demo', email: '', avatar: null };

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly demo = !supabase;
  readonly user = signal<AppUser | null>(this.demo ? DEMO_USER : null);
  readonly loggedIn = computed(() => !!this.user());
  /** Se resuelve cuando ya sabemos si hay sesión (incluye la vuelta desde Google) */
  readonly ready: Promise<void>;

  constructor() {
    if (!supabase) {
      this.ready = Promise.resolve();
      return;
    }
    this.ready = supabase.auth.getSession().then(({ data }) => this.user.set(toUser(data.session?.user ?? null)));
    supabase.auth.onAuthStateChange((_event, session) => this.user.set(toUser(session?.user ?? null)));
  }

  async signInWithGoogle(next = '/'): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + next, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
  }

  async signOut(): Promise<void> {
    await supabase?.auth.signOut();
    this.user.set(null);
  }
}

function toUser(u: User | null): AppUser | null {
  if (!u) return null;
  const m = u.user_metadata ?? {};
  return {
    id: u.id,
    name: (m['full_name'] as string) || (m['name'] as string) || u.email?.split('@')[0] || 'Jugador',
    email: u.email ?? '',
    avatar: (m['avatar_url'] as string) || (m['picture'] as string) || null,
  };
}
