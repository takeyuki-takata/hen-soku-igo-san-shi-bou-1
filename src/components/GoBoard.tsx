import React, { useMemo, useRef, useState } from 'react';
import { isSanshiboMove, validateMove } from '../game/engine';
import { buildSanshiboPaths } from '../game/rodPath';
import {
  BOARD_SIZE,
  COL_LABELS,
  GameState,
  MoveValidation,
  Point,
  Rod,
  STAR_POINTS,
  TerritoryResult,
} from '../game/types';

import BOARD_TEXTURE_URL from '../assets/images/kaya_go_board_wood_1797712157919.jpg';

// SVG 仮想座標系（13×13盤）
const CELL = 44; // 交点間隔
const PADDING = 42; // 盤端余白（座標ラベル含む）
const GRID_SPAN = (BOARD_SIZE - 1) * CELL; // 528
const VIEW_SIZE = GRID_SPAN + PADDING * 2; // 612
const STONE_R = CELL * 0.458; // 20.15 -> 隣石と上品な余白を残しつつ立体感のあるサイズ
const ROD_PATHS = buildSanshiboPaths(CELL, STONE_R, 0.45, 0.31);

interface GoBoardProps {
  state: GameState;
  interactive: boolean;
  isTouchPreviewMode?: boolean;
  selectedPreview: Point | null;
  onSelectPreview: (pt: Point | null) => void;
  onAttemptMove: (r: number, c: number) => void;
  onInvalidMove: (validation: MoveValidation) => void;
  scoringResult: TerritoryResult | null;
  onToggleDeadGroup?: (r: number, c: number) => void;
  showCoordinates?: boolean;
  recentCaptures: Point[];
  captureBurstKey: number;
}

function getCoord(r: number, c: number) {
  return {
    x: PADDING + c * CELL,
    y: PADDING + r * CELL,
  };
}

function getRodTransform(r: number, c: number, orientation: Rod['orientation']) {
  const center = getCoord(r, c);
  const rotate = orientation === 'vertical' ? ' rotate(90)' : '';
  return {
    cx: center.x,
    cy: center.y,
    transform: `translate(${center.x} ${center.y})${rotate}`,
  };
}

function getRodCells(r: number, c: number, orientation: Rod['orientation']): Point[] {
  if (orientation === 'horizontal') {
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

export const GoBoard: React.FC<GoBoardProps> = ({
  state,
  interactive,
  selectedPreview,
  onSelectPreview,
  onAttemptMove,
  onInvalidMove,
  scoringResult,
  onToggleDeadGroup,
  showCoordinates = true,
  recentCaptures,
  captureBurstKey,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverPt, setHoverPt] = useState<Point | null>(null);
  const lastPointerTypeRef = useRef<string>('mouse');

  const isRodTurn = isSanshiboMove(state.moveNumber);

  // 三子棒に含まれる座標セット（通常碁石として二重描画しない）
  const rodCellSet = useMemo(() => {
    const set = new Set<number>();
    for (const rod of state.rods) {
      if (rod.orientation === 'horizontal') {
        set.add(rod.r * BOARD_SIZE + (rod.c - 1));
        set.add(rod.r * BOARD_SIZE + rod.c);
        set.add(rod.r * BOARD_SIZE + (rod.c + 1));
      } else {
        set.add((rod.r - 1) * BOARD_SIZE + rod.c);
        set.add(rod.r * BOARD_SIZE + rod.c);
        set.add((rod.r + 1) * BOARD_SIZE + rod.c);
      }
    }
    return set;
  }, [state.rods]);

  // 表示するプレビュー位置（タッチ確定待ちの選択位置を優先）
  const activePreviewPt = interactive ? (selectedPreview ?? hoverPt) : null;
  const previewValidation = useMemo(() => {
    if (!activePreviewPt || state.phase !== 'playing') return null;
    return validateMove(state, activePreviewPt.r, activePreviewPt.c);
  }, [activePreviewPt, state]);

  const pointFromClient = (clientX: number, clientY: number): Point | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const sx = ((clientX - rect.left) / rect.width) * VIEW_SIZE;
    const sy = ((clientY - rect.top) / rect.height) * VIEW_SIZE;
    const c = Math.round((sx - PADDING) / CELL);
    const r = Math.round((sy - PADDING) / CELL);
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return null;
    // 盤外へ極端に離れたタップは無視
    const snap = getCoord(r, c);
    if (Math.abs(sx - snap.x) > CELL * 0.58 || Math.abs(sy - snap.y) > CELL * 0.58) {
      return null;
    }
    return { r, c };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    lastPointerTypeRef.current = e.pointerType;
    if (e.pointerType === 'touch') return;
    if (!interactive || state.phase !== 'playing') {
      if (hoverPt) setHoverPt(null);
      return;
    }
    const pt = pointFromClient(e.clientX, e.clientY);
    if (
      pt?.r !== hoverPt?.r ||
      pt?.c !== hoverPt?.c
    ) {
      setHoverPt(pt);
    }
  };

  const handlePointerLeave = () => {
    setHoverPt(null);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    lastPointerTypeRef.current = e.pointerType;
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = pointFromClient(e.clientX, e.clientY);
    if (!pt) {
      onSelectPreview(null);
      return;
    }

    // 終局後の死に石手動調整モード
    if (state.phase === 'ended' && scoringResult && onToggleDeadGroup) {
      if (state.board[pt.r][pt.c] !== null) {
        onToggleDeadGroup(pt.r, pt.c);
      }
      return;
    }

    if (!interactive || state.phase !== 'playing') return;

    const isTouch = lastPointerTypeRef.current === 'touch';

    // スマホ（タッチ）操作: 1回目タップで位置確認プレビュー、2回目タップで確定
    if (isTouch) {
      const samePoint =
        selectedPreview &&
        selectedPreview.r === pt.r &&
        selectedPreview.c === pt.c;
      const validation = validateMove(state, pt.r, pt.c);

      if (!validation.valid) {
        onSelectPreview(pt);
        onInvalidMove(validation);
        return;
      }

      if (samePoint) {
        onSelectPreview(null);
        onAttemptMove(pt.r, pt.c);
      } else {
        onSelectPreview(pt);
      }
      return;
    }

    // PC（マウス）操作: 1クリックで即着手（プレビューはホバーで確認）
    const validation = validateMove(state, pt.r, pt.c);
    if (!validation.valid) {
      onInvalidMove(validation);
      return;
    }
    onSelectPreview(null);
    onAttemptMove(pt.r, pt.c);
  };

  const isRodDead = (rod: Rod) => {
    if (!scoringResult) return false;
    return scoringResult.deadMap[rod.r]?.[rod.c] ?? false;
  };

  const isLastMoveAt = (r: number, c: number) =>
    state.lastMove &&
    state.lastMove.type !== 'pass' &&
    state.lastMove.r === r &&
    state.lastMove.c === c;

  return (
    <div
      className="relative w-full select-none rounded-md p-[4px] sm:p-[6px]"
      style={{
        background: 'linear-gradient(145deg, #a77a3a 0%, #865d28 50%, #6e491d 100%)',
        boxShadow:
          '0 18px 36px -14px rgba(42, 28, 12, 0.36), 0 4px 10px -2px rgba(42, 28, 12, 0.22), inset 0 1px 0 rgba(255, 232, 185, 0.35)',
      }}
    >
      <div
        className="relative w-full overflow-hidden rounded-[2px]"
        style={{
          backgroundColor: '#d4a359',
          boxShadow: 'inset 0 0 0 1px rgba(62, 40, 14, 0.28)',
        }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
          className={`block h-auto w-full touch-manipulation ${
            state.phase === 'ended'
              ? 'cursor-pointer'
              : interactive
                ? 'cursor-pointer'
                : 'cursor-default'
          }`}
          role="img"
          aria-label="13路盤の三子棒囲碁盤"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onClick={handleClick}
        >
          <defs>
            {/* 榧盤の木目画像パターン（読み込み失敗時のフォールバックは下地背景色） */}
            <pattern
              id="kayaWoodPattern"
              patternUnits="userSpaceOnUse"
              width={VIEW_SIZE}
              height={VIEW_SIZE}
            >
              <image
                href={BOARD_TEXTURE_URL}
                x="0"
                y="0"
                width={VIEW_SIZE}
                height={VIEW_SIZE}
                preserveAspectRatio="xMidYMid slice"
              />
            </pattern>

            {/* 盤面の柔らかな立体光影 */}
            <radialGradient id="boardVignette" cx="35%" cy="28%" r="80%">
              <stop offset="0%" stopColor="#fff4d6" stopOpacity="0.14" />
              <stop offset="65%" stopColor="#d49e4c" stopOpacity="0" />
              <stop offset="100%" stopColor="#4f320d" stopOpacity="0.18" />
            </radialGradient>

            {/* 黒石（那智黒石）の立体グラデーション */}
            <radialGradient id="blackStoneGrad" cx="34%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#696e75" />
              <stop offset="22%" stopColor="#2e3136" />
              <stop offset="70%" stopColor="#141618" />
              <stop offset="100%" stopColor="#07080a" />
            </radialGradient>

            {/* 白石（本蛤碁石）の立体グラデーション */}
            <radialGradient id="whiteStoneGrad" cx="34%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="52%" stopColor="#f4f0e7" />
              <stop offset="82%" stopColor="#dfd8c8" />
              <stop offset="100%" stopColor="#bdb39f" />
            </radialGradient>

            {/* 三子棒シルエット用クリップパス（光沢や陰影が外縁からはみ出すのを完全防止） */}
            <clipPath id="sanshiboClip">
              <path d={ROD_PATHS.outline} />
            </clipPath>

            {/* 黒三子棒（ベース陰影） */}
            <linearGradient id="blackRodGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#4c5158" />
              <stop offset="18%" stopColor="#282b30" />
              <stop offset="48%" stopColor="#17191c" />
              <stop offset="82%" stopColor="#0d0e11" />
              <stop offset="100%" stopColor="#060708" />
            </linearGradient>

            {/* 黒三子棒の各こぶ（3球面）に当たる柔らかな立体ハイライト */}
            <radialGradient id="blackRodLobeGlow" cx="44%" cy="32%" r="62%">
              <stop offset="0%" stopColor="#7a828e" stopOpacity="0.46" />
              <stop offset="38%" stopColor="#424750" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#141619" stopOpacity="0" />
            </radialGradient>

            {/* 黒三子棒・両端に向かって自然に溶ける光沢グラデーション */}
            <linearGradient id="blackHighlightFade" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#e8edf4" stopOpacity="0" />
              <stop offset="12%" stopColor="#e8edf4" stopOpacity="0.42" />
              <stop offset="50%" stopColor="#f1f5fa" stopOpacity="0.52" />
              <stop offset="88%" stopColor="#e8edf4" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#e8edf4" stopOpacity="0" />
            </linearGradient>

            {/* 白三子棒（本蛤の温もりと立体陰影） */}
            <linearGradient id="whiteRodGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="28%" stopColor="#f6f2e8" />
              <stop offset="64%" stopColor="#e6dfd0" />
              <stop offset="88%" stopColor="#d2c8b4" />
              <stop offset="100%" stopColor="#bab09a" />
            </linearGradient>

            {/* 白三子棒の各こぶ（3球面）の柔らかな丸み光沢 */}
            <radialGradient id="whiteRodLobeGlow" cx="44%" cy="32%" r="64%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
              <stop offset="46%" stopColor="#fbf8f1" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#efe8da" stopOpacity="0" />
            </radialGradient>

            {/* 白三子棒・両端が柔らかく消える光沢リボン */}
            <linearGradient id="whiteHighlightFade" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="14%" stopColor="#ffffff" stopOpacity="0.72" />
              <stop offset="50%" stopColor="#ffffff" stopOpacity="0.92" />
              <stop offset="86%" stopColor="#ffffff" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>

            {/* 白三子棒・反対側の奥行きを演出するごく淡い縁の陰り */}
            <linearGradient id="whiteRodBackShade" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#8d806b" stopOpacity="0" />
              <stop offset="58%" stopColor="#8d806b" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#6f624e" stopOpacity="0.3" />
            </linearGradient>

            {/* なめらかな艶にぼかす軽量フィルタ */}
            <filter id="rodGlossBlur" x="-12%" y="-35%" width="124%" height="170%">
              <feGaussianBlur stdDeviation="1.15" />
            </filter>

            {/* 立体的な落ち影フィルタ */}
            <filter id="pieceShadow" x="-18%" y="-18%" width="145%" height="145%">
              <feDropShadow
                dx="1.8"
                dy="2.6"
                stdDeviation="2.1"
                floodColor="#221506"
                floodOpacity="0.46"
              />
            </filter>

            <filter id="rodShadow" x="-14%" y="-18%" width="136%" height="145%">
              <feDropShadow
                dx="2.0"
                dy="2.8"
                stdDeviation="2.4"
                floodColor="#1e1205"
                floodOpacity="0.46"
              />
            </filter>
          </defs>

          {/* 盤面ベース */}
          <rect x="0" y="0" width={VIEW_SIZE} height={VIEW_SIZE} fill="#d7a65c" />
          <rect
            x="0"
            y="0"
            width={VIEW_SIZE}
            height={VIEW_SIZE}
            fill="url(#kayaWoodPattern)"
          />
          <rect
            x="0"
            y="0"
            width={VIEW_SIZE}
            height={VIEW_SIZE}
            fill="url(#boardVignette)"
          />

          {/* 座標ラベル */}
          {showCoordinates && (
            <g
              fill="#4d3515"
              fillOpacity="0.72"
              fontSize="11.5"
              fontWeight="600"
              textAnchor="middle"
              dominantBaseline="central"
              style={{ pointerEvents: 'none' }}
            >
              {COL_LABELS.map((label, c) => {
                const x = PADDING + c * CELL;
                return (
                  <React.Fragment key={label}>
                    <text x={x} y={18}>
                      {label}
                    </text>
                    <text x={x} y={VIEW_SIZE - 18}>
                      {label}
                    </text>
                  </React.Fragment>
                );
              })}
              {Array.from({ length: BOARD_SIZE }, (_, r) => {
                const y = PADDING + r * CELL;
                const num = BOARD_SIZE - r;
                return (
                  <React.Fragment key={num}>
                    <text x={18} y={y}>
                      {num}
                    </text>
                    <text x={VIEW_SIZE - 18} y={y}>
                      {num}
                    </text>
                  </React.Fragment>
                );
              })}
            </g>
          )}

          {/* 罫線（13×13） */}
          <g stroke="#2a1d0d" strokeOpacity="0.86" strokeLinecap="square">
            {Array.from({ length: BOARD_SIZE }, (_, i) => {
              const pos = PADDING + i * CELL;
              const isEdge = i === 0 || i === BOARD_SIZE - 1;
              const sw = isEdge ? 1.7 : 1.08;
              return (
                <React.Fragment key={i}>
                  <line
                    x1={PADDING}
                    y1={pos}
                    x2={PADDING + GRID_SPAN}
                    y2={pos}
                    strokeWidth={sw}
                  />
                  <line
                    x1={pos}
                    y1={PADDING}
                    x2={pos}
                    y2={PADDING + GRID_SPAN}
                    strokeWidth={sw}
                  />
                </React.Fragment>
              );
            })}
          </g>

          {/* 星（9点） */}
          <g fill="#221608">
            {STAR_POINTS.map((sp) => {
              const { x, y } = getCoord(sp.r, sp.c);
              return (
                <circle
                  key={`${sp.r}-${sp.c}`}
                  cx={x}
                  cy={y}
                  r={sp.r === 6 && sp.c === 6 ? 4.0 : 3.5}
                />
              );
            })}
          </g>

          {/* 取られた石の瞬間波紋エフェクト */}
          {recentCaptures.length > 0 && (
            <g key={captureBurstKey} style={{ pointerEvents: 'none' }}>
              {recentCaptures.map((pt) => {
                const { x, y } = getCoord(pt.r, pt.c);
                return (
                  <circle
                    key={`cap-${pt.r}-${pt.c}`}
                    cx={x}
                    cy={y}
                    r={STONE_R * 0.92}
                    fill="none"
                    stroke="#b43f2f"
                    strokeWidth="2.2"
                    className="animate-capture-burst"
                  />
                );
              })}
            </g>
          )}

          {/* 終局時：地（空点）のマーカー */}
          {scoringResult && (
            <g style={{ pointerEvents: 'none' }}>
              {scoringResult.territoryMap.map((row, r) =>
                row.map((owner, c) => {
                  if (!owner || owner === 'dame') return null;
                  if (state.board[r][c] !== null && !scoringResult.deadMap[r][c]) {
                    return null;
                  }
                  const { x, y } = getCoord(r, c);
                  const size = 13;
                  return (
                    <g key={`t-${r}-${c}`}>
                      <rect
                        x={x - size / 2}
                        y={y - size / 2}
                        width={size}
                        height={size}
                        rx={1.2}
                        fill={owner === 'black' ? '#1c1a17' : '#faf8f2'}
                        stroke={owner === 'black' ? '#1c1a17' : '#574b39'}
                        strokeWidth={owner === 'black' ? 0.8 : 1.0}
                        fillOpacity={owner === 'black' ? 0.78 : 0.88}
                      />
                      <circle
                        cx={x}
                        cy={y}
                        r={3.2}
                        fill={owner === 'black' ? '#111214' : '#ffffff'}
                        fillOpacity={0.9}
                      />
                    </g>
                  );
                }),
              )}
            </g>
          )}

          {/* 三子棒（3連結くびれフォルム）の描画 */}
          <g>
            {state.rods.map((rod) => {
              const tf = getRodTransform(rod.r, rod.c, rod.orientation);
              const isBlack = rod.color === 'black';
              const dead = isRodDead(rod);
              const isLast = isLastMoveAt(rod.r, rod.c);
              const rodCells = getRodCells(rod.r, rod.c, rod.orientation);
              return (
                <g
                  key={rod.id}
                  className="animate-rod-pop"
                  opacity={dead ? 0.44 : 1}
                  style={{ pointerEvents: 'none' }}
                >
                  {/* 影付きのくびれ三子棒本体 */}
                  <g filter="url(#rodShadow)">
                    <g transform={tf.transform}>
                      {/* ベース色 */}
                      <path
                        d={ROD_PATHS.outline}
                        fill={isBlack ? 'url(#blackRodGrad)' : 'url(#whiteRodGrad)'}
                      />

                      {/* クリップ内側：3球面の丸みハイライト・柔らかな連続光沢・立体ベベル */}
                      <g clipPath="url(#sanshiboClip)">
                        {[-CELL, 0, CELL].map((offsetX) => (
                          <circle
                            key={offsetX}
                            cx={offsetX}
                            cy={-STONE_R * 0.14}
                            r={STONE_R * 0.96}
                            fill={
                              isBlack
                                ? 'url(#blackRodLobeGlow)'
                                : 'url(#whiteRodLobeGlow)'
                            }
                          />
                        ))}

                        {!isBlack && (
                          <path
                            d={ROD_PATHS.outline}
                            fill="url(#whiteRodBackShade)"
                          />
                        )}

                        {/* 柔らかく滲む下層グロス */}
                        <path
                          d={ROD_PATHS.highlight}
                          fill="none"
                          stroke={
                            isBlack
                              ? 'url(#blackHighlightFade)'
                              : 'url(#whiteHighlightFade)'
                          }
                          strokeWidth={isBlack ? 4.4 : 4.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          filter="url(#rodGlossBlur)"
                          opacity={isBlack ? 0.58 : 0.72}
                        />

                        {/* 繊細な芯の光沢ハイライト */}
                        <path
                          d={ROD_PATHS.highlight}
                          fill="none"
                          stroke={
                            isBlack
                              ? 'url(#blackHighlightFade)'
                              : 'url(#whiteHighlightFade)'
                          }
                          strokeWidth={isBlack ? 2.0 : 2.3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={isBlack ? 0.85 : 0.95}
                        />

                        {/* 内縁の厚み（環境遮蔽） */}
                        <path
                          d={ROD_PATHS.outline}
                          fill="none"
                          stroke={isBlack ? '#050608' : '#8b7e68'}
                          strokeOpacity={isBlack ? 0.42 : 0.24}
                          strokeWidth={2.4}
                          strokeLinejoin="round"
                        />
                      </g>

                      {/* 端正な外縁ライン */}
                      <path
                        d={ROD_PATHS.outline}
                        fill="none"
                        stroke={isBlack ? '#050608' : '#afa38c'}
                        strokeWidth={0.85}
                        strokeLinejoin="round"
                      />
                    </g>
                  </g>

                  {/* 最終手マーカー */}
                  {isLast && !scoringResult && (
                    <circle
                      cx={tf.cx}
                      cy={tf.cy}
                      r={6.4}
                      fill="none"
                      stroke="#d04835"
                      strokeWidth={2.4}
                    />
                  )}

                  {/* 死に石マーカー（3つの交点すべてに×印） */}
                  {dead &&
                    rodCells.map((pt) => {
                      const p = getCoord(pt.r, pt.c);
                      return (
                        <g
                          key={`dead-${rod.id}-${pt.r}-${pt.c}`}
                          stroke="#c93626"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                        >
                          <line x1={p.x - 8.5} y1={p.y - 8.5} x2={p.x + 8.5} y2={p.y + 8.5} />
                          <line x1={p.x + 8.5} y1={p.y - 8.5} x2={p.x - 8.5} y2={p.y + 8.5} />
                        </g>
                      );
                    })}
                </g>
              );
            })}
          </g>

          {/* 通常の碁石 */}
          <g>
            {state.board.map((row, r) =>
              row.map((cell, c) => {
                if (!cell) return null;
                if (rodCellSet.has(r * BOARD_SIZE + c)) return null;
                const { x, y } = getCoord(r, c);
                const isBlack = cell === 'black';
                const dead = scoringResult?.deadMap[r]?.[c] ?? false;
                const isLast = isLastMoveAt(r, c);
                return (
                  <g
                    key={`s-${r}-${c}`}
                    className="animate-stone-pop"
                    opacity={dead ? 0.36 : 1}
                    style={{ pointerEvents: 'none' }}
                  >
                    <g filter="url(#pieceShadow)">
                      <circle
                        cx={x}
                        cy={y}
                        r={STONE_R}
                        fill={
                          isBlack
                            ? 'url(#blackStoneGrad)'
                            : 'url(#whiteStoneGrad)'
                        }
                        stroke={isBlack ? '#08090a' : '#b2a895'}
                        strokeWidth={0.85}
                      />
                    </g>

                    {/* 白石の繊細な蛤縞 */}
                    {!isBlack && (
                      <g
                        stroke="#b6aa93"
                        strokeOpacity="0.22"
                        strokeWidth="0.9"
                        fill="none"
                      >
                        <path
                          d={`M ${x - STONE_R * 0.7} ${y - 4} Q ${x} ${y - 7} ${x + STONE_R * 0.7} ${y - 4}`}
                        />
                        <path
                          d={`M ${x - STONE_R * 0.78} ${y + 3} Q ${x} ${y} ${x + STONE_R * 0.78} ${y + 3}`}
                        />
                      </g>
                    )}

                    {/* 最終手マーカー */}
                    {isLast && !scoringResult && (
                      <circle
                        cx={x}
                        cy={y}
                        r={6.2}
                        fill="none"
                        stroke="#d04835"
                        strokeWidth={2.3}
                      />
                    )}

                    {/* 死に石マーカー */}
                    {dead && (
                      <g stroke="#b43f2f" strokeWidth="2.5" strokeLinecap="round">
                        <line x1={x - 7} y1={y - 7} x2={x + 7} y2={y + 7} />
                        <line x1={x + 7} y1={y - 7} x2={x - 7} y2={y + 7} />
                      </g>
                    )}
                  </g>
                );
              }),
            )}
          </g>

          {/* ホバー / タップ確認プレビュー */}
          {previewValidation && activePreviewPt && !scoringResult && (
            <g style={{ pointerEvents: 'none' }}>
              {isRodTurn && previewValidation.orientation ? (
                (() => {
                  const tf = getRodTransform(
                    activePreviewPt.r,
                    activePreviewPt.c,
                    previewValidation.orientation,
                  );
                  const isBlack = state.turn === 'black';
                  if (previewValidation.valid) {
                    return (
                      <g>
                        <g transform={tf.transform}>
                          <path
                            d={ROD_PATHS.outline}
                            fill={isBlack ? '#15171a' : '#faf7f0'}
                            fillOpacity={isBlack ? 0.56 : 0.68}
                            stroke={isBlack ? '#faf7f0' : '#3a3022'}
                            strokeOpacity={0.78}
                            strokeWidth={1.6}
                            strokeDasharray="5 3"
                          />
                        </g>
                        <circle
                          cx={tf.cx}
                          cy={tf.cy}
                          r={4.2}
                          fill={selectedPreview ? '#b43f2f' : '#ffffff'}
                          fillOpacity={0.85}
                        />
                      </g>
                    );
                  }
                  return (
                    <g>
                      <g transform={tf.transform}>
                        <path
                          d={ROD_PATHS.outline}
                          fill="#b43f2f"
                          fillOpacity="0.2"
                          stroke="#b43f2f"
                          strokeOpacity="0.9"
                          strokeWidth={2}
                          strokeDasharray="5 3"
                        />
                      </g>
                      <g stroke="#b43f2f" strokeWidth="2.8" strokeLinecap="round">
                        <line
                          x1={tf.cx - 8}
                          y1={tf.cy - 8}
                          x2={tf.cx + 8}
                          y2={tf.cy + 8}
                        />
                        <line
                          x1={tf.cx + 8}
                          y1={tf.cy - 8}
                          x2={tf.cx - 8}
                          y2={tf.cy + 8}
                        />
                      </g>
                    </g>
                  );
                })()
              ) : (
                (() => {
                  const { x, y } = getCoord(
                    activePreviewPt.r,
                    activePreviewPt.c,
                  );
                  const isBlack = state.turn === 'black';
                  if (previewValidation.valid) {
                    return (
                      <g>
                        <circle
                          cx={x}
                          cy={y}
                          r={STONE_R}
                          fill={isBlack ? '#15171a' : '#faf7f0'}
                          fillOpacity={isBlack ? 0.52 : 0.65}
                          stroke={isBlack ? '#faf7f0' : '#3a3022'}
                          strokeOpacity={0.7}
                          strokeWidth={1.5}
                          strokeDasharray="4 3"
                        />
                        {selectedPreview && (
                          <circle
                            cx={x}
                            cy={y}
                            r={4}
                            fill="#b43f2f"
                            fillOpacity={0.9}
                          />
                        )}
                      </g>
                    );
                  }
                  return (
                    <g>
                      <circle
                        cx={x}
                        cy={y}
                        r={STONE_R * 0.88}
                        fill="#b43f2f"
                        fillOpacity="0.22"
                        stroke="#b43f2f"
                        strokeWidth={2}
                      />
                      <g stroke="#b43f2f" strokeWidth="2.5" strokeLinecap="round">
                        <line x1={x - 7} y1={y - 7} x2={x + 7} y2={y + 7} />
                        <line x1={x + 7} y1={y - 7} x2={x - 7} y2={y + 7} />
                      </g>
                    </g>
                  );
                })()
              )}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};
