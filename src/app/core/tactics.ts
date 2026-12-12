import { FORMATIONS } from './formations';
import { Shape, Tactic } from './models';

interface BuiltIn {
  id: string;
  name: string;
  emoji: string;
  summary: string;
  notes: string;
  /** formación preferida por formato (si no existe, la primera del formato) */
  prefer: Record<number, string>;
  shapes: Shape[];
}

const run = (x1: number, y1: number, x2: number, y2: number): Shape => ({ type: 'run', x1, y1, x2, y2 });
const pass = (x1: number, y1: number, x2: number, y2: number): Shape => ({ type: 'pass', x1, y1, x2, y2 });
const zone = (x1: number, y1: number, x2: number, y2: number): Shape => ({ type: 'zone', x1, y1, x2, y2 });

const BUILT_IN: BuiltIn[] = [
  {
    id: 'presion-alta',
    name: 'Presión alta',
    emoji: '🔥',
    summary: 'Recuperar la pelota cerca del arco rival',
    notes:
      '• Los delanteros presionan al que tiene la pelota apenas la pierden.\n• Los medios suben y cierran los pases cortos.\n• La defensa juega adelantada: cuidado con los pelotazos a la espalda.\n• Ideal cuando el rival sale jugando desde atrás.',
    prefer: { 5: '1-2-1', 6: '2-1-2', 7: '2-3-1', 8: '2-3-2', 9: '3-3-2', 11: '4-3-3' },
    shapes: [zone(18, 4, 82, 26), run(35, 32, 30, 14), run(65, 32, 70, 14), run(50, 50, 50, 31), run(25, 58, 28, 41), run(75, 58, 72, 41)],
  },
  {
    id: 'contraataque',
    name: 'Contraataque',
    emoji: '⚡',
    summary: 'Defender juntos y salir rápido al espacio',
    notes:
      '• Esperar en campo propio, compactos.\n• Al recuperar: primer pase largo o hacia el más rápido.\n• Los extremos/delanteros corren al espacio apenas recuperamos.\n• Pocos toques: llegar al arco en 3 o 4 pases.',
    prefer: { 5: '2-1-1', 6: '3-1-1', 7: '3-2-1', 8: '3-3-1', 9: '4-3-1', 11: '5-3-2' },
    shapes: [zone(15, 55, 85, 86), pass(50, 78, 78, 26), run(80, 52, 85, 18), run(20, 52, 30, 22)],
  },
  {
    id: 'posesion',
    name: 'Posesión',
    emoji: '🎯',
    summary: 'Pases cortos y paciencia',
    notes:
      '• Formar triángulos: siempre dos opciones de pase cerca.\n• El arquero también juega con los pies.\n• Si no hay espacio, volver atrás y cambiar de lado.\n• Desgasta al rival: sirve cuando vamos ganando.',
    prefer: { 5: '1-2-1', 6: '1-3-1', 7: '2-3-1', 8: '2-4-1', 9: '3-4-1', 11: '4-3-3' },
    shapes: [pass(30, 66, 50, 52), pass(50, 52, 70, 66), pass(50, 52, 35, 36), pass(35, 36, 65, 36), pass(65, 36, 50, 22)],
  },
  {
    id: 'bloque-bajo',
    name: 'Bloque bajo',
    emoji: '🧱',
    summary: 'Cerrar el arco y aguantar',
    notes:
      '• Todos detrás de la pelota, líneas juntas.\n• Los delanteros bajan a ayudar en el medio.\n• No salir a presionar solo: mejor cerrar espacios.\n• Útil para cuidar un resultado o contra un rival superior.',
    prefer: { 5: '3-1', 6: '3-1-1', 7: '3-2-1', 8: '3-3-1', 9: '4-3-1', 11: '5-3-2' },
    shapes: [zone(12, 58, 88, 96), run(35, 30, 35, 54), run(65, 30, 65, 54)],
  },
  {
    id: 'bandas',
    name: 'Juego por bandas',
    emoji: '↔️',
    summary: 'Abrir la cancha y centrar',
    notes:
      '• Los de afuera bien abiertos, pegados a la línea.\n• Los laterales pasan al ataque (desdoblamiento).\n• Centro al área: un delantero al primer palo y otro al segundo.\n• Funciona en canchas anchas.',
    prefer: { 5: '2-2', 6: '2-2-1', 7: '2-3-1', 8: '3-2-2', 9: '3-4-1', 11: '4-4-2' },
    shapes: [run(15, 66, 10, 22), run(85, 66, 90, 22), pass(50, 56, 12, 36), pass(10, 22, 46, 12), run(50, 30, 44, 14)],
  },
  {
    id: 'rotacion',
    name: 'Rotaciones',
    emoji: '🔄',
    summary: 'Todos atacan y todos defienden (ideal fútbol 5)',
    notes:
      '• Después de pasar, moverse a otra posición.\n• Si alguien sube, otro ocupa su lugar atrás.\n• Mareamos a la marca con movimientos constantes.\n• Requiere hablar mucho dentro de la cancha.',
    prefer: { 5: '2-2', 6: '2-1-2', 7: '2-2-2', 8: '2-3-2', 9: '3-2-3', 11: '4-4-2' },
    shapes: [run(30, 62, 68, 62), run(70, 62, 70, 37), run(70, 35, 32, 35), run(30, 35, 30, 60)],
  },
];

/** Tácticas sugeridas adaptadas al formato elegido */
export function suggestedTactics(format: number): Tactic[] {
  return BUILT_IN.map((b) => {
    const list = FORMATIONS[format];
    const formation = list.includes(b.prefer[format]) ? b.prefer[format] : list[0];
    return {
      id: 'sug:' + b.id,
      name: b.name,
      format,
      formation,
      notes: b.notes,
      shapes: b.shapes,
      builtIn: true,
      emoji: b.emoji,
      summary: b.summary,
    };
  });
}

export const SHAPE_COLORS = ['#ffd60a', '#ffffff', '#ff4d6d', '#4cc9f0'];
