import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GoBoard } from './components/GoBoard';
import { RulesModal } from './components/RulesModal';
import { ScoreModal } from './components/ScoreModal';
import { SettingsPanel } from './components/SettingsPanel';
import { chooseAiMove } from './game/ai';
import {
  applyMove,
  applyPass,
  createInitialGameState,
  isSanshiboMove,
  undoPlies,
  validateMove,
} from './game/engine';
import { calculateScore, toggleGroupDead } from './game/scoring';
import { soundManager } from './game/sound';
import {
  Color,
  Difficulty,
  GameMode,
  GameState,
  HandicapCount,
  INVALID_REASON_MESSAGES,
  MoveValidation,
  Point,
  SANSHIBO_MOVES,
  TerritoryResult,
  formatCoord,
} from './game/types';

function StoneMark({ color, size = 16 }: { color: Color; size?: number }) {
  const isBlack = color === 'black';
  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0 rounded-full"
      style={{
        width: size,
        height: size,
        background: isBlack
          ? 'radial-gradient(circle at 32% 28%, #636870 0%, #1d1f22 48%, #090a0b 100%)'
          : 'radial-gradient(circle at 32% 28%, #ffffff 0%, #f3efe6 58%, #c9bfaa 100%)',
        boxShadow: isBlack
          ? '0 1px 2px rgba(0,0,0,0.38)'
          : '0 1px 2px rgba(45,35,20,0.28), inset 0 0 0 1px rgba(130,118,96,0.45)',
      }}
    />
  );
}

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: '初級',
  medium: '中級',
  hard: '上級',
};

export default function App() {
  const [mode, setMode] = useState<GameMode>('cpu');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [handicap, setHandicap] = useState<HandicapCount>(0);
  const [playerColor, setPlayerColor] = useState<Color>('black');

  const [gameState, setGameState] = useState<GameState>(() =>
    createInitialGameState(0),
  );
  const [isCpuThinking, setIsCpuThinking] = useState(false);
  const [muted, setMuted] = useState(false);

  const [selectedPreview, setSelectedPreview] = useState<Point | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recentCaptures, setRecentCaptures] = useState<Point[]>([]);
  const [captureBurstKey, setCaptureBurstKey] = useState(0);

  const [deadMap, setDeadMap] = useState<boolean[][] | null>(null);
  const [scoreModalOpen, setScoreModalOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const cpuTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const gameStateRef = useRef<GameState>(gameState);

  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const clearCpuTimer = useCallback(() => {
    if (cpuTimerRef.current !== null) {
      window.clearTimeout(cpuTimerRef.current);
      cpuTimerRef.current = null;
    }
    setIsCpuThinking(false);
  }, []);

  const showNotice = useCallback((message: string, duration = 2600) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    if (duration > 0) {
      noticeTimerRef.current = window.setTimeout(() => {
        setNotice(null);
        noticeTimerRef.current = null;
      }, duration);
    }
  }, []);

  // クリーンアップ
  useEffect(() => {
    return () => {
      if (cpuTimerRef.current !== null) window.clearTimeout(cpuTimerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  // ESCキーでモーダルや選択プレビューを解除
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (rulesOpen) setRulesOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (scoreModalOpen) setScoreModalOpen(false);
        else if (selectedPreview) setSelectedPreview(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rulesOpen, settingsOpen, scoreModalOpen, selectedPreview]);

  // 効果音ミュート同期
  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundManager.setMuted(next);
  };

  // 終局時のスコア自動計算
  const scoringResult: TerritoryResult | null = useMemo(() => {
    if (gameState.phase !== 'ended') return null;
    return calculateScore(gameState, deadMap ?? undefined);
  }, [gameState, deadMap]);

  // 新しい対局を開始
  const startNewGame = useCallback(
    (nextHandicap: HandicapCount = handicap) => {
      clearCpuTimer();
      setSelectedPreview(null);
      setRecentCaptures([]);
      setDeadMap(null);
      setScoreModalOpen(false);
      setNotice(null);
      setGameState(createInitialGameState(nextHandicap));
    },
    [clearCpuTimer, handicap],
  );

  // 置き碁変更時は即座に新局開始
  const handleChangeHandicap = (next: HandicapCount) => {
    setHandicap(next);
    // 置き碁設定時は白番が自然な先手だが、ユーザーが切り替えられるよう維持しつつリセット
    startNewGame(next);
  };

  const handleChangeMode = (nextMode: GameMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    clearCpuTimer();
    setSelectedPreview(null);
    setRecentCaptures([]);
    setDeadMap(null);
    setScoreModalOpen(false);
    setNotice(null);
    setGameState(createInitialGameState(handicap));
  };

  const handleChangeDifficulty = (nextDiff: Difficulty) => {
    setDifficulty(nextDiff);
    showNotice(`CPUの強さを「${DIFFICULTY_LABEL[nextDiff]}」に変更しました`, 1800);
  };

  const handleChangePlayerColor = (nextColor: Color) => {
    if (nextColor === playerColor) return;
    setPlayerColor(nextColor);
    startNewGame(handicap);
  };

  // 着手実行
  const executeMove = useCallback(
    (r: number, c: number) => {
      const prev = gameStateRef.current;
      if (prev.phase !== 'playing') return;
      const result = applyMove(prev, r, c);
      if (!result) return;

      if (result.isRod) soundManager.playRod();
      else soundManager.playStone();

      if (result.capturedCount > 0) {
        soundManager.playCapture(result.capturedCount);
        setRecentCaptures(result.capturedPoints);
        setCaptureBurstKey((k) => k + 1);
        const colorLabel = prev.turn === 'black' ? '黒' : '白';
        showNotice(`${colorLabel}が ${result.capturedCount}子取りました`, 2400);
      } else {
        setRecentCaptures([]);
      }

      gameStateRef.current = result.state;
      setGameState(result.state);
      setSelectedPreview(null);
    },
    [showNotice],
  );

  // パス実行
  const executePass = useCallback(() => {
    const prev = gameStateRef.current;
    if (prev.phase !== 'playing') return;
    const passer = prev.turn === 'black' ? '黒' : '白';
    const next = applyPass(prev);

    setSelectedPreview(null);
    setRecentCaptures([]);
    gameStateRef.current = next;
    setGameState(next);

    if (next.phase === 'ended') {
      soundManager.playGameOver();
      setDeadMap(null);
      setScoreModalOpen(true);
      showNotice('2回連続パスのため終局しました', 3000);
    } else {
      soundManager.playPass();
      showNotice(`${passer}がパスしました（連続で終局）`, 2600);
    }
  }, [showNotice]);

  const cpuColor: Color = playerColor === 'black' ? 'white' : 'black';
  const isCpuTurn =
    mode === 'cpu' &&
    gameState.phase === 'playing' &&
    gameState.turn === cpuColor;

  // CPU 自動思考ターン
  useEffect(() => {
    if (!isCpuTurn) {
      clearCpuTimer();
      return;
    }

    setIsCpuThinking(true);
    const delay =
      difficulty === 'hard'
        ? 180
        : isSanshiboMove(gameState.moveNumber)
          ? 520
          : 440;

    cpuTimerRef.current = window.setTimeout(() => {
      cpuTimerRef.current = null;
      const decision = chooseAiMove(gameState, difficulty);
      setIsCpuThinking(false);
      if (decision.type === 'pass') {
        executePass();
      } else {
        executeMove(decision.r, decision.c);
      }
    }, delay);

    return () => {
      if (cpuTimerRef.current !== null) {
        window.clearTimeout(cpuTimerRef.current);
        cpuTimerRef.current = null;
      }
    };
  }, [isCpuTurn, gameState, difficulty, executeMove, executePass, clearCpuTimer]);

  // 待った（CPU対戦時のみ: 自分の直前の1手＋CPUの応手の合計2手分巻き戻す）
  const canUndo = useMemo(() => {
    if (mode !== 'cpu') return false;
    if (isCpuThinking && gameState.history.length >= 1) return true;
    // 自分の手番または終局直後に2手以上進んでいる場合
    if (gameState.history.length >= 2) return true;
    return false;
  }, [mode, isCpuThinking, gameState.history.length]);

  const handleUndo = () => {
    if (!canUndo) return;
    const plies = isCpuThinking ? 1 : 2;
    clearCpuTimer();
    setSelectedPreview(null);
    setRecentCaptures([]);
    setDeadMap(null);
    setScoreModalOpen(false);
    soundManager.playUndo();
    setGameState((prev) => undoPlies(prev, plies));
    showNotice(plies === 2 ? '2手分巻き戻しました' : '1手分巻き戻しました', 1800);
  };

  // 無効な着手の通知
  const handleInvalidMove = useCallback(
    (validation: MoveValidation) => {
      soundManager.playInvalid();
      if (validation.reason) {
        showNotice(INVALID_REASON_MESSAGES[validation.reason], 2600);
      }
    },
    [showNotice],
  );

  // 終局後の死に石手動トグル
  const handleToggleDeadGroup = useCallback(
    (r: number, c: number) => {
      if (gameState.phase !== 'ended') return;
      const baseMap = deadMap ?? calculateScore(gameState).deadMap;
      const nextMap = toggleGroupDead(gameState.board, baseMap, r, c);
      setDeadMap(nextMap);
      soundManager.playStone();
    },
    [gameState, deadMap],
  );

  // フェーズ・手数情報
  const nextMoveNumber = gameState.moveNumber + 1;
  const inSanshiboPhase =
    gameState.phase === 'playing' && isSanshiboMove(gameState.moveNumber);
  const remainingBlackRods = Math.max(0, SANSHIBO_MOVES / 2 - gameState.rodCounts.black);
  const remainingWhiteRods = Math.max(0, SANSHIBO_MOVES / 2 - gameState.rodCounts.white);
  const currentTurnLabel = gameState.turn === 'black' ? '黒の番' : '白の番';
  const currentOrientationLabel = gameState.turn === 'black' ? '横向き' : '縦向き';
  const playerInteractive = gameState.phase === 'playing' && !isCpuTurn;
  const isSelectedPreviewValid = useMemo(() => {
    if (!selectedPreview || !playerInteractive) return false;
    return validateMove(gameState, selectedPreview.r, selectedPreview.c).valid;
  }, [selectedPreview, playerInteractive, gameState]);

  const formatScore = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));

  const lastMoveText = useMemo(() => {
    const lm = gameState.lastMove;
    if (!lm) return handicap >= 2 ? `${handicap}子局 開始（白番）` : '対局開始前';
    const who = lm.color === 'black' ? '黒' : '白';
    if (lm.type === 'pass') return `${lm.moveNumber}手目 ${who} パス`;
    if (lm.r === undefined || lm.c === undefined) return '';
    const kind = lm.type === 'rod' ? '三子棒' : '碁石';
    const cap = lm.capturedCount && lm.capturedCount > 0 ? `・${lm.capturedCount}子取` : '';
    return `${lm.moveNumber}手目 ${who} ${formatCoord(lm.r, lm.c)}（${kind}${cap}）`;
  }, [gameState.lastMove, handicap]);

  return (
    <div className="washi-surface min-h-[100dvh] text-[#1c1a17]">
      {/* 上部バー（シンプル・1行構成） */}
      <header className="border-b border-[#dfd7c8] bg-[#faf8f3]/90 backdrop-blur-xs">
        <div className="mx-auto flex h-12 max-w-[1160px] items-center justify-between gap-4 px-4 sm:h-14 sm:px-6">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <h1 className="font-display text-xl font-bold tracking-wider text-[#1c1a17] whitespace-nowrap sm:text-2xl">
              三子棒
            </h1>
            <span className="hidden text-xs text-[#6f6657] sm:inline whitespace-nowrap">
              変則囲碁・13路盤
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-[#3b352c] transition-colors hover:bg-[#eee8db] whitespace-nowrap"
            >
              <BookOpen className="h-4 w-4 text-[#6c6253]" />
              <span>遊び方</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[#3b352c] transition-colors hover:bg-[#eee8db]"
              aria-label={muted ? '効果音をオンにする' : '効果音をオフにする'}
              title={muted ? '効果音オン' : '効果音オフ'}
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-[#8c8170]" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#3b352c]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-[#3b352c] transition-colors hover:bg-[#eee8db] lg:hidden whitespace-nowrap"
              aria-label="対局設定"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#6c6253]" />
              <span className="hidden sm:inline">設定</span>
            </button>
          </div>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="mx-auto flex max-w-[1160px] flex-col items-center gap-2.5 px-3 py-2.5 sm:px-5 sm:py-3 lg:flex-row lg:items-start lg:justify-center lg:gap-7 lg:py-4">
        {/* モバイル用コンパクト状況バー */}
        <section className="flex w-full max-w-[520px] flex-col gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#faf8f3] px-3 py-2 lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {gameState.phase === 'playing' ? (
                <>
                  <StoneMark color={gameState.turn} size={18} />
                  <span className="text-sm font-bold text-[#1c1a17] whitespace-nowrap">
                    {currentTurnLabel}
                    {isCpuTurn ? '（思考中）' : ''}
                  </span>
                </>
              ) : (
                <span className="text-sm font-bold text-[#b43f2f] whitespace-nowrap">
                  終局
                </span>
              )}
              <span className="text-xs text-[#6f6657] tabular-nums whitespace-nowrap">
                · 第{gameState.phase === 'playing' ? nextMoveNumber : gameState.moveNumber}手
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs tabular-nums text-[#3b352c] shrink-0">
              <span className="flex items-center gap-1 whitespace-nowrap">
                <StoneMark color="black" size={12} />
                <span>{gameState.captures.black}</span>
              </span>
              <span className="flex items-center gap-1 whitespace-nowrap">
                <StoneMark color="white" size={12} />
                <span>{gameState.captures.white}</span>
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[#ece6da] pt-1 text-xs text-[#5d5446]">
            {inSanshiboPhase ? (
              <span className="font-medium text-[#b43f2f]">
                三子棒フェーズ（{currentOrientationLabel}・残り 黒{remainingBlackRods} / 白{remainingWhiteRods}）
              </span>
            ) : gameState.phase === 'playing' ? (
              <span>通常囲碁フェーズ</span>
            ) : (
              <span>
                {scoringResult
                  ? scoringResult.winner === 'black'
                    ? `黒 ${formatScore(scoringResult.margin)}目勝ち`
                    : scoringResult.winner === 'white'
                      ? `白 ${formatScore(scoringResult.margin)}目勝ち`
                      : '持碁'
                  : '終局'}
              </span>
            )}
            <span className="truncate text-[11px] text-[#786f60] tabular-nums">
              {gameState.komi > 0 ? `コミ${gameState.komi}` : `${gameState.handicap}子局`}
            </span>
          </div>
        </section>

        {/* 左・中央：13路盤（縦横どちらの画面でも全体が収まるサイズに自動調整） */}
        <section className="flex w-full max-w-[min(100%,max(260px,calc(100dvh-248px)),480px)] flex-col items-center gap-2 lg:w-[min(max(320px,calc(100dvh-168px)),calc(100vw-400px),540px)] lg:max-w-none lg:shrink-0">
          <GoBoard
            state={gameState}
            interactive={playerInteractive}
            selectedPreview={selectedPreview}
            onSelectPreview={setSelectedPreview}
            onAttemptMove={executeMove}
            onInvalidMove={handleInvalidMove}
            scoringResult={scoringResult}
            onToggleDeadGroup={handleToggleDeadGroup}
            recentCaptures={recentCaptures}
            captureBurstKey={captureBurstKey}
          />

          {/* タッチ確認プレビュー確定バー（スマホで1回目タップ後に表示） */}
          {selectedPreview && playerInteractive && isSelectedPreviewValid && (
            <div className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#d6c9b2] bg-[#faf8f3] px-3.5 py-2.5 shadow-sm">
              <div className="min-w-0 text-xs sm:text-sm text-[#2f2b24]">
                <span className="font-bold tabular-nums">
                  {formatCoord(selectedPreview.r, selectedPreview.c)}
                </span>
                <span className="ml-1.5 text-[#5d5446]">
                  {inSanshiboPhase
                    ? `に三子棒（${currentOrientationLabel}）`
                    : 'に碁石'}
                  を配置
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedPreview(null)}
                  className="cursor-pointer rounded-md border border-[#d5ccbc] px-3 py-1.5 text-xs font-medium text-[#4a4338] hover:bg-[#efeae0] whitespace-nowrap"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => executeMove(selectedPreview.r, selectedPreview.c)}
                  className="cursor-pointer rounded-md bg-[#b43f2f] px-3.5 py-1.5 text-xs font-medium text-[#faf8f3] hover:bg-[#9c3426] whitespace-nowrap"
                >
                  確定
                </button>
              </div>
            </div>
          )}

          {/* 盤面下の静かなメッセージ / 直前の着手表示 */}
          <div className="flex min-h-[24px] w-full items-center justify-between gap-2 px-1 text-xs text-[#645b4d]">
            <span className={notice ? 'font-medium text-[#b43f2f]' : ''}>
              {notice ?? lastMoveText}
            </span>
            {gameState.phase === 'ended' && (
              <button
                type="button"
                onClick={() => setScoreModalOpen(true)}
                className="cursor-pointer font-medium text-[#b43f2f] underline underline-offset-2 whitespace-nowrap"
              >
                結果を見る
              </button>
            )}
          </div>

          {/* モバイル操作ボタン行 */}
          <div className="grid w-full grid-cols-3 gap-2 lg:hidden">
            <button
              type="button"
              onClick={executePass}
              disabled={!playerInteractive}
              className="flex h-11 cursor-pointer items-center justify-center rounded-md border border-[#d2c8b6] bg-[#faf8f3] text-sm font-medium text-[#2f2b24] transition-colors hover:bg-[#efeae0] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
            >
              パス
            </button>

            {mode === 'cpu' ? (
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                className="flex h-11 cursor-pointer items-center justify-center gap-1 rounded-md border border-[#d2c8b6] bg-[#faf8f3] text-sm font-medium text-[#2f2b24] transition-colors hover:bg-[#efeae0] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                <Undo2 className="h-4 w-4" />
                <span>待った</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="flex h-11 cursor-pointer items-center justify-center gap-1 rounded-md border border-[#d2c8b6] bg-[#faf8f3] text-sm font-medium text-[#2f2b24] transition-colors hover:bg-[#efeae0] whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>設定</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => startNewGame(handicap)}
              className="flex h-11 cursor-pointer items-center justify-center gap-1 rounded-md border border-[#d2c8b6] bg-[#faf8f3] text-sm font-medium text-[#2f2b24] transition-colors hover:bg-[#efeae0] whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" />
              <span>リセット</span>
            </button>
          </div>
        </section>

        {/* 右サイドパネル（デスクトップ表示） */}
        <aside className="hidden w-[320px] shrink-0 flex-col rounded-lg border border-[#dfd7c8] bg-[#faf8f3] p-5 shadow-[0_8px_24px_-16px_rgba(40,28,12,0.22)] lg:flex">
          {/* 手番・フェーズ */}
          <div className="space-y-2 border-b border-[#e8e1d4] pb-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-[#6f6657]">
                {inSanshiboPhase
                  ? '三子棒フェーズ'
                  : gameState.phase === 'playing'
                    ? '通常囲碁フェーズ'
                    : '対局終了'}
              </span>
              <span className="text-xs text-[#6f6657] tabular-nums">
                {gameState.phase === 'playing'
                  ? `第 ${nextMoveNumber} 手`
                  : `全 ${gameState.moveNumber} 手`}
              </span>
            </div>

            {gameState.phase === 'playing' ? (
              <div className="flex items-center gap-3 pt-0.5">
                <StoneMark color={gameState.turn} size={26} />
                <div className="min-w-0">
                  <p className="font-display text-2xl font-bold leading-tight text-[#1c1a17]">
                    {currentTurnLabel}
                    {isCpuTurn && (
                      <span className="ml-2 font-sans text-xs font-medium text-[#6f6657]">
                        思考中...
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-[#645b4d]">
                    {inSanshiboPhase ? (
                      <>
                        三子棒（<span className="font-medium text-[#b43f2f]">{currentOrientationLabel}</span>）を1本配置
                      </>
                    ) : (
                      '通常の碁石を1個配置'
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <div className="pt-0.5">
                <p className="font-display text-2xl font-bold text-[#b43f2f]">
                  {scoringResult
                    ? scoringResult.winner === 'black'
                      ? `黒の ${formatScore(scoringResult.margin)}目勝ち`
                      : scoringResult.winner === 'white'
                        ? `白の ${formatScore(scoringResult.margin)}目勝ち`
                        : '持碁（引き分け）'
                    : '終局'}
                </p>
                <p className="mt-1 text-xs text-[#645b4d]">
                  盤上の石をクリックすると生死を調整できます
                </p>
              </div>
            )}
          </div>

          {/* 双方のアゲハマ・三子棒残り数 */}
          <div className="divide-y divide-[#eee9dd] border-b border-[#e8e1d4] py-2">
            {(
              [
                {
                  color: 'black' as Color,
                  label: '黒',
                  sub:
                    mode === 'cpu'
                      ? playerColor === 'black'
                        ? 'あなた'
                        : `CPU（${DIFFICULTY_LABEL[difficulty]}）`
                      : '先手',
                  captures: gameState.captures.black,
                  rodsLeft: remainingBlackRods,
                  rodDir: '横',
                },
                {
                  color: 'white' as Color,
                  label: '白',
                  sub:
                    mode === 'cpu'
                      ? playerColor === 'white'
                        ? 'あなた'
                        : `CPU（${DIFFICULTY_LABEL[difficulty]}）`
                      : gameState.handicap >= 2
                        ? '先手'
                        : '後手',
                  captures: gameState.captures.white,
                  rodsLeft: remainingWhiteRods,
                  rodDir: '縦',
                },
              ]
            ).map((row) => {
              const active = gameState.phase === 'playing' && gameState.turn === row.color;
              return (
                <div
                  key={row.color}
                  className={`flex items-center justify-between py-2.5 transition-opacity ${
                    active ? 'opacity-100' : 'opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StoneMark color={row.color} size={20} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-[#1c1a17]">
                        <span>{row.label}</span>
                        <span className="text-xs font-normal text-[#6f6657]">
                          {row.sub}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#786f60] tabular-nums">
                        {inSanshiboPhase
                          ? `三子棒（${row.rodDir}）残り ${row.rodsLeft}本`
                          : row.color === 'white'
                            ? gameState.komi > 0
                              ? `コミ ${gameState.komi}目`
                              : 'コミなし'
                            : `${gameState.handicap >= 2 ? `${gameState.handicap}子置` : '先手'}`}
                      </p>
                    </div>
                  </div>

                  <div className="text-right tabular-nums shrink-0">
                    <span className="block text-[10px] text-[#786f60]">アゲハマ</span>
                    <span className="text-lg font-bold leading-none text-[#1c1a17]">
                      {row.captures}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 対局アクション */}
          <div className="space-y-2 border-b border-[#e8e1d4] py-4">
            <div className={`grid gap-2 ${mode === 'cpu' ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                type="button"
                onClick={executePass}
                disabled={!playerInteractive}
                className="flex h-10 cursor-pointer items-center justify-center rounded-md border border-[#cfc5b2] bg-[#faf8f3] text-sm font-medium text-[#1c1a17] transition-colors hover:bg-[#efeae0] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                パス
              </button>

              {mode === 'cpu' && (
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo}
                  className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[#cfc5b2] bg-[#faf8f3] text-sm font-medium text-[#1c1a17] transition-colors hover:bg-[#efeae0] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <Undo2 className="h-4 w-4" />
                  <span>待った</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {gameState.phase === 'ended' ? (
                <button
                  type="button"
                  onClick={() => setScoreModalOpen(true)}
                  className="flex h-10 cursor-pointer items-center justify-center rounded-md bg-[#b43f2f] text-sm font-medium text-[#faf8f3] transition-colors hover:bg-[#9c3426] whitespace-nowrap"
                >
                  計算結果
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setRulesOpen(true)}
                  className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[#dfd7c8] bg-[#f4f0e7] text-sm font-medium text-[#3b352c] transition-colors hover:bg-[#e9e2d4] whitespace-nowrap"
                >
                  <BookOpen className="h-4 w-4 text-[#6c6253]" />
                  <span>ルール</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => startNewGame(handicap)}
                className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[#dfd7c8] bg-[#f4f0e7] text-sm font-medium text-[#3b352c] transition-colors hover:bg-[#e9e2d4] whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4 text-[#6c6253]" />
                <span>リセット</span>
              </button>
            </div>
          </div>

          {/* 対局設定 */}
          <div className="pt-4">
            <SettingsPanel
              mode={mode}
              difficulty={difficulty}
              handicap={handicap}
              playerColor={playerColor}
              onChangeMode={handleChangeMode}
              onChangeDifficulty={handleChangeDifficulty}
              onChangeHandicap={handleChangeHandicap}
              onChangePlayerColor={handleChangePlayerColor}
            />
          </div>
        </aside>
      </main>

      {/* モバイル用設定モーダル */}
      {settingsOpen && (
        <div
          className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-[#1c1a17]/50 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-modal-title"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="animate-modal-in w-full max-w-md rounded-t-xl border border-[#d8d0c0] bg-[#faf8f3] p-5 text-[#1c1a17] shadow-2xl sm:rounded-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#e5dfd2] pb-3">
              <h2 id="settings-modal-title" className="font-display text-lg font-bold">
                対局設定
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[#5d5549] hover:bg-[#eee8db]"
                aria-label="閉じる"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <SettingsPanel
              mode={mode}
              difficulty={difficulty}
              handicap={handicap}
              playerColor={playerColor}
              onChangeMode={handleChangeMode}
              onChangeDifficulty={handleChangeDifficulty}
              onChangeHandicap={handleChangeHandicap}
              onChangePlayerColor={handleChangePlayerColor}
            />

            <div className="mt-5 flex justify-end border-t border-[#e5dfd2] pt-3.5">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="cursor-pointer rounded-md bg-[#1c1a17] px-5 py-2 text-sm font-medium text-[#faf8f3] hover:bg-[#35302a] whitespace-nowrap"
              >
                完了
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 遊び方（ルールガイド）モーダル */}
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />

      {/* 終局スコアモーダル */}
      <ScoreModal
        open={scoreModalOpen}
        result={scoringResult}
        handicap={gameState.handicap}
        onInspectBoard={() => setScoreModalOpen(false)}
        onNewGame={() => startNewGame(handicap)}
      />
    </div>
  );
}
