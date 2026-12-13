import { Injectable, computed, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { supabase } from './supabase';

export type PushState = 'checking' | 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on';

/** Avisos push: registra el service worker y guarda la suscripción del usuario en Supabase */
@Injectable({ providedIn: 'root' })
export class PushService {
  readonly state = signal<PushState>('checking');
  readonly busy = signal(false);
  readonly enabled = computed(() => this.state() === 'on');
  private reg: ServiceWorkerRegistration | null = null;

  constructor() {
    this.init();
  }

  /** iPhone/iPad solo permiten avisos si la app está instalada en la pantalla de inicio */
  get isIos(): boolean {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  get standalone(): boolean {
    return matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  }

  private async init(): Promise<void> {
    if (!('serviceWorker' in navigator)) {
      this.state.set('unsupported');
      return;
    }
    try {
      this.reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    } catch {
      this.state.set('unsupported');
      return;
    }
    if (!('PushManager' in window) || !('Notification' in window)) {
      this.state.set(this.isIos && !this.standalone ? 'ios-install' : 'unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      this.state.set('denied');
      return;
    }
    const sub = await this.reg.pushManager.getSubscription();
    this.state.set(sub && Notification.permission === 'granted' ? 'on' : 'off');
  }

  async enable(): Promise<void> {
    if (!this.reg || !supabase || !environment.vapidPublicKey) throw new Error('Los avisos no están disponibles aquí');
    this.busy.set(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        this.state.set(perm === 'denied' ? 'denied' : 'off');
        return;
      }
      const sub =
        (await this.reg.pushManager.getSubscription()) ??
        (await this.reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64ToBytes(environment.vapidPublicKey),
        }));
      const json = sub.toJSON();
      const { error } = await supabase.rpc('save_push', {
        p_endpoint: json.endpoint,
        p_p256dh: json.keys?.['p256dh'],
        p_auth: json.keys?.['auth'],
      });
      if (error) throw error;
      this.state.set('on');
    } finally {
      this.busy.set(false);
    }
  }

  async disable(): Promise<void> {
    if (!this.reg) return;
    this.busy.set(true);
    try {
      const sub = await this.reg.pushManager.getSubscription();
      if (sub) {
        await supabase?.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        await sub.unsubscribe();
      }
      this.state.set('off');
    } finally {
      this.busy.set(false);
    }
  }

  /** Al cerrar sesión, este dispositivo deja de recibir avisos de esa cuenta */
  async forget(): Promise<void> {
    if (this.state() === 'on') await this.disable().catch(() => null);
  }
}

function b64ToBytes(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
