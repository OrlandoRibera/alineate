export const FORMATS = [5, 6, 7, 8, 9, 11];

export const FORMATIONS: Record<number, string[]> = {
  5: ['2-2', '1-2-1', '2-1-1', '3-1'],
  6: ['2-2-1', '3-1-1', '2-1-2', '1-3-1'],
  7: ['2-3-1', '3-2-1', '3-1-2', '2-2-2'],
  8: ['3-3-1', '2-3-2', '3-2-2', '2-4-1'],
  9: ['3-3-2', '3-4-1', '4-3-1', '3-2-3'],
  11: ['4-4-2', '4-3-3', '3-5-2', '4-2-3-1', '5-3-2', '3-4-3'],
};

export interface Spot {
  x: number;
  y: number;
}

/** Posiciones en % para un equipo que ataca hacia arriba ocupando toda la cancha */
export function spots(formation: string): Spot[] {
  const rows = formation.split('-').map(Number);
  const out: Spot[] = [{ x: 50, y: 90 }];
  const back = 71;
  const front = rows.length > 3 ? 18 : 22;
  rows.forEach((count, r) => {
    const y = rows.length === 1 ? 45 : back - ((back - front) * r) / (rows.length - 1);
    for (let i = 0; i < count; i++) {
      const x = count === 1 ? 50 : 50 + ((i + 1) / (count + 1) - 0.5) * 112;
      out.push({ x, y });
    }
  });
  return out;
}

/** Ajusta posiciones según cantidad de equipos: el equipo 0 abajo, el 1 arriba y espejado */
export function placed(formation: string, team: number, teamCount: number, custom?: Spot[] | null): Spot[] {
  const base = spots(formation);
  const s = custom && custom.length === base.length ? custom : base;
  return s.map((p) => mapSpot(p, team, teamCount));
}

/** Lleva una posición de "equipo que ataca hacia arriba en toda la cancha" a su mitad en modo A vs B */
export function mapSpot(p: Spot, team: number, teamCount: number): Spot {
  if (teamCount === 1) return p;
  return team === 0 ? { x: p.x, y: 48 + p.y / 2 } : { x: 100 - p.x, y: 52 - p.y / 2 };
}
