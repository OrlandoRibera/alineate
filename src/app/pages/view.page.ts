import { Component, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { Lineup } from '../core/models';
import { daysLeft, errMsg, shareOrDownload, slug } from '../core/utils';
import { PitchComponent } from '../ui/pitch.component';

@Component({
  selector: 'app-view',
  standalone: true,
  imports: [PitchComponent, RouterLink],
  template: `
    <div class="page">
      @if (lineup(); as l) {
        <app-pitch [lineup]="l" />
        <p class="exp">Este link se borra en {{ left() }} {{ left() === 1 ? 'día' : 'días' }}.</p>
        <div class="btns">
          <a class="ghost" [routerLink]="['/editar', l.id]">✏️ Editar</a>
          <button type="button" class="primary" (click)="exportImage()" [disabled]="busy()">
            {{ busy() ? 'Generando…' : '📤 Compartir imagen' }}
          </button>
        </div>
      } @else if (missing()) {
        <div class="missing">
          <p>⌛ Esta alineación ya venció (duran 7 días) o el link no es válido.</p>
          <a class="primary" routerLink="/">Armar una nueva</a>
        </div>
      } @else {
        <p class="exp">Cargando…</p>
      }
      @if (error()) {
        <p class="err">{{ error() }}</p>
      }
    </div>
  `,
  styles: `
    .exp { text-align: center; color: var(--muted); font-size: 13px; }
    .btns { display: grid; grid-template-columns: 1fr 1.5fr; gap: 8px; a, button { text-align: center; text-decoration: none; padding: 13px; } }
    .missing { text-align: center; padding: 40px 10px; a { display: inline-block; text-decoration: none; } }
    .err { color: #ff8a8a; text-align: center; }
  `,
})
export class ViewPage implements OnInit {
  private readonly data = inject(DataService);
  readonly id = input.required<string>();
  protected readonly lineup = signal<Lineup | null>(null);
  protected readonly missing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly left = computed(() => daysLeft(this.lineup()?.expires_at) ?? 7);
  private readonly pitch = viewChild(PitchComponent);

  async ngOnInit(): Promise<void> {
    try {
      const l = await this.data.getLineup(this.id());
      if (l) this.lineup.set(l);
      else this.missing.set(true);
    } catch (e) {
      this.error.set(errMsg(e));
      this.missing.set(true);
    }
  }

  protected async exportImage(): Promise<void> {
    const pitch = this.pitch();
    const l = this.lineup();
    if (!pitch || !l) return;
    this.busy.set(true);
    try {
      const blob = await pitch.toBlob();
      await shareOrDownload(blob, slug(l.title) + '.png', l.title || 'Alineación');
    } catch (e) {
      this.error.set(errMsg(e));
    } finally {
      this.busy.set(false);
    }
  }
}
