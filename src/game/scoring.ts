import { DIRS, getAllGroups, getGroup, isInBounds } from './engine';
import {
  BOARD_SIZE,
  Board,
  Color,
  GameState,
  Point,
  TerritoryResult,
  oppositeColor,
} from './types';

/**
 * 簡易勢力マップ（Bouzy風拡散）
 * 正値 = 黒勢力、負値 = 白勢力
 */
export function computeInfluenceMap(
  board: Board,
  deadMap?: boolean[][],
  iterations = 7,
): number[][] {
  let field: number[][] = Array.from({ length: BOARD_SIZE }, (_, r) =>
    Array.from({ length: BOARD_SIZE }, (_, c) => {
      if (deadMap && deadMap[r][c]) return 0;
      const v = board[r][c];
      return v === 'black' ? 64 : v === 'white' ? -64 : 0;
    }),
  );

  for (let iter = 0; iter < iterations; iter++) {
    const next: number[][] = Array.from({ length: BOARD_SIZE }, () =>
      Array.from({ length: BOARD_SIZE }, () => 0),
    );
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const aliveColor = deadMap && deadMap[r][c] ? null : board[r][c];
        if (aliveColor === 'black') {
          next[r][c] = 64;
          continue;
        }
        if (aliveColor === 'white') {
          next[r][c] = -64;
          continue;
        }
        let sum = field[r][c] * 2;
        let weight = 2;
        for (let i = 0; i < 4; i++) {
          const nr = r + DIRS[i][0];
          const nc = c + DIRS[i][1];
          if (isInBounds(nr, nc)) {
            sum += field[nr][nc];
            weight += 1;
          }
        }
        next[r][c] = sum / weight;
      }
    }
    field = next;
  }

  return field;
}

function createFalseMap(): boolean[][] {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => false),
  );
}

/**
 * 終局時の自動死に石判定
 * - 呼吸点が1つのアタリ状態の孤立石
 * - 相手の強い勢力圏に完全に囲まれた小さな石群・三子棒
 */
export function estimateDeadStones(board: Board): boolean[][] {
  const deadMap = createFalseMap();
  const baseInfluence = computeInfluenceMap(board, undefined, 8);
  const groups = getAllGroups(board);

  // 空き領域ごとに接する色を集計するための補助
  const getLibertyEnclosureInfo = (stones: Point[], color: Color) => {
    const opp = oppositeColor(color);
    const stoneSet = new Set(stones.map((p) => p.r * BOARD_SIZE + p.c));
    const visitedEmpty = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
    let totalInfluence = 0;
    let infCount = 0;
    let touchesStrongFriendly = false;
    let oppBorderCount = 0;
    let friendlyBorderCount = 0;
    let localEyeCount = 0;

    // 石の周囲2マス以内の勢力を確認
    for (const s of stones) {
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = s.r + dr;
          const nc = s.c + dc;
          if (!isInBounds(nr, nc)) continue;
          if (Math.abs(dr) + Math.abs(dc) > 3) continue;
          if (stoneSet.has(nr * BOARD_SIZE + nc)) continue;
          const val = baseInfluence[nr][nc];
          totalInfluence += color === 'black' ? val : -val;
          infCount++;
          if (Math.abs(dr) + Math.abs(dc) === 1) {
            if (board[nr][nc] === opp) oppBorderCount++;
            if (board[nr][nc] === color) friendlyBorderCount++;
          }
        }
      }
    }

    // 呼吸点に連なる空領域をチェック
    for (const s of stones) {
      for (let i = 0; i < 4; i++) {
        const nr = s.r + DIRS[i][0];
        const nc = s.c + DIRS[i][1];
        if (!isInBounds(nr, nc)) continue;
        if (board[nr][nc] !== null) continue;
        const idx = nr * BOARD_SIZE + nc;
        if (visitedEmpty[idx]) continue;

        const q: Point[] = [{ r: nr, c: nc }];
        visitedEmpty[idx] = 1;
        let areaSize = 0;
        let touchesOpp = false;
        let touchesOtherFriendly = false;

        while (q.length > 0) {
          const cur = q.pop()!;
          areaSize++;
          if (areaSize > 28) {
            // 広い領域に出ている場合は囲まれていない可能性が高い
            break;
          }
          for (let d = 0; d < 4; d++) {
            const ar = cur.r + DIRS[d][0];
            const ac = cur.c + DIRS[d][1];
            if (!isInBounds(ar, ac)) continue;
            const av = board[ar][ac];
            if (av === null) {
              const aidx = ar * BOARD_SIZE + ac;
              if (!visitedEmpty[aidx]) {
                visitedEmpty[aidx] = 1;
                q.push({ r: ar, c: ac });
              }
            } else if (av === opp) {
              touchesOpp = true;
            } else if (!stoneSet.has(ar * BOARD_SIZE + ac)) {
              touchesOtherFriendly = true;
            }
          }
        }

        if (!touchesOpp && areaSize <= 4) {
          localEyeCount++;
        }
        if (touchesOtherFriendly && !touchesOpp) {
          touchesStrongFriendly = true;
        }
      }
    }

    return {
      avgFriendlyInfluence: infCount > 0 ? totalInfluence / infCount : 0,
      touchesStrongFriendly,
      oppBorderCount,
      friendlyBorderCount,
      localEyeCount,
    };
  };

  // パス1: 明確な死に石を判定
  for (const g of groups) {
    const info = getLibertyEnclosureInfo(g.stones, g.color);

    // 呼吸点1（アタリ放置）かつ目が2つない小〜中グループ
    if (g.libertyCount === 1 && info.localEyeCount < 2 && g.stones.length <= 8) {
      if (info.avgFriendlyInfluence < 6) {
        for (const s of g.stones) deadMap[s.r][s.c] = true;
        continue;
      }
    }

    // 小さな石群（1〜5子、孤立した三子棒を含む）が完全に相手勢力に包囲されている場合
    if (
      g.stones.length <= 5 &&
      info.localEyeCount < 2 &&
      !info.touchesStrongFriendly
    ) {
      if (info.avgFriendlyInfluence < -14) {
        for (const s of g.stones) deadMap[s.r][s.c] = true;
        continue;
      }
      if (g.libertyCount <= 2 && info.avgFriendlyInfluence < -6) {
        for (const s of g.stones) deadMap[s.r][s.c] = true;
        continue;
      }
    }

    // やや大きめ（6〜10子）でも完全に相手地の中でダメが乏しい場合
    if (
      g.stones.length <= 10 &&
      info.localEyeCount < 2 &&
      g.libertyCount <= 2 &&
      info.avgFriendlyInfluence < -22
    ) {
      for (const s of g.stones) deadMap[s.r][s.c] = true;
    }
  }

  // パス2: 互いの盤上の石がほとんど残っていない極端なケースを避ける安全弁
  let aliveBlack = 0;
  let aliveWhite = 0;
  let totalBlack = 0;
  let totalWhite = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] === 'black') {
        totalBlack++;
        if (!deadMap[r][c]) aliveBlack++;
      } else if (board[r][c] === 'white') {
        totalWhite++;
        if (!deadMap[r][c]) aliveWhite++;
      }
    }
  }
  // 初期から一方が全滅しているわけでなければ両者1石以上を残す
  if (totalBlack > 0 && aliveBlack === 0) {
    return createFalseMap();
  }
  if (totalWhite > 0 && aliveWhite === 0) {
    return createFalseMap();
  }

  return deadMap;
}

/**
 * 日本ルールで地・アゲハマ・コミを計算する
 */
export function calculateScore(
  state: GameState,
  deadMapOverride?: boolean[][],
): TerritoryResult {
  const deadMap = deadMapOverride ?? estimateDeadStones(state.board);
  const territoryMap: ('black' | 'white' | 'dame' | null)[][] = Array.from(
    { length: BOARD_SIZE },
    () => Array.from({ length: BOARD_SIZE }, () => null),
  );

  // 死に石をカウント（盤上の死に石は相手のアゲハマに加算）
  let deadBlackCount = 0;
  let deadWhiteCount = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (deadMap[r][c]) {
        if (state.board[r][c] === 'black') deadBlackCount++;
        if (state.board[r][c] === 'white') deadWhiteCount++;
      }
    }
  }

  // 空き点＋死に石の領域をフラッドフィルで判定
  const visited = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
  let blackTerritory = 0;
  let whiteTerritory = 0;
  let dameCount = 0;

  // 盤上に生きている石がまったくない場合
  let anyAliveBlack = false;
  let anyAliveWhite = false;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!deadMap[r][c]) {
        if (state.board[r][c] === 'black') anyAliveBlack = true;
        if (state.board[r][c] === 'white') anyAliveWhite = true;
      }
    }
  }

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      const isOccupiedAlive = state.board[r][c] !== null && !deadMap[r][c];
      if (isOccupiedAlive || visited[idx]) continue;

      const region: Point[] = [];
      const stack: Point[] = [{ r, c }];
      visited[idx] = 1;
      let touchesBlack = false;
      let touchesWhite = false;

      while (stack.length > 0) {
        const cur = stack.pop()!;
        region.push(cur);

        for (let i = 0; i < 4; i++) {
          const nr = cur.r + DIRS[i][0];
          const nc = cur.c + DIRS[i][1];
          if (!isInBounds(nr, nc)) continue;
          const nidx = nr * BOARD_SIZE + nc;
          const aliveColor = deadMap[nr][nc] ? null : state.board[nr][nc];
          if (aliveColor === 'black') {
            touchesBlack = true;
          } else if (aliveColor === 'white') {
            touchesWhite = true;
          } else if (!visited[nidx]) {
            visited[nidx] = 1;
            stack.push({ r: nr, c: nc });
          }
        }
      }

      if (touchesBlack && !touchesWhite && anyAliveBlack) {
        for (const p of region) {
          territoryMap[p.r][p.c] = 'black';
          if (state.board[p.r][p.c] === null) blackTerritory++;
        }
      } else if (touchesWhite && !touchesBlack && anyAliveWhite) {
        for (const p of region) {
          territoryMap[p.r][p.c] = 'white';
          if (state.board[p.r][p.c] === null) whiteTerritory++;
        }
      } else {
        for (const p of region) {
          territoryMap[p.r][p.c] = 'dame';
          if (state.board[p.r][p.c] === null) dameCount++;
        }
      }
    }
  }

  const blackCaptures = state.captures.black + deadWhiteCount;
  const whiteCaptures = state.captures.white + deadBlackCount;
  const blackTotal = blackTerritory + blackCaptures;
  const whiteTotal = whiteTerritory + whiteCaptures + state.komi;

  let winner: 'black' | 'white' | 'draw' = 'draw';
  const diff = blackTotal - whiteTotal;
  if (diff > 0.01) winner = 'black';
  else if (diff < -0.01) winner = 'white';

  return {
    blackTerritory,
    whiteTerritory,
    dameCount,
    territoryMap,
    deadMap,
    deadBlackCount,
    deadWhiteCount,
    blackCaptures,
    whiteCaptures,
    komi: state.komi,
    blackTotal,
    whiteTotal,
    winner,
    margin: Math.abs(diff),
  };
}

/**
 * 指定座標の石の連全体の生死フラグをトグル（終局後の手動微調整用）
 */
export function toggleGroupDead(
  board: Board,
  deadMap: boolean[][],
  r: number,
  c: number,
): boolean[][] {
  const group = getGroup(board, r, c);
  if (!group) return deadMap;
  const next = deadMap.map((row) => row.slice());
  const nextVal = !deadMap[r][c];
  for (const s of group.stones) {
    next[s.r][s.c] = nextVal;
  }
  return next;
}
