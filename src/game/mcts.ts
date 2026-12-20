import { BOARD_SIZE, Color, GameState, Point, SANSHIBO_MOVES } from './types';

const N = BOARD_SIZE; // 13
const NN = N * N; // 169
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;

// 事前計算した4近傍テーブル（境界チェックゼロで高速化）
const NBR_IDX: Int16Array[] = Array.from({ length: NN }, (_, idx) => {
  const r = (idx / N) | 0;
  const c = idx % N;
  const arr: number[] = [];
  if (r > 0) arr.push(idx - N);
  if (r < N - 1) arr.push(idx + N);
  if (c > 0) arr.push(idx - 1);
  if (c < N - 1) arr.push(idx + 1);
  return Int16Array.from(arr);
});

const DIAG_IDX: Int16Array[] = Array.from({ length: NN }, (_, idx) => {
  const r = (idx / N) | 0;
  const c = idx % N;
  const arr: number[] = [];
  if (r > 0 && c > 0) arr.push(idx - N - 1);
  if (r > 0 && c < N - 1) arr.push(idx - N + 1);
  if (r < N - 1 && c > 0) arr.push(idx + N - 1);
  if (r < N - 1 && c < N - 1) arr.push(idx + N + 1);
  return Int16Array.from(arr);
});

// 盤面スタンプ用バッファ（プレイアウト中のGCゼロ）
const seenStamp = new Int32Array(NN);
const libStamp = new Int32Array(NN);
const stackBuf = new Int16Array(NN);
const groupBuf = new Int16Array(NN);
const capBuf = new Int16Array(NN);
const emptyListBuf = new Int16Array(NN);
let globalStamp = 1;

function nextStamp(): number {
  globalStamp += 1;
  if (globalStamp > 2000000000) {
    seenStamp.fill(0);
    libStamp.fill(0);
    globalStamp = 2;
  }
  return globalStamp;
}

class FastBoard {
  board: Int8Array;
  turn: number; // 1 = black, 2 = white
  moveNumber: number;
  koIdx: number; // -1 if none
  lastIdx: number; // -1 if pass/none
  capturesB: number;
  capturesW: number;
  consecutivePasses: number;
  komi: number;

  constructor(
    board: Int8Array,
    turn: number,
    moveNumber: number,
    koIdx: number,
    lastIdx: number,
    capturesB: number,
    capturesW: number,
    consecutivePasses: number,
    komi: number,
  ) {
    this.board = board;
    this.turn = turn;
    this.moveNumber = moveNumber;
    this.koIdx = koIdx;
    this.lastIdx = lastIdx;
    this.capturesB = capturesB;
    this.capturesW = capturesW;
    this.consecutivePasses = consecutivePasses;
    this.komi = komi;
  }

  clone(): FastBoard {
    return new FastBoard(
      this.board.slice(),
      this.turn,
      this.moveNumber,
      this.koIdx,
      this.lastIdx,
      this.capturesB,
      this.capturesW,
      this.consecutivePasses,
      this.komi,
    );
  }
}

function fromGameState(state: GameState): FastBoard {
  const board = new Int8Array(NN);
  for (let r = 0; r < N; r++) {
    const row = state.board[r];
    for (let c = 0; c < N; c++) {
      const v = row[c];
      board[r * N + c] = v === 'black' ? BLACK : v === 'white' ? WHITE : EMPTY;
    }
  }
  let lastIdx = -1;
  if (
    state.lastMove &&
    state.lastMove.type !== 'pass' &&
    state.lastMove.r !== undefined &&
    state.lastMove.c !== undefined
  ) {
    lastIdx = state.lastMove.r * N + state.lastMove.c;
  }
  return new FastBoard(
    board,
    state.turn === 'black' ? BLACK : WHITE,
    state.moveNumber,
    -1,
    lastIdx,
    state.captures.black,
    state.captures.white,
    state.consecutivePasses,
    state.komi,
  );
}

/**
 * startIdx を含む連の呼吸点数を数え、maxStop以上に達したら早期終了
 * (groupLen を呼び出し元で使う場合は maxStop = 999)
 */
function countGroupLibs(
  board: Int8Array,
  startIdx: number,
  maxStop = 999,
): { libs: number; size: number; lastLib: number } {
  const color = board[startIdx];
  const st = nextStamp();
  let top = 0;
  let size = 0;
  let libs = 0;
  let lastLib = -1;

  stackBuf[top++] = startIdx;
  seenStamp[startIdx] = st;

  while (top > 0) {
    const cur = stackBuf[--top];
    groupBuf[size++] = cur;
    const nbrs = NBR_IDX[cur];
    for (let i = 0; i < nbrs.length; i++) {
      const nb = nbrs[i];
      const v = board[nb];
      if (v === EMPTY) {
        if (libStamp[nb] !== st) {
          libStamp[nb] = st;
          lastLib = nb;
          libs++;
          if (libs >= maxStop) {
            return { libs, size, lastLib };
          }
        }
      } else if (v === color && seenStamp[nb] !== st) {
        seenStamp[nb] = st;
        stackBuf[top++] = nb;
      }
    }
  }
  return { libs, size, lastLib };
}

function getRodIndices(centerIdx: number, color: number): [number, number, number] | null {
  const r = (centerIdx / N) | 0;
  const c = centerIdx % N;
  if (color === BLACK) {
    if (c <= 0 || c >= N - 1) return null;
    return [centerIdx - 1, centerIdx, centerIdx + 1];
  }
  if (r <= 0 || r >= N - 1) return null;
  return [centerIdx - N, centerIdx, centerIdx + N];
}

function isTrueEyeFast(board: Int8Array, idx: number, color: number): boolean {
  const nbrs = NBR_IDX[idx];
  for (let i = 0; i < nbrs.length; i++) {
    if (board[nbrs[i]] !== color) return false;
  }
  const opp = color === BLACK ? WHITE : BLACK;
  const diags = DIAG_IDX[idx];
  let oppCount = 0;
  for (let i = 0; i < diags.length; i++) {
    if (board[diags[i]] === opp) oppCount++;
  }
  // 隅・辺では敵斜め0、中央では1までなら本眼
  return diags.length < 4 ? oppCount === 0 : oppCount <= 1;
}

function formsDangoFast(board: Int8Array, idx: number, color: number): boolean {
  const r = (idx / N) | 0;
  const c = idx % N;
  for (let dr = -1; dr <= 0; dr++) {
    const r0 = r + dr;
    if (r0 < 0 || r0 + 1 >= N) continue;
    for (let dc = -1; dc <= 0; dc++) {
      const c0 = c + dc;
      if (c0 < 0 || c0 + 1 >= N) continue;
      let cnt = 0;
      const i0 = r0 * N + c0;
      if (i0 === idx || board[i0] === color) cnt++;
      if (i0 + 1 === idx || board[i0 + 1] === color) cnt++;
      if (i0 + N === idx || board[i0 + N] === color) cnt++;
      if (i0 + N + 1 === idx || board[i0 + N + 1] === color) cnt++;
      if (cnt === 4) return true;
    }
  }
  return false;
}

function playMoveFast(fb: FastBoard, idx: number): boolean {
  const color = fb.turn;
  const opp = color === BLACK ? WHITE : BLACK;
  const isRod = fb.moveNumber < SANSHIBO_MOVES;
  const board = fb.board;

  if (idx === -1) {
    fb.turn = opp;
    fb.moveNumber++;
    fb.koIdx = -1;
    fb.lastIdx = -1;
    fb.consecutivePasses++;
    return true;
  }

  if (board[idx] !== EMPTY) return false;
  if (!isRod && idx === fb.koIdx) return false;

  let p0 = idx;
  let p1 = -1;
  let p2 = -1;
  if (isRod) {
    const rod = getRodIndices(idx, color);
    if (!rod) return false;
    p0 = rod[0];
    p1 = rod[1];
    p2 = rod[2];
    if (board[p0] !== EMPTY || board[p1] !== EMPTY || board[p2] !== EMPTY) {
      return false;
    }
    board[p0] = color;
    board[p1] = color;
    board[p2] = color;
  } else {
    board[p0] = color;
  }

  // 相手の呼吸点0の連を除去
  let capCount = 0;
  const pts = isRod ? [p0, p1, p2] : [p0];
  for (let p = 0; p < pts.length; p++) {
    const nbrs = NBR_IDX[pts[p]];
    for (let i = 0; i < nbrs.length; i++) {
      const nb = nbrs[i];
      if (board[nb] === opp) {
        const g = countGroupLibs(board, nb, 1);
        if (g.libs === 0) {
          for (let k = 0; k < g.size; k++) {
            const s = groupBuf[k];
            board[s] = EMPTY;
            capBuf[capCount++] = s;
          }
        }
      }
    }
  }

  // 自殺手チェック
  const selfG = countGroupLibs(board, idx, 2);
  if (selfG.libs === 0) {
    // 元に戻す
    board[p0] = EMPTY;
    if (isRod) {
      board[p1] = EMPTY;
      board[p2] = EMPTY;
    }
    // (capCount > 0 なら selfG.libs は 1以上なので巻き戻し不要)
    return false;
  }

  if (capCount > 0) {
    if (color === BLACK) fb.capturesB += capCount;
    else fb.capturesW += capCount;
  }

  // 単石コウ設定
  if (!isRod && capCount === 1 && selfG.size === 1 && selfG.libs === 1) {
    fb.koIdx = capBuf[0];
  } else {
    fb.koIdx = -1;
  }

  fb.turn = opp;
  fb.moveNumber++;
  fb.lastIdx = idx;
  fb.consecutivePasses = 0;
  return true;
}

/**
 * 終局時の高速エリアスコア（Tromp-Taylor風: 石数 + 単一色空領域 - コミ）
 * 正値 = 黒勝ち、負値 = 白勝ち
 */
function scoreAreaFast(fb: FastBoard): number {
  const board = fb.board;
  const st = nextStamp();
  let blackScore = 0;
  let whiteScore = 0;

  for (let idx = 0; idx < NN; idx++) {
    const v = board[idx];
    if (v === BLACK) {
      blackScore++;
      continue;
    }
    if (v === WHITE) {
      whiteScore++;
      continue;
    }
    if (seenStamp[idx] === st) continue;

    let top = 0;
    let size = 0;
    let tb = false;
    let tw = false;
    stackBuf[top++] = idx;
    seenStamp[idx] = st;

    while (top > 0) {
      const cur = stackBuf[--top];
      size++;
      const nbrs = NBR_IDX[cur];
      for (let i = 0; i < nbrs.length; i++) {
        const nb = nbrs[i];
        const nv = board[nb];
        if (nv === BLACK) tb = true;
        else if (nv === WHITE) tw = true;
        else if (seenStamp[nb] !== st) {
          seenStamp[nb] = st;
          stackBuf[top++] = nb;
        }
      }
    }

    if (tb && !tw) blackScore += size;
    else if (tw && !tb) whiteScore += size;
  }

  return blackScore - whiteScore - fb.komi;
}

/**
 * 軽量タクティカルプレイアウト（1局を最後まで高速に打ち切る）
 */
function pickPlayoutMove(fb: FastBoard): number {
  const board = fb.board;
  const color = fb.turn;
  const opp = color === BLACK ? WHITE : BLACK;
  const isRod = fb.moveNumber < SANSHIBO_MOVES;

  // 三子棒フェーズ: 3〜4線中心・密着回避の高速ランダム選択
  if (isRod) {
    let bestIdx = -1;
    let bestScore = -9999;
    const tries = 18;
    for (let t = 0; t < tries; t++) {
      const r = 1 + ((Math.random() * (N - 2)) | 0);
      const c = 1 + ((Math.random() * (N - 2)) | 0);
      const idx = r * N + c;
      if (board[idx] !== EMPTY) continue;
      const rod = getRodIndices(idx, color);
      if (!rod) continue;
      if (board[rod[0]] !== EMPTY || board[rod[1]] !== EMPTY || board[rod[2]] !== EMPTY) {
        continue;
      }
      let s = Math.random() * 14;
      const dr = Math.min(r, N - 1 - r);
      const dc = Math.min(c, N - 1 - c);
      if (dr >= 2 && dr <= 4) s += 10;
      if (dc >= 2 && dc <= 4) s += 10;
      // 味方への密着は避ける
      for (let p = 0; p < 3; p++) {
        const nbrs = NBR_IDX[rod[p]];
        for (let i = 0; i < nbrs.length; i++) {
          if (board[nbrs[i]] === color) s -= 24;
        }
      }
      if (s > bestScore) {
        bestScore = s;
        bestIdx = idx;
      }
    }
    if (bestIdx !== -1) return bestIdx;
    // フォールバック
    for (let idx = 0; idx < NN; idx++) {
      const rod = getRodIndices(idx, color);
      if (rod && board[rod[0]] === EMPTY && board[rod[1]] === EMPTY && board[rod[2]] === EMPTY) {
        return idx;
      }
    }
    return -1;
  }

  // 通常フェーズ 1: 直前手の周囲で「アタリ救出」または「相手のアタリ石取り」
  const last = fb.lastIdx;
  if (last >= 0 && Math.random() < 0.84) {
    // 相手の石を取るチャンスを優先
    const lnbrs = NBR_IDX[last];
    for (let i = 0; i < lnbrs.length; i++) {
      const nb = lnbrs[i];
      if (board[nb] === opp) {
        const g = countGroupLibs(board, nb, 2);
        if (g.libs === 1 && g.lastLib !== fb.koIdx && board[g.lastLib] === EMPTY) {
          return g.lastLib;
        }
      }
    }
    // 直前手でアタリにされた自分の石を逃がす
    if (board[last] === opp) {
      for (let i = 0; i < lnbrs.length; i++) {
        const nb = lnbrs[i];
        if (board[nb] === color) {
          const g = countGroupLibs(board, nb, 2);
          if (g.libs === 1 && g.lastLib !== fb.koIdx && board[g.lastLib] === EMPTY) {
            // 逃げても即1呼吸点でないか軽く確認
            const esc = g.lastLib;
            if (!isTrueEyeFast(board, esc, color)) {
              const enbrs = NBR_IDX[esc];
              let empties = 0;
              let canCap = false;
              for (let j = 0; j < enbrs.length; j++) {
                const enb = enbrs[j];
                if (board[enb] === EMPTY) empties++;
                else if (board[enb] === opp) {
                  if (countGroupLibs(board, enb, 2).libs === 1) canCap = true;
                }
              }
              if (empties >= 1 || canCap) return esc;
            }
          }
        }
      }
    }
    // 直前手付近の3×3応答（団子・本眼・自殺回避）
    if (Math.random() < 0.62) {
      const lr = (last / N) | 0;
      const lc = last % N;
      let bestLocal = -1;
      let bestLS = -999;
      for (let dr = -1; dr <= 1; dr++) {
        const rr = lr + dr;
        if (rr < 0 || rr >= N) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const cc = lc + dc;
          if (cc < 0 || cc >= N) continue;
          const idx = rr * N + cc;
          if (board[idx] !== EMPTY || idx === fb.koIdx) continue;
          if (isTrueEyeFast(board, idx, color)) continue;
          if (formsDangoFast(board, idx, color)) continue;
          // 自己アタリ回避
          const nbrs = NBR_IDX[idx];
          let emptyN = 0;
          let capN = false;
          let fAlive = false;
          for (let j = 0; j < nbrs.length; j++) {
            const nb = nbrs[j];
            if (board[nb] === EMPTY) emptyN++;
            else if (board[nb] === opp && countGroupLibs(board, nb, 2).libs === 1) {
              capN = true;
            } else if (board[nb] === color && countGroupLibs(board, nb, 3).libs >= 2) {
              fAlive = true;
            }
          }
          if (!capN && emptyN === 0 && !fAlive) continue;
          if (!capN && emptyN === 1 && !fAlive && Math.random() < 0.78) continue;

          let s = Math.random() * 10 + (capN ? 16 : 0);
          if (dr === 0 || dc === 0) s += 1.5;
          if (s > bestLS) {
            bestLS = s;
            bestLocal = idx;
          }
        }
      }
      if (bestLocal !== -1) return bestLocal;
    }
  }

  // 通常フェーズ 2: 空点から高速ランダム（本眼・団子・自殺・自己アタリを回避）
  let emptyCount = 0;
  for (let idx = 0; idx < NN; idx++) {
    if (board[idx] === EMPTY) emptyListBuf[emptyCount++] = idx;
  }
  if (emptyCount === 0) return -1;

  const start = (Math.random() * emptyCount) | 0;
  const maxScan = Math.min(emptyCount, 28);
  let fallback = -1;

  for (let i = 0; i < maxScan; i++) {
    const idx = emptyListBuf[(start + i) % emptyCount];
    if (idx === fb.koIdx) continue;
    if (isTrueEyeFast(board, idx, color)) continue;
    if (fallback === -1) fallback = idx;
    if (formsDangoFast(board, idx, color)) continue;

    // 簡易自己アタリ判定
    const nbrs = NBR_IDX[idx];
    let empties = 0;
    let canCap = false;
    let hasSafeFriend = false;
    for (let j = 0; j < nbrs.length; j++) {
      const nb = nbrs[j];
      const nv = board[nb];
      if (nv === EMPTY) empties++;
      else if (nv === opp && countGroupLibs(board, nb, 2).libs === 1) {
        canCap = true;
      } else if (nv === color && countGroupLibs(board, nb, 3).libs >= 3) {
        hasSafeFriend = true;
      }
    }
    if (canCap || empties >= 2 || hasSafeFriend) {
      return idx;
    }
  }

  return fallback;
}

function runPlayout(rootBoard: FastBoard, maxSteps = 175): number {
  const fb = rootBoard.clone();
  for (let step = 0; step < maxSteps; step++) {
    if (fb.consecutivePasses >= 2) break;
    const mv = pickPlayoutMove(fb);
    if (mv === -1) {
      playMoveFast(fb, -1);
      continue;
    }
    const ok = playMoveFast(fb, mv);
    if (!ok) {
      playMoveFast(fb, -1);
    }
  }
  return scoreAreaFast(fb);
}

interface MctsNode {
  moveIdx: number; // -1 for root/pass
  parent: MctsNode | null;
  playerJustMoved: number; // 1=black, 2=white
  prior: number;
  visits: number;
  totalValue: number; // value from playerJustMoved's perspective
  children: MctsNode[];
  expanded: boolean;
}

function expandNode(node: MctsNode, fb: FastBoard, maxChildren = 12) {
  const color = fb.turn;
  const opp = color === BLACK ? WHITE : BLACK;
  const isRod = fb.moveNumber < SANSHIBO_MOVES;
  const scored: { idx: number; s: number }[] = [];

  if (isRod) {
    for (let idx = 0; idx < NN; idx++) {
      const rod = getRodIndices(idx, color);
      if (!rod) continue;
      if (fb.board[rod[0]] !== EMPTY || fb.board[rod[1]] !== EMPTY || fb.board[rod[2]] !== EMPTY) {
        continue;
      }
      const r = (idx / N) | 0;
      const c = idx % N;
      const dr = Math.min(r, N - 1 - r);
      const dc = Math.min(c, N - 1 - c);
      let s = 0;
      if (dr >= 2 && dr <= 3) s += 16;
      else if (dr === 4) s += 8;
      if (dc >= 2 && dc <= 3) s += 16;
      else if (dc === 4) s += 8;
      for (let p = 0; p < 3; p++) {
        const nbrs = NBR_IDX[rod[p]];
        for (let i = 0; i < nbrs.length; i++) {
          if (fb.board[nbrs[i]] === color) s -= 30;
        }
      }
      scored.push({ idx, s: s + Math.random() * 2 });
    }
  } else {
    const last = fb.lastIdx;
    const lr = last >= 0 ? (last / N) | 0 : 6;
    const lc = last >= 0 ? last % N : 6;
    for (let idx = 0; idx < NN; idx++) {
      if (fb.board[idx] !== EMPTY || idx === fb.koIdx) continue;
      if (isTrueEyeFast(fb.board, idx, color)) continue;
      const dango = formsDangoFast(fb.board, idx, color);

      const nbrs = NBR_IDX[idx];
      let empties = 0;
      let canCap = 0;
      let saveAtari = 0;
      let makeAtari = 0;
      let adjF = 0;
      let adjO = 0;

      for (let i = 0; i < nbrs.length; i++) {
        const nb = nbrs[i];
        const nv = fb.board[nb];
        if (nv === EMPTY) empties++;
        else if (nv === opp) {
          adjO++;
          const g = countGroupLibs(fb.board, nb, 3);
          if (g.libs === 1) canCap += 20 + g.size * 10;
          else if (g.libs === 2) makeAtari += 7 + g.size * 2;
        } else {
          adjF++;
          const g = countGroupLibs(fb.board, nb, 2);
          if (g.libs === 1) saveAtari += 18 + g.size * 8;
        }
      }

      if (dango && canCap < 30) continue;

      const r = (idx / N) | 0;
      const c = idx % N;
      const dEdge = Math.min(Math.min(r, N - 1 - r), Math.min(c, N - 1 - c));
      let s = canCap + saveAtari + makeAtari;
      if (empties === 0 && canCap === 0 && adjF === 0) continue;
      if (dEdge === 0 && canCap === 0 && saveAtari === 0) s -= 12;
      else if (dEdge === 2 || dEdge === 3) s += 5;

      if (last >= 0) {
        const d = Math.abs(r - lr) + Math.abs(c - lc);
        if (d <= 2) s += 8;
        else if (d <= 4) s += 4;
      }
      if (adjO > 0 && adjF === 0) s += 3;
      if (adjF >= 3 && adjO === 0) s -= 10;
      if (empties >= 2) s += 2;
      scored.push({ idx, s: s + Math.random() * 0.8 });
    }
  }

  scored.sort((a, b) => b.s - a.s);
  const top = scored.slice(0, maxChildren);
  if (top.length === 0) {
    node.children.push({
      moveIdx: -1,
      parent: node,
      playerJustMoved: color,
      prior: 1,
      visits: 0,
      totalValue: 0,
      children: [],
      expanded: false,
    });
    node.expanded = true;
    return;
  }

  // Softmax prior
  const maxS = top[0].s;
  let sumExp = 0;
  const exps = top.map((t) => {
    const e = Math.exp((t.s - maxS) / 10);
    sumExp += e;
    return e;
  });

  for (let i = 0; i < top.length; i++) {
    node.children.push({
      moveIdx: top[i].idx,
      parent: node,
      playerJustMoved: color,
      prior: exps[i] / sumExp,
      visits: 0,
      totalValue: 0,
      children: [],
      expanded: false,
    });
  }
  node.expanded = true;
}

function selectChildPuct(node: MctsNode, cPuct = 1.38): MctsNode {
  const sqrtN = Math.sqrt(Math.max(1, node.visits));
  let best = node.children[0];
  let bestUct = -Infinity;

  for (let i = 0; i < node.children.length; i++) {
    const ch = node.children[i];
    // 未訪問ノードは prior 重み付きの中立期待値で優先探索
    const q = ch.visits === 0 ? 0.48 : ch.totalValue / ch.visits;
    const u = cPuct * ch.prior * (sqrtN / (1 + ch.visits));
    const score = q + u;
    if (score > bestUct) {
      bestUct = score;
      best = ch;
    }
  }
  return best;
}

function rewardFromScore(
  areaDiffBlackMinusWhite: number,
  perspectiveColor: number,
): number {
  const signed =
    perspectiveColor === BLACK ? areaDiffBlackMinusWhite : -areaDiffBlackMinusWhite;
  const win = signed > 0 ? 1 : signed < 0 ? 0 : 0.5;
  // 勝ち負けだけでなく目差シグモイドも少し混ぜることで、優勢・劣勢でも最善のヨセを追う
  const marginBonus = 1 / (1 + Math.exp(-signed / 10));
  return 0.72 * win + 0.28 * marginBonus;
}

export interface MctsCandidate {
  r: number;
  c: number;
  heuristicScore: number;
}

export interface MctsResult {
  bestMove: Point;
  winRate: number;
  visits: number;
  totalSimulations: number;
}

/**
 * 強い好形ヒューリスティック事前確率を用いた PUCT モンテカルロ木探索（上級CPU用）
 */
export function runMctsSearch(
  state: GameState,
  candidates: MctsCandidate[],
  timeBudgetMs = 340,
  maxSimulations = 460,
): MctsResult {
  const rootFb = fromGameState(state);
  const rootColor = rootFb.turn;
  const isRod = rootFb.moveNumber < SANSHIBO_MOVES;
  const root: MctsNode = {
    moveIdx: -1,
    parent: null,
    playerJustMoved: rootColor === BLACK ? WHITE : BLACK,
    prior: 1,
    visits: 0,
    totalValue: 0,
    children: [],
    expanded: true,
  };

  // ルート候補はヒューリスティック上位（団子排除済み・好形候補）から構築
  const rootLimit = Math.min(isRod ? 10 : 12, candidates.length);
  const topCands = candidates.slice(0, rootLimit);
  const maxS = topCands[0].heuristicScore;
  const temp = isRod ? 14 : 15;
  let sumExp = 0;
  const weights = topCands.map((c) => {
    const e = Math.exp(Math.max(-8, (c.heuristicScore - maxS) / temp));
    sumExp += e;
    return e;
  });

  for (let i = 0; i < topCands.length; i++) {
    root.children.push({
      moveIdx: topCands[i].r * N + topCands[i].c,
      parent: root,
      playerJustMoved: rootColor,
      prior: weights[i] / sumExp,
      visits: 0,
      totalValue: 0,
      children: [],
      expanded: false,
    });
  }

  const deadline = Date.now() + timeBudgetMs;
  let sims = 0;

  while (sims < maxSimulations) {
    if (sims > 0 && (sims & 15) === 0 && Date.now() >= deadline) {
      break;
    }

    const fb = rootFb.clone();
    let node = root;

    // Selection
    while (node.expanded && node.children.length > 0 && fb.consecutivePasses < 2) {
      const child = selectChildPuct(node, 1.24);
      const ok = playMoveFast(fb, child.moveIdx);
      if (!ok) {
        child.prior = 0;
        child.visits += 100;
        break;
      }
      node = child;
      if (node.visits === 0) break;
    }

    // Expansion
    if (node.visits >= 2 && !node.expanded && fb.consecutivePasses < 2) {
      expandNode(node, fb, 10);
      if (node.children.length > 0) {
        const child = selectChildPuct(node, 1.24);
        if (playMoveFast(fb, child.moveIdx)) {
          node = child;
        }
      }
    }

    // Simulation (tactical playout)
    const maxPlayoutSteps = fb.moveNumber > 110 ? 95 : 165;
    const scoreDiff = runPlayout(fb, maxPlayoutSteps);

    // Backpropagation
    let cur: MctsNode | null = node;
    while (cur !== null) {
      cur.visits++;
      if (cur.parent !== null) {
        cur.totalValue += rewardFromScore(scoreDiff, cur.playerJustMoved);
      }
      cur = cur.parent;
    }

    sims++;
  }

  // 最善手選択: 訪問数と実戦勝率を重視（強い好形候補の中から実際に勝率の高い手を選ぶ）
  let bestChild = root.children[0];
  let bestScore = -Infinity;
  for (let i = 0; i < root.children.length; i++) {
    const ch = root.children[i];
    if (ch.visits === 0) continue;
    const winRate = ch.totalValue / ch.visits;
    const priorBonus = ch.prior * (isRod ? 0.08 : 0.04);
    const score = winRate + priorBonus + Math.log1p(ch.visits) * 0.055;
    if (score > bestScore) {
      bestScore = score;
      bestChild = ch;
    }
  }

  const bestIdx = bestChild.moveIdx >= 0 ? bestChild.moveIdx : topCands[0].r * N + topCands[0].c;
  return {
    bestMove: {
      r: (bestIdx / N) | 0,
      c: bestIdx % N,
    },
    winRate: bestChild.visits > 0 ? bestChild.totalValue / bestChild.visits : 0.5,
    visits: bestChild.visits,
    totalSimulations: sims,
  };
}

/**
 * 終局直前にパスすべきか MCTS シミュレーションで確認
 */
export function evaluateColorLabel(color: Color): number {
  return color === 'black' ? BLACK : WHITE;
}
