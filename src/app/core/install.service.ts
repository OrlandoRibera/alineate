import { Injectable, computed, inject, signal } from '@angular/core';
import { PushService } from './push.service';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type Platform = 'ios-safari' | 'ios-other' | 'android' | 'desktop';

/**
 * Instalar la app en el inicio del celular y, ya instalada, activar los avisos.
 * Android/Chrome: usa el instalador nativo. iPhone: guía paso a paso (no hay instalador automático).
 */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private readonly push = inject(PushService);
  private readonly prompt = signal<InstallPromptEvent | null>(null);
  readonly installed = signal(isStandalone());
  readonly platform: Platform = detect();
  /** Android/Chrome puede instalar con un toque */
  readonly canPrompt = computed(() => !!this.prompt());
  /** guía paso a paso abierta (desde la tarjeta o el menú de cuenta) */
  readonly guideOpen = signal(false);

  /** Qué sugerir ahora: instalar, activar avisos o nada */
  readonly suggestion = computed<'install' | 'push' | null>(() => {
    if (!this.installed()) {
      if (this.platform === 'desktop' && !this.canPrompt()) return null;
      return 'install';
    }
    return this.push.state() === 'off' ? 'push' : null;
  });

  constructor() {
    const w = window as Window & { __installPrompt?: InstallPromptEvent };
    if (w.__installPrompt) this.prompt.set(w.__installPrompt);
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.prompt.set(e as InstallPromptEvent);
    });
    window.addEventListener('appinstalled', () => {
      this.prompt.set(null);
      this.installed.set(true);
    });
  }

  /** Instalador nativo si existe; si no, la guía paso a paso */
  async start(): Promise<void> {
    if (!(await this.install())) this.guideOpen.set(true);
  }

  /** Abre el instalador nativo. Devuelve false si hay que mostrar la guía manual. */
  async install(): Promise<boolean> {
    const p = this.prompt();
    if (!p) return false;
    await p.prompt();
    const r = await p.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
    this.prompt.set(null);
    if (r.outcome === 'accepted') this.installed.set(true);
    return true;
  }

  /** "Ahora no" por unos días, para no insistir */
  snoozed(kind: string): boolean {
    const until = Number(localStorage.getItem('alineate:snooze:' + kind) || 0);
    return Date.now() < until;
  }

  snooze(kind: string, days = 5): void {
    localStorage.setItem('alineate:snooze:' + kind, String(Date.now() + days * 86_400_000));
  }
}

function isStandalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function detect(): Platform {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) ? 'ios-other' : 'ios-safari';
  if (/android/i.test(ua)) return 'android';
  return 'desktop';
}
