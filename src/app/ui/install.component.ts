import { Component, computed, inject, signal } from '@angular/core';
import { InstallService } from '../core/install.service';
import { PushService } from '../core/push.service';
import { errMsg } from '../core/utils';

/**
 * Tarjeta "Instala alineate" / "Activa los avisos" + guía paso a paso para iPhone y Android.
 * Se muestra arriba en las pantallas principales y se puede posponer.
 */
@Component({
  selector: 'app-install',
  standalone: true,
  template: `
    @if (card(); as c) {
      <section class="inst" [attr.data-k]="c">
        <span class="ico" aria-hidden="true">{{ c === 'install' ? '📲' : '🔔' }}</span>
        <div class="txt">
          @if (c === 'install') {
            <strong>Instala alineate en tu celular</strong>
            <small>Ábrela como app y recibe aviso de cada partido.</small>
          } @else {
            <strong>Activa los avisos</strong>
            <small>Te avisamos cuando haya partido y quién confirma.</small>
          }
        </div>
        <button type="button" class="primary" (click)="act(c)" [disabled]="push.busy()">{{ c === 'install' ? 'Instalar' : 'Activar' }}</button>
        <button type="button" class="x" (click)="later(c)" aria-label="Ahora no">×</button>
      </section>
    }

    @if (inst.guideOpen()) {
      <div class="sheet-backdrop" (click)="inst.guideOpen.set(false)"></div>
      <div class="sheet guide" role="dialog" aria-label="Cómo instalar alineate">
        <div class="sheet-head">
          <strong>Instalar alineate</strong>
          <button type="button" class="x" (click)="inst.guideOpen.set(false)" aria-label="Cerrar">×</button>
        </div>

        @if (ios()) {
          <p class="lead">En iPhone se instala desde el navegador, en 3 pasos:</p>
          <ol class="steps">
            <li>
              <span class="n">1</span>
              <span class="st">
                Toca <b>Compartir</b>
                <span class="pill"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" /><path d="M7 10H5.5A1.5 1.5 0 0 0 4 11.5v8A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 10H17" /></svg></span>
                <small>{{ inst.platform === 'ios-safari' ? 'En la barra de Safari. Si no lo ves, toca ⋯ y después Compartir.' : 'Arriba, junto a la dirección de la página.' }}</small>
              </span>
            </li>
            <li>
              <span class="n">2</span>
              <span class="st">
                Elige <b>Agregar a inicio</b>
                <span class="pill"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3.5" /><path d="M12 8.5v7M8.5 12h7" /></svg></span>
                <small>Si no aparece, desliza la lista hacia abajo.</small>
              </span>
            </li>
            <li>
              <span class="n">3</span>
              <span class="st">
                Toca <b>Agregar</b> y abre alineate desde el ícono
                <span class="pill icon"><img src="/icon-96.png" alt="" /></span>
                <small>Ahí te pedimos activar los avisos.</small>
              </span>
            </li>
          </ol>
          <p class="tip">💡 ¿Lo abriste desde WhatsApp o Instagram? Primero toca <b>⋯ → Abrir en Safari</b>; desde esas apps no se puede instalar.</p>
        } @else {
          <p class="lead">Desde el navegador del celular:</p>
          <ol class="steps">
            <li>
              <span class="n">1</span>
              <span class="st">Toca el menú <span class="pill txtp">⋮</span><small>Arriba a la derecha en Chrome.</small></span>
            </li>
            <li>
              <span class="n">2</span>
              <span class="st">Elige <b>Instalar app</b> o <b>Agregar a pantalla principal</b></span>
            </li>
            <li>
              <span class="n">3</span>
              <span class="st">Abre alineate desde el ícono<span class="pill icon"><img src="/icon-96.png" alt="" /></span><small>Ahí activas los avisos.</small></span>
            </li>
          </ol>
        }
        <button type="button" class="primary wide" (click)="inst.guideOpen.set(false)">Entendido</button>
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .inst {
      display: flex; align-items: center; gap: 10px; margin: 0 12px 10px; padding: 10px 6px 10px 12px; border-radius: 16px;
      max-width: 520px; background: linear-gradient(135deg, rgba(76,201,240,.16), rgba(76,201,240,.04) 70%), var(--card); border: 1px solid rgba(76,201,240,.45);
      animation: in .35s ease both;
      .ico { font-size: 24px; } .txt { flex: 1; min-width: 0; display: grid; gap: 1px; }
      strong { font-size: 14.5px; } small { color: var(--muted); font-size: 12.5px; line-height: 1.3; }
      .primary { min-height: 38px; padding: 7px 13px; font-size: 14px; flex: none; }
      .x { background: none; border: 0; color: var(--muted); font-size: 22px; width: 34px; height: 38px; cursor: pointer; flex: none; }
    }
    @media (min-width: 545px) { .inst { margin-inline: auto; } }
    .inst[data-k='push'] { background: linear-gradient(135deg, rgba(198,241,53,.16), rgba(198,241,53,.04) 70%), var(--card); border-color: rgba(198,241,53,.45); }
    @keyframes in { from { opacity: 0; transform: translateY(-6px); } }
    .guide { display: grid; gap: 12px; }
    .lead { margin: 0; color: var(--muted); font-size: 14px; }
    .steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
    .steps li { display: flex; gap: 12px; align-items: flex-start; padding: 12px; border-radius: 14px; background: rgba(255,255,255,.04); border: 1px solid var(--line); }
    .n { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: #0c1f14; font-weight: 900; font-size: 14px; }
    .st { flex: 1; font-size: 15.5px; line-height: 1.45; small { display: block; color: var(--muted); font-size: 12.5px; margin-top: 2px; } }
    .pill { display: inline-grid; place-items: center; vertical-align: middle; width: 32px; height: 32px; margin-left: 6px; border-radius: 9px; background: #fff; color: #0a84ff;
      svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      img { width: 26px; height: 26px; border-radius: 6px; } }
    .pill.icon { background: transparent; } .pill.txtp { color: #333; font-weight: 900; font-size: 18px; }
    .tip { margin: 0; font-size: 13px; color: var(--muted); line-height: 1.4; b { color: var(--text); } }
    .wide { width: 100%; min-height: 48px; }
  `,
})
export class InstallComponent {
  protected readonly inst = inject(InstallService);
  protected readonly push = inject(PushService);
  private readonly hidden = signal<Set<string>>(new Set());
  protected readonly ios = computed(() => this.inst.platform.startsWith('ios'));

  protected readonly card = computed(() => {
    const s = this.inst.suggestion();
    if (!s || this.hidden().has(s) || this.inst.snoozed(s)) return null;
    return s;
  });

  protected async act(kind: 'install' | 'push'): Promise<void> {
    if (kind === 'install') {
      await this.inst.start();
      return;
    }
    try {
      await this.push.enable();
      if (this.push.state() === 'denied') alert('Los avisos están bloqueados. Actívalos en Ajustes → Notificaciones → alineate.');
    } catch (e) {
      alert(errMsg(e));
    }
  }

  protected later(kind: string): void {
    this.inst.snooze(kind);
    this.hidden.update((s) => new Set(s).add(kind));
  }
}
