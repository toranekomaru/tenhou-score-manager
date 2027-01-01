import React, { useState, useEffect } from 'react';
import { db } from '../db/db';
import { Dan, Rank, Rule, Room } from '../types';
import { isValidRoomForDan, resolveRoomForDan } from '../utils/calculator';
import { Send, CheckCircle2, RotateCcw, Lock } from 'lucide-react';

interface Props {
  latestRating?: number;
  currentDan: Dan;
}

const LAST_RULE_KEY = 'tenhou_form_last_rule';
const LAST_ROOM_KEY = 'tenhou_form_last_room';

const RANK_STYLES: Record<Rank, { active: string; inactive: string }> = {
  1: {
    active: 'bg-emerald-500 border-emerald-500 text-white shadow-sm',
    inactive: 'border-slate-300/80 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-400',
  },
  2: {
    active: 'bg-amber-500 border-amber-500 text-white shadow-sm',
    inactive: 'border-slate-300/80 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-400',
  },
  3: {
    active: 'bg-purple-500 border-purple-500 text-white shadow-sm',
    inactive: 'border-slate-300/80 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-purple-400 hover:text-purple-600 dark:hover:text-purple-400',
  },
  4: {
    active: 'bg-rose-500 border-rose-500 text-white shadow-sm',
    inactive: 'border-slate-300/80 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400',
  },
};

function getLocalISOString(): string {
  const tzoffset = new Date().getTimezoneOffset() * 60000;
  return new Date(Date.now() - tzoffset).toISOString().slice(0, 16);
}

export default function GameFormCompact({ latestRating, currentDan }: Props) {
  const [date, setDate] = useState(getLocalISOString());
  const [isDateModified, setIsDateModified] = useState(false);
  const [rank, setRank] = useState<Rank | null>(null);
  const [rule, setRule] = useState<Rule>(() => {
    const saved = localStorage.getItem(LAST_RULE_KEY);
    return saved === '東風' || saved === '東南' ? saved : '東南';
  });
  const [room, setRoom] = useState<Room>(() => {
    const saved = localStorage.getItem(LAST_ROOM_KEY);
    return saved === '特上卓' || saved === '鳳凰卓' ? saved : '鳳凰卓';
  });
  const [rating, setRating] = useState<string>('');
  const [success, setSuccess] = useState(false);

  // 手動変更していなければ現在時刻に自動追従
  useEffect(() => {
    if (!isDateModified) {
      const timer = setInterval(() => {
        setDate(getLocalISOString());
      }, 10000);
      return () => clearInterval(timer);
    }
  }, [isDateModified]);

  const handleRuleChange = (next: Rule) => {
    setRule(next);
    localStorage.setItem(LAST_RULE_KEY, next);
  };

  const canPhoenix = isValidRoomForDan('鳳凰卓', currentDan);
  const effectiveRoom: Room = resolveRoomForDan(room, currentDan);

  const handleRoomChange = (next: Room) => {
    if (!isValidRoomForDan(next, currentDan)) return;
    setRoom(next);
    localStorage.setItem(LAST_ROOM_KEY, next);
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDate(e.target.value);
    setIsDateModified(true);
  };

  const handleResetNow = () => {
    setDate(getLocalISOString());
    setIsDateModified(false);
  };

  const parsedRating = rating.trim() === '' ? NaN : Number(rating);
  const isRatingValid = Number.isInteger(parsedRating) && parsedRating >= 0 && parsedRating <= 3000;
  const isFormValid = rank !== null && isRatingValid && date.trim() !== '';

  const previewDelta =
    latestRating !== undefined && isRatingValid ? parsedRating - Math.round(latestRating) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid || rank === null) return;
    const submitRoom = resolveRoomForDan(room, currentDan);
    if (room !== submitRoom) {
      setRoom(submitRoom);
      localStorage.setItem(LAST_ROOM_KEY, submitRoom);
    }
    await db.gameRecords.add({
      date,
      rank,
      rule,
      room: submitRoom,
      startDan: currentDan,
      rating: parsedRating,
      finalScore: 0,
    });
    setSuccess(true);
    setTimeout(() => setSuccess(false), 1800);
    setDate(getLocalISOString());
    setIsDateModified(false);
    setRank(null);
    setRating('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col lg:flex-row lg:items-center gap-2 w-full rounded-2xl p-2 bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/70 shadow-sm"
    >
      {/* ① 卓 & ルール（1クリック・前回値を記憶） */}
      <div className="grid grid-cols-2 lg:flex items-center gap-2 shrink-0">
        <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-0.5 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
          {([
            { val: '鳳凰卓', label: '鳳凰' },
            { val: '特上卓', label: '特上' },
          ] as { val: Room; label: string }[]).map((opt) => {
            const isDisabled = opt.val === '鳳凰卓' && !canPhoenix;
            const isSelected = effectiveRoom === opt.val;
            return (
              <button
                key={opt.val}
                type="button"
                disabled={isDisabled}
                onClick={() => handleRoomChange(opt.val)}
                title={
                  isDisabled
                    ? '鳳凰卓は7段以上から選択できます（6段以下は参加できません）'
                    : undefined
                }
                className={`flex-1 lg:flex-none px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap inline-flex items-center justify-center gap-1 ${
                  isSelected
                    ? opt.val === '鳳凰卓'
                      ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-purple-300 shadow-sm'
                      : 'bg-white dark:bg-slate-700 text-teal-600 dark:text-teal-300 shadow-sm'
                    : isDisabled
                    ? 'text-slate-400/70 dark:text-slate-600 cursor-not-allowed'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {isDisabled && <Lock size={11} className="shrink-0 opacity-80" />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-0.5 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
          {([
            { val: '東南', label: '東南' },
            { val: '東風', label: '東風' },
          ] as { val: Rule; label: string }[]).map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => handleRuleChange(opt.val)}
              className={`flex-1 lg:flex-none px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                rule === opt.val
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 区切り線 (PC) */}
      <div className="hidden lg:block w-px h-7 bg-slate-200 dark:bg-slate-700 shrink-0" />

      {/* ② 順位ボタン（1〜4位） */}
      <div className="grid grid-cols-4 gap-1.5 lg:flex lg:gap-1 shrink-0">
        {([1, 2, 3, 4] as Rank[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRank(r)}
            className={`h-10 lg:w-9 lg:h-9 rounded-xl text-sm font-extrabold border transition-all duration-150 ${
              rank === r ? RANK_STYLES[r].active : RANK_STYLES[r].inactive
            }`}
            aria-label={`${r}位`}
          >
            {r}
          </button>
        ))}
      </div>

      {/* 区切り線 (PC) */}
      <div className="hidden lg:block w-px h-7 bg-slate-200 dark:bg-slate-700 shrink-0" />

      {/* ③ 対局後R（変動プレビュー付き） & 日時 */}
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative flex items-center w-24 lg:w-28">
            <span className="absolute left-2.5 text-xs font-bold text-slate-400 pointer-events-none">
              R
            </span>
            <input
              type="number"
              step="1"
              inputMode="numeric"
              min={0}
              max={3000}
              value={rating}
              placeholder={latestRating !== undefined ? String(Math.round(latestRating)) : '対局後R'}
              onChange={(e) => setRating(e.target.value)}
              aria-label="対局後レーティング"
              className="glass-input w-full h-9 pl-6 pr-2 text-xs md:text-sm font-extrabold tabular-nums rounded-xl"
            />
          </div>
          {previewDelta !== null && (
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-extrabold tabular-nums whitespace-nowrap ${
                previewDelta > 0
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : previewDelta < 0
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              {previewDelta > 0 ? `+${previewDelta}` : previewDelta}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-1 min-w-0">
          <input
            type="datetime-local"
            value={date}
            onChange={handleDateChange}
            aria-label="対局日時"
            className="glass-input flex-1 min-w-0 h-9 px-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums rounded-xl"
          />
          {isDateModified && (
            <button
              type="button"
              onClick={handleResetNow}
              className="shrink-0 h-9 w-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center justify-center transition-colors"
              title="現在時刻に戻す"
              aria-label="現在時刻に戻す"
            >
              <RotateCcw size={13} />
            </button>
          )}
        </div>
      </div>

      {/* ④ 登録ボタン */}
      <button
        type="submit"
        disabled={!isFormValid}
        className={`h-10 lg:h-9 px-5 w-full lg:w-auto rounded-xl text-xs md:text-sm font-bold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
          success
            ? 'bg-emerald-500 text-white shadow-sm'
            : isFormValid
            ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm'
            : 'bg-slate-200/80 dark:bg-slate-800 text-slate-400 cursor-not-allowed border border-slate-300/60 dark:border-slate-700'
        }`}
      >
        {success ? (
          <>
            <CheckCircle2 size={15} /> 登録完了
          </>
        ) : (
          <>
            <Send size={14} /> 登録
          </>
        )}
      </button>
    </form>
  );
}