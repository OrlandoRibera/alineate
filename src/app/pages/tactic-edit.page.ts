import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { FORMATIONS, FORMATS } from '../core/formations';
import { Shape, Tactic } from '../core/models';
import { SHAPE_COLORS, suggestedTactics } from '../core/tactics';
import { errMsg, uid } from '../core/utils';
import { TacticBoardComponent } from '../ui/tactic-board.component';

@Component({
  selector: 'app-tactic-edit',
  standalone: true,
  imports: [FormsModule, RouterLink, TacticBoardComponent],
  template: `
    @if (t(); as tac) {
      <div class="page">
        <div class="top">
          <a routerLink="/tacticas" class="back" aria-label="Volver">‹</a>
          @if (readonly()) {
            <h1>{{ tac.emoji }} {{ tac.name }}</h1>
          } @else {
            <input class="name" maxlength="40" placeholder="Nombre de la táctica" [ngModel]="tac.name" (ngModelChange)="patch({ name: $event })" />
          }
        </div>

        @if (!readonly()) {
          <div class="chips">
            @for (n of FORMATS; track n) {
              <button type="button" class="chip sm" [class.on]="tac.format === n" (click)="setFormat(n)">F{{ n }}</button>
            }
          </div>
          <div class="chips">
            @for (f of FORMATIONS[tac.format]; track f) {
              <button type="button" class="chip sm" [class.on]="tac.formation === f" (click)="patch({ formation: f })">{{ f }}</button>
            }
          </div>
        } @else {
          <p class="sub">{{ tac.summary }} · F{{ tac.format }} · {{ tac.formation }}</p>
        }

        <app-tactic-board
          class="board"
          [formation]="tac.formation"
          [shapes]="tac.shapes"
          (shapesChange)="patch({ shapes: $event })"
          [editable]="!readonly()"
          [tool]="tool()"
          [strokeColor]="color()"
        />

        @if (!readonly()) {
          <div class="tools">
            <div class="seg small">
              <button type="button" [class.on]="tool() === 'run'" (click)="tool.set('run')">➝ Movimiento</button>
              <button type="button" [class.on]="tool() === 'pass'" (click)="tool.set('pass')">⇢ Pase</button>
              <button type="button" [class.on]="tool() === 'zone'" (click)="tool.set('zone')">▭ Zona</button>
            </div>
            <div class="colors">
              @for (c of COLORS; track c) {
                <button type="button" class="dot" [style.background]="c" [class.on]="color() === c" (click)="color.set(c)" aria-label="Color"></button>
              }
              <span class="grow"></span>
              <button type="button" class="icon-btn" (click)="undoShape()" [disabled]="!tac.shapes.length" aria-label="Deshacer trazo">↶</button>
              <button type="button" class="icon-btn" (click)="patch({ shapes: [] })" [disabled]="!tac.shapes.length" aria-label="Borrar todo">🧹</button>
            </div>
            <p class="hint">Arrastra el dedo sobre la cancha para dibujar. Los números son las posiciones de la formación (1 = arquero).</p>
          </div>
          <label class="notes-lbl">
            <span>Instrucciones para el equipo</span>
            <textarea rows="5" maxlength="1200" placeholder="Ej: • Presionar al arquero cuando saca&#10;• El 7 baja a defender" [ngModel]="tac.notes" (ngModelChange)="patch({ notes: $event })"></textarea>
          </label>
        } @else {
          <p class="notes">{{ tac.notes }}</p>
        }

        <div class="actions">
          @if (readonly()) {
            <button type="button" class="ghost" (click)="duplicate()">✏️ Copiar y editar</button>
          } @else {
            @if (exists()) {
              <button type="button" class="ghost danger" (click)="remove()">Eliminar</button>
            }
            <button type="button" class="ghost" (click)="save()">💾 Guardar</button>
          }
          <button type="button" class="primary" (click)="useIt()">Usar en mi alineación</button>
        </div>
      </div>
    } @else {
      <p class="sub center">Cargando…</p>
    }
    @if (toast()) {
      <div class="toast">{{ toast() }}</div>
    }
  `,
  styles: `
    :host { display: block; padding-bottom: 20px; }
    .top { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
    .back { width: 40px; height: 40px; flex: none; border-radius: 50%; background: rgba(255,255,255,.07); color: var(--text); font-size: 26px; display: grid; place-items: center; text-decoration: none; }
    h1 { margin: 0; font-size: 21px; }
    .name { font-size: 18px; font-weight: 800; }
    .chips { margin-bottom: 8px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; > * { flex: none; } }
    .sub { color: var(--muted); font-size: 13px; margin: -2px 0 12px; }
    .center { text-align: center; }
    .board { display: block; margin: 6px auto 10px; max-width: 420px; }
    .tools { display: grid; gap: 10px; }
    .colors { display: flex; align-items: center; gap: 8px; }
    .dot { width: 30px; height: 30px; border-radius: 50%; border: 2px solid var(--line); cursor: pointer; }
    .dot.on { border-color: #fff; box-shadow: 0 0 0 2px var(--accent); }
    .grow { flex: 1; }
    .hint { color: var(--muted); font-size: 12px; margin: 0; }
    .notes-lbl { display: grid; gap: 6px; margin-top: 14px; span { font-size: 12px; color: var(--muted); font-weight: 700; } }
    textarea { resize: vertical; line-height: 1.5; }
    .notes { white-space: pre-line; color: var(--muted); line-height: 1.55; font-size: 14px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 14px; }
    .actions { display: flex; gap: 8px; margin-top: 16px; button { flex: 1; min-height: 50px; } .primary { flex: 1.5; } }
  `,
})
export class TacticEditPage implements OnInit {
  private readonly data = inject(DataService);
  private readonly router = inject(Router);
  readonly id = input.required<string>();
  readonly format = input<string>();

  protected readonly FORMATS = FORMATS;
  protected readonly FORMATIONS = FORMATIONS;
  protected readonly COLORS = SHAPE_COLORS;
  protected readonly t = signal<Tactic | null>(null);
  protected readonly exists = signal(false);
  protected readonly tool = signal<Shape['type']>('run');
  protected readonly color = signal(SHAPE_COLORS[0]);
  protected readonly toast = signal<string | null>(null);
  protected readonly readonly = computed(() => !!this.t()?.builtIn);

  async ngOnInit(): Promise<void> {
    const id = this.id();
    const fmt = Number(this.format()) || this.data.readDraft()?.format || 7;
    if (id === 'nueva') {
      this.t.set({ id: uid(), name: '', format: fmt, formation: FORMATIONS[fmt][0], notes: '', shapes: [] });
      return;
    }
    if (id.startsWith('sug:')) {
      const s = suggestedTactics(fmt).find((x) => x.id === id);
      if (s) this.t.set(s);
      else this.router.navigateByUrl('/tacticas');
      return;
    }
    try {
      const mine = (await this.data.listTactics()).find((x) => x.id === id);
      if (mine) {
        this.t.set(mine);
        this.exists.set(true);
      } else this.router.navigateByUrl('/tacticas');
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  protected patch(p: Partial<Tactic>): void {
    this.t.update((t) => (t ? { ...t, ...p } : t));
  }

  protected setFormat(n: number): void {
    this.patch({ format: n, formation: FORMATIONS[n][0] });
  }

  protected undoShape(): void {
    this.t.update((t) => (t ? { ...t, shapes: t.shapes.slice(0, -1) } : t));
  }

  protected duplicate(): void {
    const t = this.t();
    if (!t) return;
    this.t.set({ id: uid(), name: t.name + ' (mía)', format: t.format, formation: t.formation, notes: t.notes, shapes: [...t.shapes] });
    this.exists.set(false);
  }

  protected async save(): Promise<boolean> {
    const t = this.t();
    if (!t) return false;
    try {
      const saved = await this.data.saveTactic(t);
      this.t.set(saved);
      this.exists.set(true);
      this.flash('Táctica guardada ✅');
      return true;
    } catch (e) {
      this.flash(errMsg(e));
      return false;
    }
  }

  protected async useIt(): Promise<void> {
    const t = this.t();
    if (!t) return;
    if (!t.builtIn && !(await this.save())) return;
    this.router.navigate(['/'], { queryParams: { tactic: t.id } });
  }

  protected async remove(): Promise<void> {
    const t = this.t();
    if (!t || !confirm(`¿Eliminar "${t.name}"?`)) return;
    try {
      await this.data.deleteTactic(t.id);
      this.router.navigateByUrl('/tacticas');
    } catch (e) {
      this.flash(errMsg(e));
    }
  }

  private flash(text: string): void {
    this.toast.set(text);
    setTimeout(() => this.toast() === text && this.toast.set(null), 2600);
  }
}
