import { FORMATIONS } from './formations';
import { KIT_PRESETS, Kit, Lineup, Player, Team } from './models';
import { shuffle } from './utils';

export function makeTeam(name: string, kit: Kit, format: number, formation?: string): Team {
  return {
    name,
    kit: { ...kit },
    formation: formation ?? FORMATIONS[format][0],
    slots: Array(format).fill(null),
    bench: [],
  };
}

export function newLineup(): Lineup {
  return {
    id: null,
    title: '',
    date: '',
    place: '',
    format: 7,
    display: 'kit',
    teams: [makeTeam('Mi equipo', KIT_PRESETS[0], 7)],
    snap: {},
  };
}

/** Reparte jugadores al azar: arqueros al arco primero, el resto a la cancha y sobrantes a la banca */
export function fillRandom(l: Lineup, players: Player[]): void {
  const n = l.teams.length;
  const gks = shuffle(players.filter((p) => p.position === 'POR'));
  const rest = players.filter((p) => p.position !== 'POR');
  for (const t of l.teams) {
    t.slots = Array(l.format).fill(null);
    t.bench = [];
  }
  l.teams.forEach((t) => (t.slots[0] = gks.shift()?.id ?? null));
  const pool = shuffle([...rest, ...gks]);
  let i = 0;
  for (let s = 1; s < l.format; s++) {
    for (let t = 0; t < n; t++) {
      if (i < pool.length) l.teams[t].slots[s] = pool[i++].id;
    }
  }
  for (const t of l.teams) if (!t.slots[0] && i < pool.length) t.slots[0] = pool[i++].id;
  let t = 0;
  while (i < pool.length) {
    l.teams[t % n].bench.push(pool[i++].id);
    t++;
  }
}
