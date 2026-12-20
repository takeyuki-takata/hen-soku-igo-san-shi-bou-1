import React from 'react';
import {
  Color,
  Difficulty,
  GameMode,
  HANDICAP_OPTIONS,
  HandicapCount,
} from '../game/types';

interface SettingsPanelProps {
  mode: GameMode;
  difficulty: Difficulty;
  handicap: HandicapCount;
  playerColor: Color;
  onChangeMode: (mode: GameMode) => void;
  onChangeDifficulty: (difficulty: Difficulty) => void;
  onChangeHandicap: (handicap: HandicapCount) => void;
  onChangePlayerColor: (color: Color) => void;
}

const DIFFICULTY_OPTIONS: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: '初級' },
  { value: 'medium', label: '中級' },
  { value: 'hard', label: '上級' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  mode,
  difficulty,
  handicap,
  playerColor,
  onChangeMode,
  onChangeDifficulty,
  onChangeHandicap,
  onChangePlayerColor,
}) => {
  return (
    <div className="space-y-4">
      {/* 対戦形式 */}
      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-[#645c4f]">対戦形式</span>
        <div className="grid grid-cols-2 gap-1 rounded-md bg-[#ebe5d8] p-1">
          {(
            [
              { value: 'cpu', label: 'CPU対戦' },
              { value: 'pvp', label: '2人対戦' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChangeMode(opt.value)}
              className={`cursor-pointer rounded-[4px] py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                mode === opt.value
                  ? 'bg-[#faf8f3] text-[#1c1a17] shadow-xs'
                  : 'text-[#61584b] hover:text-[#1c1a17]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* CPU設定 */}
      {mode === 'cpu' && (
        <>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#645c4f]">
              CPUの強さ
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-[#ebe5d8] p-1">
              {DIFFICULTY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeDifficulty(opt.value)}
                  className={`cursor-pointer rounded-[4px] py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                    difficulty === opt.value
                      ? 'bg-[#faf8f3] text-[#1c1a17] shadow-xs'
                      : 'text-[#61584b] hover:text-[#1c1a17]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#645c4f]">
              あなたの手番
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-md bg-[#ebe5d8] p-1">
              {(
                [
                  {
                    value: 'black',
                    label: handicap >= 2 ? '黒（置き側）' : '黒（先手）',
                  },
                  {
                    value: 'white',
                    label: handicap >= 2 ? '白（先手）' : '白（後手）',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangePlayerColor(opt.value)}
                  className={`cursor-pointer rounded-[4px] py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                    playerColor === opt.value
                      ? 'bg-[#faf8f3] text-[#1c1a17] shadow-xs'
                      : 'text-[#61584b] hover:text-[#1c1a17]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* 置き碁設定 */}
      <div className="space-y-1.5">
        <label
          htmlFor="handicap-select"
          className="block text-xs font-medium text-[#645c4f]"
        >
          手合割（置き碁）
        </label>
        <select
          id="handicap-select"
          value={handicap}
          onChange={(e) => onChangeHandicap(Number(e.target.value) as HandicapCount)}
          className="w-full cursor-pointer rounded-md border border-[#d6cebe] bg-[#faf8f3] px-3 py-2 text-sm text-[#1c1a17] transition-colors focus:border-[#8f7d60] focus:outline-none"
        >
          {HANDICAP_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
