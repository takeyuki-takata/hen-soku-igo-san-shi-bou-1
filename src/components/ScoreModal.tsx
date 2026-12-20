import React from 'react';
import { TerritoryResult } from '../game/types';

interface ScoreModalProps {
  open: boolean;
  result: TerritoryResult | null;
  handicap: number;
  onInspectBoard: () => void;
  onNewGame: () => void;
}

export const ScoreModal: React.FC<ScoreModalProps> = ({
  open,
  result,
  handicap,
  onInspectBoard,
  onNewGame,
}) => {
  if (!open || !result) return null;

  const formatMargin = (n: number) => (Number.isInteger(n) ? `${n}` : `${n.toFixed(1)}`);

  const headline =
    result.winner === 'black'
      ? `黒の ${formatMargin(result.margin)}目勝ち`
      : result.winner === 'white'
        ? `白の ${formatMargin(result.margin)}目勝ち`
        : '持碁（引き分け）';

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#1c1a17]/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="score-modal-title"
    >
      <div className="animate-modal-in w-full max-w-md overflow-hidden rounded-lg border border-[#d8d0c0] bg-[#faf8f3] text-[#1c1a17] shadow-2xl">
        <div className="border-b border-[#e5dfd2] px-6 py-5 text-center">
          <p className="text-xs font-medium tracking-wider text-[#6e6557]">
            終局結果・日本ルール
            {handicap >= 2 ? `（${handicap}子局）` : '（互先）'}
          </p>
          <h2
            id="score-modal-title"
            className="font-display mt-1.5 text-3xl font-bold tracking-wide text-[#1c1a17]"
          >
            {headline}
          </h2>
        </div>

        <div className="px-6 py-5">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-[#e5dfd2] text-xs text-[#6e6557]">
                <th className="pb-2 text-left font-medium">項目</th>
                <th className="pb-2 text-right font-medium">黒</th>
                <th className="pb-2 text-right font-medium">白</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee9dd] text-[#2f2b24]">
              <tr>
                <td className="py-2.5">陣地（空点）</td>
                <td className="py-2.5 text-right">{result.blackTerritory}</td>
                <td className="py-2.5 text-right">{result.whiteTerritory}</td>
              </tr>
              <tr>
                <td className="py-2.5">
                  アゲハマ
                  <span className="ml-1 text-xs text-[#736a5c]">（死石含む）</span>
                </td>
                <td className="py-2.5 text-right">
                  {result.blackCaptures}
                  {result.deadWhiteCount > 0 && (
                    <span className="ml-1 text-xs text-[#736a5c]">
                      (+{result.deadWhiteCount})
                    </span>
                  )}
                </td>
                <td className="py-2.5 text-right">
                  {result.whiteCaptures}
                  {result.deadBlackCount > 0 && (
                    <span className="ml-1 text-xs text-[#736a5c]">
                      (+{result.deadBlackCount})
                    </span>
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-2.5">コミ</td>
                <td className="py-2.5 text-right">—</td>
                <td className="py-2.5 text-right">
                  {result.komi > 0 ? result.komi.toFixed(1) : '0'}
                </td>
              </tr>
              <tr className="border-t-2 border-[#cfc6b4] font-bold text-[#1c1a17]">
                <td className="py-3">合計</td>
                <td className="py-3 text-right text-lg">
                  {formatMargin(result.blackTotal)}
                </td>
                <td className="py-3 text-right text-lg">
                  {formatMargin(result.whiteTotal)}
                </td>
              </tr>
            </tbody>
          </table>

          <p className="mt-4 text-xs leading-relaxed text-[#6b6254]">
            盤上の勢力と死に石を自動判定しています。盤面を確認して死に石の判定が異なる場合は、石をクリック／タップして生死を切り替えられます。
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2.5 border-t border-[#e5dfd2] px-6 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onInspectBoard}
            className="cursor-pointer rounded-md border border-[#cfc6b4] bg-[#faf8f3] px-4 py-2.5 text-sm font-medium text-[#2f2b24] transition-colors hover:bg-[#efeae0] whitespace-nowrap"
          >
            盤面で確認・微調整
          </button>
          <button
            type="button"
            onClick={onNewGame}
            className="cursor-pointer rounded-md bg-[#b43f2f] px-5 py-2.5 text-sm font-medium text-[#faf8f3] transition-colors hover:bg-[#9c3426] whitespace-nowrap"
          >
            もう一度対局
          </button>
        </div>
      </div>
    </div>
  );
};
