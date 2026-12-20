import React from 'react';
import { X } from 'lucide-react';
import { buildSanshiboPaths } from '../game/rodPath';

const DIAGRAM_CELL = 26;
const DIAGRAM_R = 11.8;
const DIAGRAM_ROD_PATHS = buildSanshiboPaths(DIAGRAM_CELL, DIAGRAM_R, 0.45, 0.31);

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#1c1a17]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-modal-in relative flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-[#d8d0c0] bg-[#faf8f3] text-[#1c1a17] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#e5dfd2] px-6 py-4">
          <h2 id="rules-modal-title" className="font-display text-xl font-bold tracking-wide">
            遊び方・ルールガイド
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[#5d5549] transition-colors hover:bg-[#eee8db] hover:text-[#1c1a17]"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto px-6 py-5 text-[14.5px] leading-relaxed text-[#2f2b24]">
          <section className="space-y-2">
            <h3 className="font-display text-base font-bold text-[#1c1a17]">
              変則囲碁「三子棒（さんしぼう）」とは
            </h3>
            <p className="text-[#4a443b]">
              13路盤を使用し、序盤の<strong>1手目〜8手目</strong>だけ「碁石3個が滑らかなくびれで連なった棒状の駒（三子棒）」を打ち合う囲碁です。9手目からは通常の囲碁と同じく1個ずつ碁石を打ちます。
            </p>
          </section>

          {/* 視覚図解 */}
          <section className="rounded-md border border-[#e3dccd] bg-[#f3efe6] p-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col items-center gap-2 text-center">
                <svg viewBox="0 0 180 96" className="h-24 w-44" aria-hidden="true">
                  <defs>
                    <clipPath id="diagRodClipB">
                      <path d={DIAGRAM_ROD_PATHS.outline} />
                    </clipPath>
                    <linearGradient id="diagBlackRod" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#4c5158" />
                      <stop offset="22%" stopColor="#26292e" />
                      <stop offset="60%" stopColor="#141619" />
                      <stop offset="100%" stopColor="#060708" />
                    </linearGradient>
                    <radialGradient id="diagBlackLobe" cx="44%" cy="32%" r="62%">
                      <stop offset="0%" stopColor="#808894" stopOpacity="0.46" />
                      <stop offset="100%" stopColor="#141619" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="diagBlackHL" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#e8edf4" stopOpacity="0" />
                      <stop offset="16%" stopColor="#e8edf4" stopOpacity="0.48" />
                      <stop offset="50%" stopColor="#f1f5fa" stopOpacity="0.58" />
                      <stop offset="84%" stopColor="#e8edf4" stopOpacity="0.48" />
                      <stop offset="100%" stopColor="#e8edf4" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <rect x="0" y="0" width="180" height="96" rx="4" fill="#d7a65c" />
                  <g stroke="#2a1d0d" strokeOpacity="0.65" strokeWidth="1">
                    <line x1="20" y1="22" x2="160" y2="22" />
                    <line x1="20" y1="48" x2="160" y2="48" />
                    <line x1="20" y1="74" x2="160" y2="74" />
                    <line x1="38" y1="10" x2="38" y2="86" />
                    <line x1="64" y1="10" x2="64" y2="86" />
                    <line x1="90" y1="10" x2="90" y2="86" />
                    <line x1="116" y1="10" x2="116" y2="86" />
                    <line x1="142" y1="10" x2="142" y2="86" />
                  </g>
                  <g transform="translate(90 48)">
                    <path d={DIAGRAM_ROD_PATHS.outline} fill="url(#diagBlackRod)" />
                    <g clipPath="url(#diagRodClipB)">
                      {[-DIAGRAM_CELL, 0, DIAGRAM_CELL].map((ox) => (
                        <circle key={ox} cx={ox} cy={-DIAGRAM_R * 0.14} r={DIAGRAM_R * 0.96} fill="url(#diagBlackLobe)" />
                      ))}
                      <path
                        d={DIAGRAM_ROD_PATHS.highlight}
                        fill="none"
                        stroke="url(#diagBlackHL)"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                      />
                    </g>
                    <path d={DIAGRAM_ROD_PATHS.outline} fill="none" stroke="#050608" strokeWidth="0.7" />
                  </g>
                  <circle cx="90" cy="48" r="3.4" fill="#d04835" />
                </svg>
                <div>
                  <p className="font-bold text-[#1c1a17]">黒の三子棒：横向き</p>
                  <p className="text-xs text-[#5d5549]">選んだ交点を中心に左右3点へ配置</p>
                </div>
              </div>

              <div className="flex flex-col items-center gap-2 text-center">
                <svg viewBox="0 0 180 96" className="h-24 w-44" aria-hidden="true">
                  <defs>
                    <clipPath id="diagRodClipW">
                      <path d={DIAGRAM_ROD_PATHS.outline} />
                    </clipPath>
                    <linearGradient id="diagWhiteRod" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="32%" stopColor="#f5f1e7" />
                      <stop offset="72%" stopColor="#e3dccb" />
                      <stop offset="100%" stopColor="#bfb49e" />
                    </linearGradient>
                    <radialGradient id="diagWhiteLobe" cx="44%" cy="32%" r="64%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
                      <stop offset="100%" stopColor="#efe8da" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="diagWhiteHL" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                      <stop offset="16%" stopColor="#ffffff" stopOpacity="0.78" />
                      <stop offset="50%" stopColor="#ffffff" stopOpacity="0.95" />
                      <stop offset="84%" stopColor="#ffffff" stopOpacity="0.78" />
                      <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <rect x="0" y="0" width="180" height="96" rx="4" fill="#d7a65c" />
                  <g stroke="#2a1d0d" strokeOpacity="0.65" strokeWidth="1">
                    <line x1="20" y1="22" x2="160" y2="22" />
                    <line x1="20" y1="48" x2="160" y2="48" />
                    <line x1="20" y1="74" x2="160" y2="74" />
                    <line x1="38" y1="10" x2="38" y2="86" />
                    <line x1="64" y1="10" x2="64" y2="86" />
                    <line x1="90" y1="10" x2="90" y2="86" />
                    <line x1="116" y1="10" x2="116" y2="86" />
                    <line x1="142" y1="10" x2="142" y2="86" />
                  </g>
                  <g transform="translate(90 48) rotate(90)">
                    <path d={DIAGRAM_ROD_PATHS.outline} fill="url(#diagWhiteRod)" />
                    <g clipPath="url(#diagRodClipW)">
                      {[-DIAGRAM_CELL, 0, DIAGRAM_CELL].map((ox) => (
                        <circle key={ox} cx={ox} cy={-DIAGRAM_R * 0.14} r={DIAGRAM_R * 0.96} fill="url(#diagWhiteLobe)" />
                      ))}
                      <path
                        d={DIAGRAM_ROD_PATHS.highlight}
                        fill="none"
                        stroke="url(#diagWhiteHL)"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                      />
                    </g>
                    <path d={DIAGRAM_ROD_PATHS.outline} fill="none" stroke="#afa38c" strokeWidth="0.7" />
                  </g>
                  <circle cx="90" cy="48" r="3.4" fill="#d04835" />
                </svg>
                <div>
                  <p className="font-bold text-[#1c1a17]">白の三子棒：縦向き</p>
                  <p className="text-xs text-[#5d5549]">選んだ交点を中心に上下3点へ配置</p>
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-2.5">
            <h3 className="font-display text-base font-bold text-[#1c1a17]">基本ルール</h3>
            <ul className="space-y-2 pl-4 text-[#4a443b] list-disc">
              <li>
                <strong>手数とフェーズ：</strong>1手目〜8手目は双方とも三子棒を1本ずつ交互に打ち（各4本ずつ）、9手目から通常の碁石を打ちます。置き碁（2子〜9子）の場合は白番から開始します。
              </li>
              <li>
                <strong>配置制限：</strong>三子棒の3点のうち1点でも盤外にはみ出す場所や、すでに他の石・棒と重なる場所には置けません。
              </li>
              <li>
                <strong>石取り（アゲハマ）：</strong>囲まれて呼吸点（ダメ）が0になると、三子棒は3子まとめて取り除かれ、相手の取石に<strong>3個</strong>加算されます。
              </li>
              <li>
                <strong>コウ・自殺手：</strong>コウ（同形反復）や自殺手の禁止など、その他のルールは通常の囲碁に準じます。
              </li>
              <li>
                <strong>終局と計算：</strong>パスが2回連続すると自動的に終局し、盤面の勢力・死に石を自動判定して日本ルール（空点の地＋アゲハマ、互先はコミ6.5目、置き碁はコミなし）で勝敗を計算します。終局後、盤上の石をタップ／クリックすると死に石の判定を手動で微調整することもできます。
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-[#e5dfd2] pt-4">
            <h3 className="font-display text-base font-bold text-[#1c1a17]">操作方法</h3>
            <ul className="space-y-1.5 pl-4 text-[#4a443b] list-disc">
              <li><strong>PC：</strong>交点にマウスを合わせると配置プレビューが表示され、クリックで着手します。</li>
              <li><strong>スマホ・タブレット：</strong>1回目のタップで配置位置をプレビュー確認し、同じ交点をもう1回タップ（または確定ボタン）で着手します。</li>
              <li><strong>待った：</strong>CPU対戦中のみ、自分の直前の1手＋CPUの応手の合計2手分を巻き戻せます。</li>
            </ul>
          </section>
        </div>

        <div className="flex justify-end border-t border-[#e5dfd2] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md bg-[#1c1a17] px-5 py-2 text-sm font-medium text-[#faf8f3] transition-colors hover:bg-[#35302a] whitespace-nowrap"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
