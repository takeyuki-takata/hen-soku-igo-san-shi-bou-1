import {
  DIRS,
  applyMove,
  getAllGroups,
  getGroup,
  isInBounds,
  isSanshiboMove,
  validateMove,
} from './engine';
import { computeInfluenceMap } from './scoring';
import { runMctsSearch } from './mcts';
import {
  BOARD_SIZE,
  Board,
  Color,
  Difficulty,
  GameState,
  Point,
  oppositeColor,
} from './types';

export type AiDecision =
  | { type: 'move'; r: number; c: number }
  | { type: 'pass' };

const DIAGS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

function edgeDist(v: number): number {
  return Math.min(v, BOARD_SIZE - 1 - v);
}

/**
 * 自分の確定眼（および欠け目でなく潰してはいけない空点）判定
 */
function isFriendlyEye(board: Board, r: number, c: number, color: Color): boolean {
  if (board[r][c] !== null) return false;
  let orthCount = 0;
  let orthFriendly = 0;
  for (let i = 0; i < 4; i++) {
    const nr = r + DIRS[i][0];
    const nc = c + DIRS[i][1];
    if (!isInBounds(nr, nc)) continue;
    orthCount++;
    if (board[nr][nc] === color) orthFriendly++;
  }
  if (orthFriendly < orthCount) return false;

  const opp = oppositeColor(color);
  let diagTotal = 0;
  let diagOpp = 0;
  for (let i = 0; i < 4; i++) {
    const nr = r + DIAGS[i][0];
    const nc = c + DIAGS[i][1];
    if (!isInBounds(nr, nc)) continue;
    diagTotal++;
    if (board[nr][nc] === opp) diagOpp++;
  }
  // 隅・辺では敵の斜め石0個、中央では1個までなら本眼
  const maxAllowedOpp = diagTotal <= 2 ? 0 : 1;
  return diagOpp <= maxAllowedOpp;
}

/**
 * (r, c) を含む4つの2×2領域を調べ、団子・空き三角などの形を厳密に評価
 */
interface ShapeAnalysis {
  dangoCount: number; // 2×2が4子すべて同色（最悪形：団子）
  emptyTriangleCount: number; // 2×2が同色3子＋空1（愚形：空き三角）
  forcedTriangleCount: number; // 相手石と近接してやむを得ない形
  kosumiCount: number; // 2×2が対角2子（好形：コスミ）
  crossCutCount: number; // 2×2が互い違い（キリ）
  solidWallContact: number; // 自分の石と直線で2子以上密着し重くなっている数
}

function analyzeLocalShape(
  beforeBoard: Board,
  afterBoard: Board,
  r: number,
  c: number,
  color: Color,
  hasUrgentTactics: boolean,
): ShapeAnalysis {
  const opp = oppositeColor(color);
  let dangoCount = 0;
  let emptyTriangleCount = 0;
  let forcedTriangleCount = 0;
  let kosumiCount = 0;
  let crossCutCount = 0;
  let solidWallContact = 0;

  // (r, c) を含む最大4つの 2×2 ブロック
  for (let dr = -1; dr <= 0; dr++) {
    for (let dc = -1; dc <= 0; dc++) {
      const r0 = r + dr;
      const c0 = c + dc;
      if (r0 < 0 || c0 < 0 || r0 + 1 >= BOARD_SIZE || c0 + 1 >= BOARD_SIZE) {
        continue;
      }

      let friendly = 0;
      let enemy = 0;
      let empty = 0;
      let emptyPt: Point | null = null;

      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 2; j++) {
          const rr = r0 + i;
          const cc = c0 + j;
          const v = afterBoard[rr][cc];
          if (v === color) friendly++;
          else if (v === opp) enemy++;
          else {
            empty++;
            emptyPt = { r: rr, c: cc };
          }
        }
      }

      if (friendly === 4) {
        dangoCount++;
      } else if (friendly === 3 && empty === 1 && emptyPt) {
        // 空き角に相手石が隣接していれば、食い込みを防ぐ/戦うための形かチェック
        let oppNearEmpty = false;
        for (let k = 0; k < 4; k++) {
          const nr = emptyPt.r + DIRS[k][0];
          const nc = emptyPt.c + DIRS[k][1];
          if (isInBounds(nr, nc) && afterBoard[nr][nc] === opp) {
            oppNearEmpty = true;
            break;
          }
        }
        if (oppNearEmpty || hasUrgentTactics) {
          forcedTriangleCount++;
        } else {
          emptyTriangleCount++;
        }
      } else if (friendly === 2 && empty === 2) {
        // 対角に2子ならコスミ（好形）
        const tl = afterBoard[r0][c0];
        const tr = afterBoard[r0][c0 + 1];
        const bl = afterBoard[r0 + 1][c0];
        const br = afterBoard[r0 + 1][c0 + 1];
        if (
          (tl === color && br === color) ||
          (tr === color && bl === color)
        ) {
          kosumiCount++;
        }
      } else if (friendly === 2 && enemy === 2) {
        const tl = afterBoard[r0][c0];
        const tr = afterBoard[r0][c0 + 1];
        const bl = afterBoard[r0 + 1][c0];
        const br = afterBoard[r0 + 1][c0 + 1];
        if (
          (tl === color && br === color) ||
          (tr === color && bl === color)
        ) {
          crossCutCount++;
        }
      }
    }
  }

  // 周囲に味方が密集し過ぎている（3方向以上味方、または敵が近くにないのに複数隣接）
  let orthFriendlyBefore = 0;
  let orthOppBefore = 0;
  for (let i = 0; i < 4; i++) {
    const nr = r + DIRS[i][0];
    const nc = c + DIRS[i][1];
    if (!isInBounds(nr, nc)) continue;
    const v = beforeBoard[nr][nc];
    if (v === color) orthFriendlyBefore++;
    else if (v === opp) orthOppBefore++;
  }
  if (orthFriendlyBefore >= 3 && orthOppBefore === 0) {
    solidWallContact += orthFriendlyBefore - 1;
  }

  // 半径2以内に敵石がいないのに自石に3つ以上触れる凝り形
  let enemyInRange2 = false;
  for (let dr = -2; dr <= 2 && !enemyInRange2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      if (Math.abs(dr) + Math.abs(dc) > 2) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (isInBounds(nr, nc) && beforeBoard[nr][nc] === opp) {
        enemyInRange2 = true;
        break;
      }
    }
  }
  if (!enemyInRange2 && orthFriendlyBefore >= 2) {
    solidWallContact += 1;
  }

  return {
    dangoCount,
    emptyTriangleCount,
    forcedTriangleCount,
    kosumiCount,
    crossCutCount,
    solidWallContact,
  };
}

/**
 * 一間トビ・ケイマなど軽やかな好形ボーナス
 */
function goodShapeBonus(board: Board, r: number, c: number, color: Color): number {
  let bonus = 0;
  const opp = oppositeColor(color);

  // 一間トビ（2マス直線、間が空点）
  for (const [dr, dc] of DIRS) {
    const mr = r + dr;
    const mc = c + dc;
    const er = r + dr * 2;
    const ec = c + dc * 2;
    if (!isInBounds(er, ec)) continue;
    if (board[mr][mc] === null && board[er][ec] === color) {
      // 間が敵に裂かれていなければ好形
      let blocked = false;
      const pr = dc;
      const pc = dr;
      if (
        (isInBounds(mr + pr, mc + pc) && board[mr + pr][mc + pc] === opp) &&
        (isInBounds(mr - pr, mc - pc) && board[mr - pr][mc - pc] === opp)
      ) {
        blocked = true;
      }
      bonus += blocked ? 1 : 6.5;
    }
  }

  // ケイマ（(±1, ±2) / (±2, ±1)、間の2点が空点または自石）
  const knights: readonly [number, number][] = [
    [-2, -1], [-2, 1], [2, -1], [2, 1],
    [-1, -2], [-1, 2], [1, -2], [1, 2],
  ];
  for (const [dr, dc] of knights) {
    const kr = r + dr;
    const kc = c + dc;
    if (!isInBounds(kr, kc) || board[kr][kc] !== color) continue;
    const m1r = r + Math.sign(dr);
    const m1c = c;
    const m2r = r;
    const m2c = c + Math.sign(dc);
    const clear1 = isInBounds(m1r, m1c) && board[m1r][m1c] !== opp;
    const clear2 = isInBounds(m2r, m2c) && board[m2r][m2c] !== opp;
    if (clear1 && clear2) {
      bonus += 4.5;
    }
  }

  // 適度な間合いを保った二間トビ（布石・展開）
  let oppClose = false;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nr = r + dr;
      const nc = c + dc;
      if (isInBounds(nr, nc) && board[nr][nc] === opp) oppClose = true;
    }
  }
  if (!oppClose) {
    for (const [dr, dc] of DIRS) {
      const tr = r + dr * 3;
      const tc = c + dc * 3;
      if (!isInBounds(tr, tc)) continue;
      if (
        board[r + dr][c + dc] === null &&
        board[r + dr * 2][c + dc * 2] === null &&
        board[tr][tc] === color
      ) {
        bonus += 3.5;
      }
    }
  }

  // 過度な重複ボーナスを防ぐため上限を設定
  return Math.min(bonus, 18);
}

/**
 * 周囲に敵石があるか確認（シチョウ・ヨセ・戦い判定用）
 */
function hasEnemyWithin(board: Board, r: number, c: number, opp: Color, dist: number): boolean {
  for (let dr = -dist; dr <= dist; dr++) {
    for (let dc = -dist; dc <= dist; dc++) {
      if (Math.abs(dr) + Math.abs(dc) > dist) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (isInBounds(nr, nc) && board[nr][nc] === opp) return true;
    }
  }
  return false;
}

/**
 * 三子棒フェーズ（1〜8手目）の着手評価
 * - 棒同士の団子化・平行密着を徹底回避
 * - 3〜4線の美しいバランスと広々とした布石を重視
 */
function scoreSanshiboCandidate(
  state: GameState,
  r: number,
  c: number,
  difficulty: Difficulty,
): number {
  const validation = validateMove(state, r, c);
  if (!validation.valid || !validation.resultingBoard) return -99999;

  const color = state.turn;
  const opp = oppositeColor(color);
  const nextBoard = validation.resultingBoard;
  const placedPoints = validation.points;
  const captured = validation.capturedPoints?.length ?? 0;

  let score = captured * 85;

  const dr = edgeDist(r);
  const dc = edgeDist(c);

  // 三・四線を中心に四隅・辺を広く確保する（1線は避け、中央固めすぎを防止）
  if (color === 'black') {
    if (dr === 2 || dr === 3) score += 28;
    else if (dr === 4) score += 14;
    else if (dr === 1) score -= 8;
    else if (dr === 0) score -= 38;
    else score += 6;

    if (dc === 2 || dc === 3 || dc === 4) score += 18;
    else if (dc === 5) score += 10;
    else if (dc === 1) score -= 20;
    else score += 6;
  } else {
    if (dc === 2 || dc === 3) score += 28;
    else if (dc === 4) score += 14;
    else if (dc === 1) score -= 8;
    else if (dc === 0) score -= 38;
    else score += 6;

    if (dr === 2 || dr === 3 || dr === 4) score += 18;
    else if (dr === 5) score += 10;
    else if (dr === 1) score -= 20;
    else score += 6;
  }

  // 自石との密着・団子化チェック（三子棒は特に重くなりやすいので厳しく減点）
  let friendlyContact = 0;
  let oppContact = 0;
  for (const pt of placedPoints) {
    for (let i = 0; i < 4; i++) {
      const nr = pt.r + DIRS[i][0];
      const nc = pt.c + DIRS[i][1];
      if (!isInBounds(nr, nc)) continue;
      const cell = state.board[nr][nc];
      if (cell === color) friendlyContact++;
      else if (cell === opp) oppContact++;
    }
  }

  if (friendlyContact > 0 && captured === 0) {
    // 平行密着・2×3の巨大団子ブロックを強く禁止
    const mult = difficulty === 'easy' ? 28 : 56;
    score -= friendlyContact * mult;
    if (friendlyContact >= 2) score -= 45;
  }

  // 相手三子棒に無意味にベタ付けしない（少し離して牽制・展開）
  if (oppContact > 0 && captured === 0) {
    score -= oppContact * 14;
  }

  // 2×2の団子チェック（置き石がある場合も含めて判定）
  if (captured === 0) {
    let rodDango = 0;
    for (const pt of placedPoints) {
      const shape = analyzeLocalShape(
        state.board,
        nextBoard,
        pt.r,
        pt.c,
        color,
        false,
      );
      rodDango += shape.dangoCount;
    }
    if (rodDango > 0) score -= rodDango * 90;
  }

  // 呼吸点
  const selfGroup = getGroup(nextBoard, r, c);
  if (selfGroup) {
    if (selfGroup.libertyCount === 1) score -= 180;
    else if (selfGroup.libertyCount === 2) score -= 65;
    else if (selfGroup.libertyCount === 3) score -= 22;
    else score += Math.min(selfGroup.libertyCount, 8) * 3.0;
  }

  // 盤上の既存石との最適な間合い（広めに構える）
  let minFriendlyCenterDist = 99;
  let minOppDist = 99;
  for (let rr = 0; rr < BOARD_SIZE; rr++) {
    for (let cc = 0; cc < BOARD_SIZE; cc++) {
      const cell = state.board[rr][cc];
      if (!cell) continue;
      for (const pt of placedPoints) {
        const d = Math.abs(rr - pt.r) + Math.abs(cc - pt.c);
        if (cell === color && d < minFriendlyCenterDist) minFriendlyCenterDist = d;
        if (cell === opp && d < minOppDist) minOppDist = d;
      }
    }
  }

  if (minFriendlyCenterDist < 99) {
    if (minFriendlyCenterDist <= 1) score -= 45;
    else if (minFriendlyCenterDist === 2) score -= 12;
    else if (minFriendlyCenterDist >= 3 && minFriendlyCenterDist <= 6) score += 14;
  }
  if (minOppDist < 99) {
    if (minOppDist >= 2 && minOppDist <= 4) score += 12;
    else if (minOppDist === 1) score -= 10;
  }

  // 相手をアタリ／2呼吸点に追い込むボーナス
  if (difficulty !== 'easy') {
    const oppGroups = getAllGroups(nextBoard).filter((g) => g.color === opp);
    for (const g of oppGroups) {
      if (g.libertyCount === 1) {
        score += 42 + g.stones.length * 10;
      } else if (g.libertyCount === 2) {
        score += 10 + g.stones.length * 3;
      }
    }
  }

  // 四隅・四象限の勢力バランス
  const quadAny = [0, 0, 0, 0];
  const quadFriendly = [0, 0, 0, 0];
  for (let rr = 0; rr < BOARD_SIZE; rr++) {
    for (let cc = 0; cc < BOARD_SIZE; cc++) {
      const cell = state.board[rr][cc];
      if (!cell) continue;
      const q = (rr < 6 ? 0 : 2) + (cc < 6 ? 0 : 1);
      quadAny[q]++;
      if (cell === color) quadFriendly[q]++;
    }
  }
  const myQuad = (r < 6 ? 0 : 2) + (c < 6 ? 0 : 1);
  score += Math.max(0, 18 - quadAny[myQuad] * 3.6);
  if (quadFriendly[myQuad] === 0 && difficulty !== 'easy') score += 12;

  // 天元付近の程よい存在感
  const centerDist = Math.abs(r - 6) + Math.abs(c - 6);
  score += Math.max(0, 7 - centerDist * 0.7);

  const jitter =
    difficulty === 'easy' ? 22 : difficulty === 'medium' ? 6.5 : 1.5;
  score += (Math.random() - 0.5) * jitter;

  return score;
}

/**
 * 通常の囲碁フェーズ（9手目以降）の着手評価
 * - 団子（2×2）・空き三角（愚形）を強力に排除
 * - トビ・ケイマ・コスミ・ハネ・切り・連絡などの良い形と戦術を両立
 */
function scoreNormalCandidate(
  state: GameState,
  r: number,
  c: number,
  difficulty: Difficulty,
  preInfluence: number[][],
  existingAtariGroups: Set<number>,
  addJitter = true,
): number {
  const color = state.turn;
  const opp = oppositeColor(color);
  const validation = validateMove(state, r, c);
  if (!validation.valid || !validation.resultingBoard) return -99999;

  // 自分の本眼は潰さない
  if (isFriendlyEye(state.board, r, c, color)) {
    return -600;
  }

  const nextBoard = validation.resultingBoard;
  const captured = validation.capturedPoints?.length ?? 0;

  let score = 0;

  // 石取り（特に三子棒3子抜きや大きな連の捕獲）
  if (captured > 0) {
    score += 52 + captured * 34;
  }

  const selfGroup = getGroup(nextBoard, r, c);
  const myLibs = selfGroup ? selfGroup.libertyCount : 0;

  // 自殺に近い1呼吸点着手は強く避ける（石を取る手・コウ以外）
  if (myLibs === 1 && captured === 0) {
    score -= 130;
  } else if (myLibs === 2 && captured === 0) {
    // 敵石に隣接する戦いの2呼吸点なら多少許容、何もないなら悪い
    const oppTouch = hasEnemyWithin(state.board, r, c, opp, 1);
    score += oppTouch ? -10 : -22;
  } else {
    // 呼吸点は上限4〜5までで頭打ちにして「大団子にくっつけて呼吸点を稼ぐバグ」を防ぐ
    score += Math.min(myLibs, 4) * 1.8;
  }

  // 隣接する味方・敵の連を分析
  let adjacentFriendly = 0;
  let adjacentOpp = 0;
  let adjacentEmpty = 0;
  let savedAtariBonus = 0;
  let atariOppBonus = 0;
  let connectNeeded = false;
  let maxWeakFriendlyLibs = 99;
  let minFriendlyLibsBefore = 99;
  let oppStrongCut = false;

  const friendlyGroupKeys = new Set<string>();
  const oppGroupKeys = new Set<string>();

  for (let i = 0; i < 4; i++) {
    const nr = r + DIRS[i][0];
    const nc = c + DIRS[i][1];
    if (!isInBounds(nr, nc)) continue;
    const cell = state.board[nr][nc];
    if (cell === null) {
      adjacentEmpty++;
    } else if (cell === color) {
      adjacentFriendly++;
      const prevG = getGroup(state.board, nr, nc);
      if (prevG) {
        minFriendlyLibsBefore = Math.min(minFriendlyLibsBefore, prevG.libertyCount);
        const key = `${prevG.stones[0].r},${prevG.stones[0].c}`;
        if (!friendlyGroupKeys.has(key)) {
          friendlyGroupKeys.add(key);
          maxWeakFriendlyLibs = Math.min(maxWeakFriendlyLibs, prevG.libertyCount);
          const idx = nr * BOARD_SIZE + nc;
          if (existingAtariGroups.has(idx)) {
            if (myLibs >= 2) {
              savedAtariBonus = Math.max(
                savedAtariBonus,
                44 + prevG.stones.length * 16,
              );
            } else if (captured > 0) {
              savedAtariBonus = Math.max(
                savedAtariBonus,
                50 + prevG.stones.length * 16,
              );
            }
          }
        }
      }
    } else {
      adjacentOpp++;
      const prevG = getGroup(state.board, nr, nc);
      if (prevG) {
        const key = `${prevG.stones[0].r},${prevG.stones[0].c}`;
        if (!oppGroupKeys.has(key)) {
          oppGroupKeys.add(key);
          const afterG = getGroup(nextBoard, nr, nc);
          if (afterG && afterG.libertyCount === 1) {
            // 自分も1呼吸点でない時だけ有効なアタリ
            if (myLibs >= 2 || captured > 0) {
              atariOppBonus += 28 + afterG.stones.length * 11;
            }
          } else if (afterG && afterG.libertyCount === 2 && prevG.libertyCount > 2) {
            if (myLibs >= 2) {
              atariOppBonus += 9 + afterG.stones.length * 2.8;
            }
          }
        }
      }
    }
  }

  // 実際に弱いグループ同士／敵が迫る場所での連絡のみ評価（無意味な凝り形のツナギを防ぐ）
  if (friendlyGroupKeys.size >= 2) {
    const enemyNearby = hasEnemyWithin(state.board, r, c, opp, 2);
    if (enemyNearby && (maxWeakFriendlyLibs <= 5 || myLibs >= 3)) {
      connectNeeded = true;
      score += maxWeakFriendlyLibs <= 2 ? 28 : 16;
    } else if (enemyNearby) {
      score += 6;
    } else {
      // 敵が近くにないのに自石2グループを繋ぐと凝り形になりやすい
      score -= 10;
    }
  }

  // 切り（敵2グループを分断）
  if (oppGroupKeys.size >= 2 && myLibs >= 2) {
    oppStrongCut = true;
    score += 20;
  }

  // ダメヅマリ防止（自分の石を自分から弱くしない）
  if (
    minFriendlyLibsBefore <= 3 &&
    myLibs <= 2 &&
    captured === 0 &&
    savedAtariBonus === 0
  ) {
    score -= 22;
  }

  score += savedAtariBonus + atariOppBonus;

  // === 核心: 団子・空き三角・凝り形の厳格な判定 ===
  const hasUrgentTactics =
    captured > 0 || savedAtariBonus > 0 || oppStrongCut || connectNeeded;
  const shape = analyzeLocalShape(
    state.board,
    nextBoard,
    r,
    c,
    color,
    hasUrgentTactics,
  );

  // 2×2 団子（4子ベタ固め）は最優先で排除
  if (shape.dangoCount > 0) {
    const dangoPenalty =
      difficulty === 'easy' ? 75 : difficulty === 'medium' ? 190 : 240;
    if (captured >= 3) {
      score -= shape.dangoCount * 20;
    } else if (captured >= 2) {
      score -= shape.dangoCount * 55;
    } else {
      // 単なるアタリ回避や小石取りで団子を作らない
      score -= shape.dangoCount * dangoPenalty;
    }
  }

  // 空き三角（愚形）はしっかり排除
  if (shape.emptyTriangleCount > 0) {
    const triPenalty =
      difficulty === 'easy' ? 20 : difficulty === 'medium' ? 50 : 62;
    score -= shape.emptyTriangleCount * triPenalty;
  }
  if (shape.forcedTriangleCount > 0 && captured === 0) {
    score -= shape.forcedTriangleCount * (difficulty === 'easy' ? 8 : 18);
  }

  // すでに大きな元気な連（6子以上・呼吸点5以上）にさらに石を足す凝り形を抑制
  if (
    selfGroup &&
    selfGroup.stones.length >= 6 &&
    minFriendlyLibsBefore >= 5 &&
    captured === 0 &&
    savedAtariBonus === 0 &&
    !oppStrongCut
  ) {
    score -= difficulty === 'easy' ? 8 : 22;
  }

  // 敵が近くにいないのに自石へベタベタ固める凝り形
  if (shape.solidWallContact > 0 && captured === 0 && savedAtariBonus === 0) {
    const wallPenalty =
      difficulty === 'easy' ? 12 : difficulty === 'medium' ? 30 : 38;
    score -= shape.solidWallContact * wallPenalty;
  }

  // 敵が近くにいないのに、すでに元気な自石のすぐ横に無意味にくっつく手を抑制
  if (
    adjacentFriendly >= 1 &&
    adjacentOpp === 0 &&
    !hasEnemyWithin(state.board, r, c, opp, 2) &&
    captured === 0 &&
    savedAtariBonus === 0 &&
    minFriendlyLibsBefore >= 4
  ) {
    score -= difficulty === 'easy' ? 8 : 16;
  }

  // === 好形ボーナス（コスミ・一間トビ・ケイマ・ハネ） ===
  if (shape.kosumiCount > 0 && adjacentFriendly === 0) {
    score += Math.min(shape.kosumiCount * 5.5, 11);
  }
  score += goodShapeBonus(state.board, r, c, color);

  // ハネ（敵石の斜めで自石とも斜め、敵を上から抑える形）
  let diagFriendly = 0;
  let diagOpp = 0;
  for (let i = 0; i < 4; i++) {
    const nr = r + DIAGS[i][0];
    const nc = c + DIAGS[i][1];
    if (!isInBounds(nr, nc)) continue;
    if (state.board[nr][nc] === color) diagFriendly++;
    else if (state.board[nr][nc] === opp) diagOpp++;
  }
  if (adjacentOpp === 1 && diagFriendly >= 1 && adjacentFriendly === 0 && myLibs >= 2) {
    score += 9;
  }
  if (adjacentOpp >= 1 && diagOpp >= 1 && myLibs >= 2 && shape.dangoCount === 0) {
    score += 4.5;
  }

  // 境界線（序中盤の1線這いは避ける）
  const dEdge = Math.min(edgeDist(r), edgeDist(c));
  if (dEdge === 0) {
    if (captured === 0 && savedAtariBonus === 0 && atariOppBonus === 0 && adjacentOpp === 0) {
      score -= 28;
    } else if (state.moveNumber < 38 && captured === 0 && savedAtariBonus === 0) {
      score -= 14;
    } else {
      score -= 4;
    }
  } else if (dEdge === 1) {
    if (state.moveNumber < 42 && adjacentOpp === 0 && savedAtariBonus === 0) {
      score -= 11;
    }
  } else if (dEdge === 2 || dEdge === 3) {
    score += state.moveNumber < 38 ? 10 : 3.5;
  }

  // 勢力境界（境界線争い・ヨセ）を重視し、確定自地内での凝り形着手・団子を強く抑止
  const inf = preInfluence[r][c];
  const signedInf = color === 'black' ? inf : -inf;
  if (Math.abs(inf) < 26) {
    // 序盤は一箇所の競り合いばかりに行かず、広い場とのバランスを取る
    const midWeight = state.moveNumber < 34 ? 8 : 13;
    score += midWeight - Math.abs(inf) * 0.2;
  } else if (signedInf > 30 && captured === 0 && savedAtariBonus === 0 && atariOppBonus === 0) {
    // すでに十分自分の勢力圏内には無駄石を置かない
    score -= signedInf > 44 ? 46 : 26;
  } else if (signedInf < -42 && adjacentFriendly === 0 && state.moveNumber > 52) {
    // 終盤に深い相手地への無謀な打ち込みを避ける
    score -= 26;
  }

  // 直前の着手付近への応手（ただし無条件の密着 dist===1 より適度な間合い dist===2,3 を好む）
  if (
    state.lastMove &&
    state.lastMove.type !== 'pass' &&
    state.lastMove.r !== undefined &&
    state.lastMove.c !== undefined
  ) {
    const dist = Math.abs(r - state.lastMove.r) + Math.abs(c - state.lastMove.c);
    if (dist === 2) score += 5.5;
    else if (dist === 3) score += 4.5;
    else if (dist === 1) {
      // 敵石の直後に戦う時のみ少し加点（自石に積み上げる方向は加点しない）
      score += state.lastMove.color === opp ? 2.5 : -2;
    }
  }

  // 序盤〜中盤の大場ボーナス（四隅・辺の広い3〜4線を重視）
  if (
    adjacentFriendly === 0 &&
    adjacentOpp === 0 &&
    state.moveNumber < 44 &&
    dEdge >= 2 &&
    dEdge <= 3
  ) {
    score += 14;
  }

  // 完全に空きがなくなる着手は避ける
  if (adjacentEmpty === 0 && captured === 0 && savedAtariBonus === 0) {
    score -= 30;
  }

  if (addJitter) {
    const jitter =
      difficulty === 'easy' ? 18 : difficulty === 'medium' ? 5.0 : 1.2;
    score += (Math.random() - 0.5) * jitter;
  }

  return score;
}

/**
 * 盤面全体の勢力・確定地の簡易バランス評価
 */
function evaluateBoardAdvantage(board: Board, color: Color): number {
  const inf = computeInfluenceMap(board, undefined, 5);
  let score = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      if (cell === 'black') score += 0.4;
      else if (cell === 'white') score -= 0.4;
      else {
        const v = inf[r][c];
        if (v > 14) score += 1;
        else if (v < -14) score -= 1;
        else score += v / 14;
      }
    }
  }
  return color === 'black' ? score : -score;
}

/**
 * 相手の最善反撃スコアを簡易2手読みで推定（上級CPU用）
 */
function estimateBestOpponentReplyScore(
  stateAfterMyMove: GameState,
  difficulty: Difficulty,
): number {
  const opp = stateAfterMyMove.turn;
  const oppIsRod = isSanshiboMove(stateAfterMyMove.moveNumber);
  const preInf = oppIsRod ? [] : computeInfluenceMap(stateAfterMyMove.board, undefined, 4);

  const oppAtari = new Set<number>();
  if (!oppIsRod) {
    for (const g of getAllGroups(stateAfterMyMove.board)) {
      if (g.color === opp && g.libertyCount === 1) {
        for (const s of g.stones) oppAtari.add(s.r * BOARD_SIZE + s.c);
      }
    }
  }

  let bestOppScore = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      // 高速化のため、石を取る手・アタリ・直前手周辺に絞ってチェック
      if (
        !oppIsRod &&
        stateAfterMyMove.lastMove &&
        stateAfterMyMove.lastMove.r !== undefined &&
        stateAfterMyMove.lastMove.c !== undefined
      ) {
        const d =
          Math.abs(r - stateAfterMyMove.lastMove.r) +
          Math.abs(c - stateAfterMyMove.lastMove.c);
        if (d > 4 && stateAfterMyMove.board[r][c] === null) {
          // 遠い手はスキップ（ただし全体のアタリ救助だけは考慮）
          let nearAtari = false;
          for (let i = 0; i < 4; i++) {
            const nr = r + DIRS[i][0];
            const nc = c + DIRS[i][1];
            if (isInBounds(nr, nc) && oppAtari.has(nr * BOARD_SIZE + nc)) {
              nearAtari = true;
              break;
            }
          }
          if (!nearAtari) continue;
        }
      }

      const s = oppIsRod
        ? scoreSanshiboCandidate(stateAfterMyMove, r, c, difficulty)
        : scoreNormalCandidate(
            stateAfterMyMove,
            r,
            c,
            difficulty,
            preInf,
            oppAtari,
            false,
          );
      if (s > bestOppScore) bestOppScore = s;
    }
  }

  return bestOppScore;
}

export function chooseAiMove(
  state: GameState,
  difficulty: Difficulty,
): AiDecision {
  if (state.phase !== 'playing') return { type: 'pass' };

  const isRod = isSanshiboMove(state.moveNumber);
  const color = state.turn;
  const opp = oppositeColor(color);

  const opponentJustPassed =
    state.consecutivePasses === 1 && state.moveNumber >= 14;

  const existingAtariGroups = new Set<number>();
  if (!isRod) {
    const groups = getAllGroups(state.board);
    for (const g of groups) {
      if (g.color === color && g.libertyCount === 1) {
        for (const s of g.stones) {
          existingAtariGroups.add(s.r * BOARD_SIZE + s.c);
        }
      }
    }
  }

  const preInfluence = isRod
    ? []
    : computeInfluenceMap(state.board, undefined, 5);

  const candidates: { r: number; c: number; score: number }[] = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const s = isRod
        ? scoreSanshiboCandidate(state, r, c, difficulty)
        : scoreNormalCandidate(
            state,
            r,
            c,
            difficulty,
            preInfluence,
            existingAtariGroups,
            true,
          );
      if (s > -9000) {
        candidates.push({ r, c, score: s });
      }
    }
  }

  if (candidates.length === 0) {
    return { type: 'pass' };
  }

  candidates.sort((a, b) => b.score - a.score);

  // パス判定（利益のある手がなく、団子・自地埋め・目潰ししか残っていない場合はパス）
  if (!isRod) {
    const bestScore = candidates[0].score;
    const passThreshold = opponentJustPassed
      ? 6
      : state.moveNumber > 100
        ? -2
        : -18;
    if (bestScore < passThreshold || state.moveNumber >= 200) {
      return { type: 'pass' };
    }
  }

  if (difficulty === 'easy') {
    const poolSize = Math.max(
      1,
      Math.min(candidates.length, Math.ceil(candidates.length * 0.2)),
    );
    const topPool = candidates
      .slice(0, poolSize)
      .filter((c) => c.score >= candidates[0].score - 32 && c.score > -35);
    const chosenPool = topPool.length > 0 ? topPool : [candidates[0]];
    const pick = chosenPool[Math.floor(Math.random() * chosenPool.length)];
    return { type: 'move', r: pick.r, c: pick.c };
  }

  if (difficulty === 'medium') {
    // 中級: 好形評価 + 簡易2手先読み
    const lookaheadCount = Math.min(isRod ? 8 : 8, candidates.length);
    const topCandidates = candidates.slice(0, lookaheadCount);
    let bestMove: Point = { r: topCandidates[0].r, c: topCandidates[0].c };
    let bestEval = -Infinity;

    for (const cand of topCandidates) {
      const res = applyMove(state, cand.r, cand.c);
      if (!res) continue;

      let evalScore = cand.score + res.capturedCount * 10;
      if (!isRod) {
        evalScore += evaluateBoardAdvantage(res.state.board, color) * 0.7;
      }

      let worstOwnThreat = 0;
      const afterGroups = getAllGroups(res.state.board);
      for (const g of afterGroups) {
        if (g.color === color && g.libertyCount === 1) {
          const lib = g.liberties[0];
          if (lib && validateMove(res.state, lib.r, lib.c).valid) {
            worstOwnThreat = Math.max(worstOwnThreat, 38 + g.stones.length * 20);
          }
        }
        if (g.color === opp && g.libertyCount === 1) {
          evalScore += 12 + g.stones.length * 6;
        }
      }
      evalScore -= worstOwnThreat;

      const oppReply = estimateBestOpponentReplyScore(res.state, difficulty);
      evalScore -= oppReply * (isRod ? 0.2 : 0.26);
      evalScore += (Math.random() - 0.5) * 3.0;

      if (evalScore > bestEval) {
        bestEval = evalScore;
        bestMove = { r: cand.r, c: cand.c };
      }
    }

    return { type: 'move', r: bestMove.r, c: bestMove.c };
  }

  // 上級（hard）: 2手先読みで候補を精錬したうえで、PUCT モンテカルロ木探索を実行
  const refineCount = Math.min(isRod ? 14 : 18, candidates.length);
  const refinedCandidates: { r: number; c: number; heuristicScore: number }[] = [];

  for (let i = 0; i < refineCount; i++) {
    const cand = candidates[i];
    const res = applyMove(state, cand.r, cand.c);
    if (!res) continue;

    let evalScore = cand.score + res.capturedCount * 12;
    if (!isRod) {
      evalScore += evaluateBoardAdvantage(res.state.board, color) * 0.85;
    }

    let worstOwnThreat = 0;
    const afterGroups = getAllGroups(res.state.board);
    for (const g of afterGroups) {
      if (g.color === color && g.libertyCount === 1) {
        const lib = g.liberties[0];
        if (lib && validateMove(res.state, lib.r, lib.c).valid) {
          worstOwnThreat = Math.max(worstOwnThreat, 42 + g.stones.length * 22);
        }
      }
      if (g.color === opp && g.libertyCount === 1) {
        evalScore += 14 + g.stones.length * 7;
      }
    }
    evalScore -= worstOwnThreat;

    const oppReply = estimateBestOpponentReplyScore(res.state, difficulty);
    evalScore -= oppReply * (isRod ? 0.24 : 0.3);

    refinedCandidates.push({
      r: cand.r,
      c: cand.c,
      heuristicScore: evalScore,
    });
  }

  if (refinedCandidates.length === 0) {
    return { type: 'move', r: candidates[0].r, c: candidates[0].c };
  }

  refinedCandidates.sort((a, b) => b.heuristicScore - a.heuristicScore);

  // 圧倒的な取り切り手（即座に大石を抜ける唯一の確定手）は即決
  const topDiff =
    refinedCandidates.length >= 2
      ? refinedCandidates[0].heuristicScore - refinedCandidates[1].heuristicScore
      : 999;
  if (topDiff > 110) {
    return { type: 'move', r: refinedCandidates[0].r, c: refinedCandidates[0].c };
  }

  const mcts = runMctsSearch(
    state,
    refinedCandidates,
    isRod ? 450 : 520,
    isRod ? 1200 : 1400,
  );
  return { type: 'move', r: mcts.bestMove.r, c: mcts.bestMove.c };
}
