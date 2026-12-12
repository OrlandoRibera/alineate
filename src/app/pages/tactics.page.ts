import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { FORMATS } from '../core/formations';
import { Tactic } from '../core/models';
import { suggestedTactics } from '../core/tactics';
import { TacticBoardComponent } from '../ui/tactic-board.component';

@Component({
  selector: 'app-tactics',
  standalone: true,
  imports: [RouterLink, TacticBoardComponent],
  template: `
    <div class="page">
      <h1>Tácticas</h1>
      <p class="sub">Elige una sugerida o dibuja la tuya. Después la aplicas a tu alineación.</p>

      <div class="chips fmt">
        @for (n of FORMATS; track n) {
          <button type="button" class="chip sm" [class.on]="format() === n" (click)="format.set(n)">F{{ n }}</button>
        }
      </div>

      @if (mine().length) {
        <h2>Mis tácticas</h2>
        <div class="grid">
          @for (t of mine(); track t.id) {
            <a class="card" [routerLink]="['/tacticas', t.id]">
              <app-tactic-board [formation]="t.formation" [shapes]="t.shapes" [positions]="t.positions ?? null" [extras]="t.extras ?? []" [mini]="true" />
              <strong>{{ t.name }}</strong>
              <small>F{{ t.format }} · {{ t.formation }}</small>
            </a>
          }
        </div>
      }

      <h2>Sugeridas para F{{ format() }}</h2>
      <div class="grid">
        @for (t of suggested(); track t.id) {
          <a class="card" [routerLink]="['/tacticas', t.id]" [queryParams]="{ format: format() }">
            <app-tactic-board [formation]="t.formation" [shapes]="t.shapes" [mini]="true" />
            <strong>{{ t.emoji }} {{ t.name }}</strong>
            <small>{{ t.summary }}</small>
          </a>
        }
      </div>
    </div>
    <a class="fab" routerLink="/tacticas/nueva" [queryParams]="{ format: format() }">✏️ Dibujar</a>
  `,
  styles: `
    :host { display: block; padding-bottom: 90px; }
    .sub { color: var(--muted); font-size: 13px; margin: -6px 0 12px; }
    .fmt { margin-bottom: 6px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin: 18px 0 10px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
    .card { display: grid; gap: 4px; padding: 10px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); color: var(--text); text-decoration: none; }
    .card app-tactic-board { margin-bottom: 4px; }
    .card strong { font-size: 14px; }
    .card small { color: var(--muted); font-size: 12px; line-height: 1.3; }
    .fab { text-decoration: none; display: grid; place-items: center; }
  `,
})
export class TacticsPage implements OnInit {
  private readonly data = inject(DataService);
  protected readonly FORMATS = FORMATS;
  protected readonly format = signal((this.data.readDraft()?.format as number) ?? 7);
  protected readonly mine = signal<Tactic[]>([]);
  protected readonly suggested = computed(() => suggestedTactics(this.format()));

  async ngOnInit(): Promise<void> {
    try {
      this.mine.set(await this.data.listTactics());
    } catch {
      /* sin conexión */
    }
  }
}
