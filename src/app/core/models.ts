export type Pattern = 'solid' | 'stripes' | 'hoops' | 'halves' | 'sash';
export type Position = 'POR' | 'DEF' | 'MED' | 'DEL';

export interface Kit {
  primary: string;
  secondary: string;
  pattern: Pattern;
  numberColor: string;
  gk: string; // color del arquero
}

export interface Player {
  id: string;
  name: string;
  nickname: string | null;
  number: number;
  position: Position;
  photo: string | null;
  created_at?: string;
}

/** Copia mínima del jugador guardada en la alineación, para que el link siga funcionando si el perfil cambia */
export interface PlayerSnap {
  name: string;
  nickname: string | null;
  number: number;
  photo: string | null;
}

export interface Team {
  name: string;
  kit: Kit;
  formation: string;
  slots: (string | null)[]; // índice 0 = arquero
  bench: string[];
}

export interface Lineup {
  id: string | null;
  title: string;
  date: string; // datetime-local
  place: string;
  format: number; // jugadores por equipo
  display: 'kit' | 'photo';
  teams: Team[]; // 1 o 2
  snap: Record<string, PlayerSnap>;
  created_at?: string;
  expires_at?: string;
}

export const POSITIONS: { id: Position; label: string }[] = [
  { id: 'POR', label: 'Arquero' },
  { id: 'DEF', label: 'Defensa' },
  { id: 'MED', label: 'Medio' },
  { id: 'DEL', label: 'Delantero' },
];

export const PATTERNS: { id: Pattern; label: string }[] = [
  { id: 'solid', label: 'Lisa' },
  { id: 'stripes', label: 'Rayas' },
  { id: 'hoops', label: 'Franjas' },
  { id: 'halves', label: 'Mitades' },
  { id: 'sash', label: 'Banda' },
];

export const KIT_PRESETS: Kit[] = [
  { primary: '#d62828', secondary: '#ffffff', pattern: 'solid', numberColor: '#ffffff', gk: '#f9c74f' },
  { primary: '#1d4ed8', secondary: '#ffffff', pattern: 'solid', numberColor: '#ffffff', gk: '#22c55e' },
  { primary: '#ffffff', secondary: '#111827', pattern: 'stripes', numberColor: '#111827', gk: '#f97316' },
  { primary: '#facc15', secondary: '#15803d', pattern: 'sash', numberColor: '#15803d', gk: '#111827' },
  { primary: '#111827', secondary: '#ef4444', pattern: 'hoops', numberColor: '#ffffff', gk: '#a855f7' },
  { primary: '#38bdf8', secondary: '#ffffff', pattern: 'stripes', numberColor: '#0f172a', gk: '#111827' },
];
