export const BOARD_SIZE = 13;
export const SANSHIBO_MOVES = 8; // 1手目〜8手目まで三子棒フェーズ
export const DEFAULT_KOMI = 6.5;

export type Color = 'black' | 'white';
export type CellValue = Color | null;
export type Board = CellValue[][];
export type Orientation = 'horizontal' | 'vertical';
export type GameMode = 'cpu' | 'pvp';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type HandicapCount = 0 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface Point {
  r: number;
  c: number;
}

export interface Rod {
  id: number;
  color: Color;
  r: number; // center row
  c: number; // center col
  orientation: Orientation;
}

export interface LastMove {
  type: 'rod' | 'stone' | 'pass';
  color: Color;
  r?: number;
  c?: number;
  orientation?: Orientation;
  capturedPoints?: Point[];
  capturedCount?: number;
  moveNumber: number;
}

export interface StateSnapshot {
  board: Board;
  rods: Rod[];
  turn: Color;
  moveNumber: number;
  captures: { black: number; white: number };
  consecutivePasses: number;
  koHash: string | null;
  lastMove: LastMove | null;
  nextRodId: number;
  rodCounts: { black: number; white: number }; // how many rods each player has played
}

export interface GameState {
  board: Board;
  rods: Rod[];
  turn: Color;
  moveNumber: number; // moves played so far (0 before move 1)
  captures: { black: number; white: number };
  consecutivePasses: number;
  koHash: string | null;
  lastMove: LastMove | null;
  nextRodId: number;
  rodCounts: { black: number; white: number };
  handicap: HandicapCount;
  komi: number;
  phase: 'playing' | 'ended';
  history: StateSnapshot[];
}

export type InvalidReason =
  | 'game_ended'
  | 'out_of_bounds'
  | 'occupied'
  | 'suicide'
  | 'ko';

export interface MoveValidation {
  valid: boolean;
  reason?: InvalidReason;
  points: Point[];
  isRod: boolean;
  orientation?: Orientation;
  capturedPoints?: Point[];
  resultingBoard?: Board;
  resultingHash?: string;
}

export interface TerritoryResult {
  blackTerritory: number;
  whiteTerritory: number;
  dameCount: number;
  territoryMap: ('black' | 'white' | 'dame' | null)[][];
  deadMap: boolean[][];
  deadBlackCount: number;
  deadWhiteCount: number;
  blackCaptures: number;
  whiteCaptures: number;
  komi: number;
  blackTotal: number;
  whiteTotal: number;
  winner: 'black' | 'white' | 'draw';
  margin: number;
}

// 13路盤の座標ラベル（Iは囲碁の慣例でスキップ）
export const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N'];

// 13路盤の星（9点）
export const STAR_POINTS: Point[] = [
  { r: 3, c: 3 },
  { r: 3, c: 6 },
  { r: 3, c: 9 },
  { r: 6, c: 3 },
  { r: 6, c: 6 },
  { r: 6, c: 9 },
  { r: 9, c: 3 },
  { r: 9, c: 6 },
  { r: 9, c: 9 },
];

// 13路盤の標準置き碁配置
export const HANDICAP_POINTS: Record<HandicapCount, Point[]> = {
  0: [],
  2: [
    { r: 3, c: 9 },
    { r: 9, c: 3 },
  ],
  3: [
    { r: 3, c: 9 },
    { r: 9, c: 3 },
    { r: 9, c: 9 },
  ],
  4: [
    { r: 3, c: 3 },
    { r: 3, c: 9 },
    { r: 9, c: 3 },
    { r: 9, c: 9 },
  ],
  5: [
    { r: 3, c: 3 },
    { r: 3, c: 9 },
    { r: 9, c: 3 },
    { r: 9, c: 9 },
    { r: 6, c: 6 },
  ],
  6: [
    { r: 3, c: 3 },
    { r: 3, c: 9 },
    { r: 6, c: 3 },
    { r: 6, c: 9 },
    { r: 9, c: 3 },
    { r: 9, c: 9 },
  ],
  7: [
    { r: 3, c: 3 },
    { r: 3, c: 9 },
    { r: 6, c: 3 },
    { r: 6, c: 9 },
    { r: 9, c: 3 },
    { r: 9, c: 9 },
    { r: 6, c: 6 },
  ],
  8: [
    { r: 3, c: 3 },
    { r: 3, c: 6 },
    { r: 3, c: 9 },
    { r: 6, c: 3 },
    { r: 6, c: 9 },
    { r: 9, c: 3 },
    { r: 9, c: 6 },
    { r: 9, c: 9 },
  ],
  9: [
    { r: 3, c: 3 },
    { r: 3, c: 6 },
    { r: 3, c: 9 },
    { r: 6, c: 3 },
    { r: 6, c: 6 },
    { r: 6, c: 9 },
    { r: 9, c: 3 },
    { r: 9, c: 6 },
    { r: 9, c: 9 },
  ],
};

export const HANDICAP_OPTIONS: { value: HandicapCount; label: string }[] = [
  { value: 0, label: '互先（コミ6.5目）' },
  { value: 2, label: '2子局（コミなし）' },
  { value: 3, label: '3子局（コミなし）' },
  { value: 4, label: '4子局（コミなし）' },
  { value: 5, label: '5子局（コミなし）' },
  { value: 6, label: '6子局（コミなし）' },
  { value: 7, label: '7子局（コミなし）' },
  { value: 8, label: '8子局（コミなし）' },
  { value: 9, label: '9子局（コミなし）' },
];

export const INVALID_REASON_MESSAGES: Record<InvalidReason, string> = {
  game_ended: '終局しています',
  out_of_bounds: '三子棒が盤外にはみ出すため置けません',
  occupied: 'すでに駒が置かれている交点と重なっています',
  suicide: '自殺手（呼吸点がなくなる手）は打てません',
  ko: 'コウ（同形反復）のためすぐには打てません',
};

export function oppositeColor(color: Color): Color {
  return color === 'black' ? 'white' : 'black';
}

export function formatCoord(r: number, c: number): string {
  return `${COL_LABELS[c]}${BOARD_SIZE - r}`;
}
