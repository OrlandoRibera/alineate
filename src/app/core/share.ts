import { formatWhen } from './when';
import { Availability, Lineup, PlayerSnap } from './models';

const MARK: Record<Availability, string> = { si: '✅', duda: '❔', no: '❌' };

/** Texto listo para pegar en WhatsApp */
export function lineupText(
  l: Lineup,
  resolve: (id: string) => PlayerSnap | null,
  availability: Record<string, Availability> = {},
  link?: string | null,
): string {
  const out: string[] = [];
  out.push(`⚽ *${l.title || 'Partido con amigos'}*`);
  const meta = [l.date ? formatWhen(l.date, 'card') : '', l.place].filter(Boolean).join(' · ');
  if (meta) out.push(meta);
  for (const t of l.teams) {
    out.push('', `*${t.name}* (${t.formation})`);
    t.slots.forEach((id, i) => {
      const p = id ? resolve(id) : null;
      if (!p) return;
      const mark = availability[id!] ? ' ' + MARK[availability[id!]] : '';
      out.push(`${i === 0 ? '🧤' : '•'} ${p.number} ${p.nickname || p.name}${mark}`);
    });
    const bench = t.bench.map((id) => ({ id, p: resolve(id) })).filter((x) => x.p);
    if (bench.length) {
      out.push(
        'Suplentes: ' +
          bench.map(({ id, p }) => `${p!.nickname || p!.name}${availability[id] ? ' ' + MARK[availability[id]] : ''}`).join(', '),
      );
    }
  }
  if (l.tactic && l.showTactic) out.push('', `📋 Táctica: ${l.tactic.name}`);
  if (link) out.push('', `¿Juegas? Confirma aquí: ${link}`);
  return out.join('\n');
}
