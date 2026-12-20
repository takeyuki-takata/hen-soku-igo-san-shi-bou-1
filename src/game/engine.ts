import {
  BOARD_SIZE,
  Board,
  Color,
  DEFAULT_KOMI,
  GameState,
  HANDICAP_POINTS,
  HandicapCount,
  MoveValidation,
  Orientation,
  Point,
  Rod,
  SANSHIBO_MOVES,
  StateSnapshot,
  oppositeColor,
} from './types';

export const DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export function createEmptyBoard(): Board {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null),
  );
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.slice());
}

export function isInBounds(r: number, c: number): boolean {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function boardToHash(board: Board): string {
  let out = '';
  for (let r = 0; r < BOARD_SIZE; r++) {
    const row = board[r];
    for (let c = 0; c < BOARD_SIZE; c++) {
      const v = row[c];
      out += v === 'black' ? '1' : v === 'white' ? '2' : '0';
    }
  }
  return out;
}

export function isSanshiboMove(moveNumber: number): boolean {
  return moveNumber < SANSHIBO_MOVES;
}

export function getRodOrientation(color: Color): Orientation {
  // 黒は横向き、白は縦向き
  return color === 'black' ? 'horizontal' : 'vertical';
}

export function getPlacementPoints(
  r: number,
  c: number,
  color: Color,
  isRod: boolean,
): Point[] {
  if (!isRod) {
    return [{ r, c }];
  }
  if (color === 'black') {
    return [
      { r, c: c - 1 },
      { r, c },
      { r, c: c + 1 },
    ];
  }
  return [
    { r: r - 1, c },
    { r, c },
    { r: r + 1, c },
  ];
}

export interface GroupInfo {
  color: Color;
  stones: Point[];
  liberties: Point[];
  libertyCount: number;
}

export function getGroup(board: Board, startR: number, startC: number): GroupInfo | null {
  if (!isInBounds(startR, startC)) return null;
  const color = board[startR][startC];
  if (!color) return null;

  const visited = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
  const libSeen = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
  const stones: Point[] = [];
  const liberties: Point[] = [];
  const stack: Point[] = [{ r: startR, c: startC }];
  visited[startR * BOARD_SIZE + startC] = 1;

  while (stack.length > 0) {
    const cur = stack.pop()!;
    stones.push(cur);

    for (let i = 0; i < 4; i++) {
      const nr = cur.r + DIRS[i][0];
      const nc = cur.c + DIRS[i][1];
      if (!isInBounds(nr, nc)) continue;
      const idx = nr * BOARD_SIZE + nc;
      const cell = board[nr][nc];
      if (cell === null) {
        if (!libSeen[idx]) {
          libSeen[idx] = 1;
          liberties.push({ r: nr, c: nc });
        }
      } else if (cell === color && !visited[idx]) {
        visited[idx] = 1;
        stack.push({ r: nr, c: nc });
      }
    }
  }

  return {
    color,
    stones,
    liberties,
    libertyCount: liberties.length,
  };
}

export function getAllGroups(board: Board): GroupInfo[] {
  const seen = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
  const groups: GroupInfo[] = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      if (board[r][c] && !seen[idx]) {
        const g = getGroup(board, r, c);
        if (g) {
          for (const s of g.stones) {
            seen[s.r * BOARD_SIZE + s.c] = 1;
          }
          groups.push(g);
        }
      }
    }
  }
  return groups;
}

export function createInitialGameState(handicap: HandicapCount = 0): GameState {
  const board = createEmptyBoard();
  const points = HANDICAP_POINTS[handicap] ?? [];
  for (const pt of points) {
    board[pt.r][pt.c] = 'black';
  }
  const isHandicap = handicap >= 2;
  return {
    board,
    rods: [],
    turn: isHandicap ? 'white' : 'black',
    moveNumber: 0,
    captures: { black: 0, white: 0 },
    consecutivePasses: 0,
    koHash: null,
    lastMove: null,
    nextRodId: 1,
    rodCounts: { black: 0, white: 0 },
    handicap,
    komi: isHandicap ? 0 : DEFAULT_KOMI,
    phase: 'playing',
    history: [],
  };
}

function createSnapshot(state: GameState): StateSnapshot {
  return {
    board: cloneBoard(state.board),
    rods: state.rods.map((rod) => ({ ...rod })),
    turn: state.turn,
    moveNumber: state.moveNumber,
    captures: { ...state.captures },
    consecutivePasses: state.consecutivePasses,
    koHash: state.koHash,
    lastMove: state.lastMove
      ? {
          ...state.lastMove,
          capturedPoints: state.lastMove.capturedPoints?.map((p) => ({ ...p })),
        }
      : null,
    nextRodId: state.nextRodId,
    rodCounts: { ...state.rodCounts },
  };
}

export function validateMove(state: GameState, r: number, c: number): MoveValidation {
  const isRod = isSanshiboMove(state.moveNumber);
  const orientation = isRod ? getRodOrientation(state.turn) : undefined;
  const points = getPlacementPoints(r, c, state.turn, isRod);

  if (state.phase !== 'playing') {
    return { valid: false, reason: 'game_ended', points, isRod, orientation };
  }

  for (const pt of points) {
    if (!isInBounds(pt.r, pt.c)) {
      return { valid: false, reason: 'out_of_bounds', points, isRod, orientation };
    }
  }

  for (const pt of points) {
    if (state.board[pt.r][pt.c] !== null) {
      return { valid: false, reason: 'occupied', points, isRod, orientation };
    }
  }

  const nextBoard = cloneBoard(state.board);
  const color = state.turn;
  const opp = oppositeColor(color);

  for (const pt of points) {
    nextBoard[pt.r][pt.c] = color;
  }

  // 隣接する相手の呼吸点0の連を取り除く（三子棒は3子連結なので同時に除去される）
  const checkedOpp = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
  const capturedPoints: Point[] = [];

  for (const pt of points) {
    for (let i = 0; i < 4; i++) {
      const nr = pt.r + DIRS[i][0];
      const nc = pt.c + DIRS[i][1];
      if (!isInBounds(nr, nc)) continue;
      if (nextBoard[nr][nc] !== opp) continue;
      const idx = nr * BOARD_SIZE + nc;
      if (checkedOpp[idx]) continue;

      const group = getGroup(nextBoard, nr, nc);
      if (!group) continue;
      for (const s of group.stones) {
        checkedOpp[s.r * BOARD_SIZE + s.c] = 1;
      }
      if (group.libertyCount === 0) {
        for (const s of group.stones) {
          nextBoard[s.r][s.c] = null;
          capturedPoints.push(s);
        }
      }
    }
  }

  // 自殺手チェック（三子棒の3点は必ず互いに隣接し1つの連になる）
  const selfGroup = getGroup(nextBoard, r, c);
  if (!selfGroup || selfGroup.libertyCount === 0) {
    return { valid: false, reason: 'suicide', points, isRod, orientation };
  }

  // コウ（同形反復）チェック
  const resultingHash = boardToHash(nextBoard);
  if (state.koHash !== null && resultingHash === state.koHash) {
    return { valid: false, reason: 'ko', points, isRod, orientation };
  }

  return {
    valid: true,
    points,
    isRod,
    orientation,
    capturedPoints,
    resultingBoard: nextBoard,
    resultingHash,
  };
}

export function applyMove(
  state: GameState,
  r: number,
  c: number,
): { state: GameState; capturedCount: number; isRod: boolean; capturedPoints: Point[] } | null {
  const validation = validateMove(state, r, c);
  if (!validation.valid || !validation.resultingBoard) {
    return null;
  }

  const prevHash = boardToHash(state.board);
  const snapshot = createSnapshot(state);
  const capturedPoints = validation.capturedPoints ?? [];
  const capturedSet = new Set(capturedPoints.map((p) => p.r * BOARD_SIZE + p.c));

  // 取られた石に含まれる三子棒を盤上から除去
  const survivingRods = state.rods.filter((rod) => {
    const pts = getPlacementPoints(rod.r, rod.c, rod.color, true);
    return !pts.some((p) => capturedSet.has(p.r * BOARD_SIZE + p.c));
  });

  let nextRodId = state.nextRodId;
  const nextRodCounts = { ...state.rodCounts };
  if (validation.isRod && validation.orientation) {
    survivingRods.push({
      id: nextRodId++,
      color: state.turn,
      r,
      c,
      orientation: validation.orientation,
    });
    nextRodCounts[state.turn] += 1;
  }

  const nextCaptures = { ...state.captures };
  if (capturedPoints.length > 0) {
    nextCaptures[state.turn] += capturedPoints.length;
  }

  const nextMoveNumber = state.moveNumber + 1;
  const nextState: GameState = {
    ...state,
    board: validation.resultingBoard,
    rods: survivingRods,
    turn: oppositeColor(state.turn),
    moveNumber: nextMoveNumber,
    captures: nextCaptures,
    consecutivePasses: 0,
    // 石を取った直後のみ直前盤面をコウ禁形に設定
    koHash: capturedPoints.length > 0 ? prevHash : null,
    lastMove: {
      type: validation.isRod ? 'rod' : 'stone',
      color: state.turn,
      r,
      c,
      orientation: validation.orientation,
      capturedPoints,
      capturedCount: capturedPoints.length,
      moveNumber: nextMoveNumber,
    },
    nextRodId,
    rodCounts: nextRodCounts,
    history: [...state.history, snapshot],
  };

  return {
    state: nextState,
    capturedCount: capturedPoints.length,
    isRod: validation.isRod,
    capturedPoints,
  };
}

export function applyPass(state: GameState): GameState {
  if (state.phase !== 'playing') return state;
  const snapshot = createSnapshot(state);
  const nextConsecutive = state.consecutivePasses + 1;
  const nextMoveNumber = state.moveNumber + 1;

  return {
    ...state,
    turn: oppositeColor(state.turn),
    moveNumber: nextMoveNumber,
    consecutivePasses: nextConsecutive,
    koHash: null,
    lastMove: {
      type: 'pass',
      color: state.turn,
      moveNumber: nextMoveNumber,
    },
    phase: nextConsecutive >= 2 ? 'ended' : 'playing',
    history: [...state.history, snapshot],
  };
}

export function undoPlies(state: GameState, plies: number): GameState {
  if (plies <= 0 || state.history.length === 0) return state;
  const steps = Math.min(plies, state.history.length);
  const targetIndex = state.history.length - steps;
  const snap = state.history[targetIndex];
  return {
    ...state,
    board: cloneBoard(snap.board),
    rods: snap.rods.map((rod) => ({ ...rod })),
    turn: snap.turn,
    moveNumber: snap.moveNumber,
    captures: { ...snap.captures },
    consecutivePasses: snap.consecutivePasses,
    koHash: snap.koHash,
    lastMove: snap.lastMove
      ? {
          ...snap.lastMove,
          capturedPoints: snap.lastMove.capturedPoints?.map((p) => ({ ...p })),
        }
      : null,
    nextRodId: snap.nextRodId,
    rodCounts: { ...snap.rodCounts },
    phase: 'playing',
    history: state.history.slice(0, targetIndex),
  };
}

export function getAllValidMoves(state: GameState): Point[] {
  const moves: Point[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (validateMove(state, r, c).valid) {
        moves.push({ r, c });
      }
    }
  }
  return moves;
}

export function isRodAlive(rod: Rod, board: Board): boolean {
  const pts = getPlacementPoints(rod.r, rod.c, rod.color, true);
  return pts.every((p) => isInBounds(p.r, p.c) && board[p.r][p.c] === rod.color);
}
