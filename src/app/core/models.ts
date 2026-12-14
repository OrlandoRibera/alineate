export type Pattern = 'solid' | 'stripes' | 'hoops' | 'halves' | 'sash';
export type Position = 'POR' | 'DEF' | 'MED' | 'DEL';

export interface Kit {
  primary: string;
  secondary: string;
  pattern: Pattern;
  numberColor: string;
  gk: string; // color del arquero
  image?: string | null; // foto de la camiseta subida por el usuario
  imageMode?: 'shape' | 'full'; // recortada en silueta o la foto completa
}

export type Availability = 'si' | 'duda' | 'no';

/** Trazo de una táctica, en coordenadas 0-100 de un equipo que ataca hacia arriba */
export interface Shape {
  type: 'run' | 'pass' | 'zone';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
}

/** Ficha extra en la pizarra (rival o pelota), en coordenadas 0-100 */
export interface Extra {
  kind: 'rival' | 'ball';
  x: number;
  y: number;
}

export interface XY {
  x: number;
  y: number;
}

/** Paso de una jugada animada: dónde está cada ficha y qué flechas se muestran */
export interface Frame {
  positions: XY[] | null;
  extras: Extra[];
  shapes: Shape[];
}

export interface Tactic {
  id: string;
  name: string;
  format: number;
  formation: string;
  notes: string;
  shapes: Shape[];
  /** posiciones libres de las fichas propias (null = las de la formación) */
  positions?: XY[] | null;
  extras?: Extra[];
  /** pasos siguientes de la jugada (el paso 1 son positions/extras/shapes) */
  frames?: Frame[];
  builtIn?: boolean;
  /** equipo al que pertenece */
  squad_id?: string | null;
  emoji?: string;
  summary?: string;
}

/** Copia de la táctica guardada dentro de la alineación */
export interface TacticSnap {
  name: string;
  notes: string;
  shapes: Shape[];
  positions?: XY[] | null;
  extras?: Extra[];
  team: number; // a qué equipo se aplica
}

export interface Player {
  id: string;
  name: string;
  nickname: string | null;
  number: number;
  position: Position;
  photo: string | null;
  /** cuenta del amigo que se vinculó a este jugador ("Este soy yo") */
  user_id?: string | null;
  created_at?: string;
}

/** Perfil de jugador vinculado a mi cuenta (puede estar en el plantel de otro organizador) */
export interface MyProfile {
  id: string;
  name: string;
  nickname: string | null;
  number: number;
  position: Position;
  photo: string | null;
  owner_name: string;
}

export type ExportFormat = 'post' | 'story';
export type ExportTheme = 'dark' | 'light' | 'matchday' | 'neon' | 'retro';

/** Estilo de la imagen que se comparte */
export interface Look {
  format: ExportFormat;
  theme: ExportTheme;
  logo?: string | null;
  /** rival para el afiche cuando la alineación tiene un solo equipo */
  rival?: string | null;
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
  tactic?: TacticSnap | null;
  showTactic?: boolean;
  look?: Look;
  /** partido: equipo y alineación del equipo de la que se copió */
  squad_id?: string | null;
  source?: MatchSource | null;
  shared?: boolean;
  owner_name?: string | null;
  created_at?: string;
  updated_at?: string;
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

/** De qué alineación del equipo salió la copia del partido */
export interface MatchSource {
  lineupId: string;
  name: string;
  /** updated_at de esa alineación cuando se copió */
  at: string;
}

/** Alineación con nombre guardada en un equipo ("Titular", "Sin arquero"…) */
export interface SquadLineup {
  id: string;
  name: string;
  updated_at: string;
  /** formato, formación, titulares, suplentes, táctica… (sin fecha ni lugar) */
  data: Lineup;
}

/** Equipo: plantel, camiseta, logo, alineaciones y tácticas. Se reutiliza en muchos partidos. */
export interface Squad {
  id: string;
  name: string;
  kit: Kit;
  logo: string | null;
  player_ids: string[];
  lineups: SquadLineup[];
  owner_id?: string;
  invite_code?: string | null;
  /** mi rol en este equipo */
  role?: SquadRole;
  /** nombre del dueño (si no soy yo) */
  owner_name?: string;
  /** mi jugador en el plantel (si me vinculé) */
  my_player_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type SquadRole = 'owner' | 'captain' | 'player';

export interface SquadMember {
  user_id: string;
  name: string;
  avatar: string | null;
  role: SquadRole;
  player_id: string | null;
  joined_at: string;
}

/** Lo que ve quien abre una invitación */
export interface SquadPreview {
  id: string;
  name: string;
  kit: Kit;
  logo: string | null;
  owner_name: string;
  members: number;
  role: SquadRole | null;
  players: { id: string; name: string; nickname: string | null; number: number; photo: string | null; taken: boolean; me: boolean }[];
}
