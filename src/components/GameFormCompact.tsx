import React, { useState, useEffect } from 'react';
import { db } from '../db/db';
import { Rank, Rule, Room } from '../types';
import { Send, CheckCircle2 } from 'lucide-react';

export default function GameFormCompact() {
  const getLocalISOString = () => {
    const tzoffset = new Date().getTimezoneOffset() * 60000;
    return new Date(Date.now() - tzoffset).toISOString().slice(0, 16);
  };

  const [date, setDate] = useState(getLocalISOString());
  const [isDateModified, setIsDateModified] = useState(false);
  const [rank, setRank] = useState<Rank | null>(null);
  const [rule, setRule] = useState<Rule | ''>('');
  const [room, setRoom] = useState<Room | ''>('');
  const [rating, setRating] = useState<number | ''>('');
  const [success, setSuccess] = useState(false);

  // ユーザーが手動で日付を変更しない限り、日時を現在の時刻に追従させる
  useEffect(() => {
    if (!isDateModified) {
      const timer = setInterval(() => {
        setDate(getLocalISOString());
      }, 10000);
      return () => clearInterval(timer);
    }
  }, [isDateModified]);

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDate(e.target.value);
    setIsDateModified(true);
  };

  const isFormValid = rank !== null && rule !== '' && room !== '' && rating !== '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;
    await db.gameRecords.add({
      date,
      rank: rank!,
      rule: rule as Rule,
      room: room as Room,
      startDan: '4段',
      rating: rating as number,
      finalScore: 0,
    });
    setSuccess(true);
    setTimeout(() => setSuccess(false), 2000);
    setDate(getLocalISOString());
    setIsDateModified(false);
    setRank(null);
    setRule('');
    setRoom('');
    setRating('');
  };

  const rankActiveClass = (r: Rank) => {
    if (r === 1) return 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-sm';
    if (r === 2) return 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300 shadow-sm';
    if (r === 3) return 'bg-purple-500/15 border-purple-500 text-purple-700 dark:text-purple-300 shadow-sm';
    return 'bg-rose-500/15 border-rose-500 text-rose-700 dark:text-rose-300 shadow-sm';
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col md:flex-row md:items-center gap-2.5 md:gap-2 w-full">
      {/* 順位ボタン */}
      <div className="grid grid-cols-4 gap-1.5 md:flex md:gap-1 w-full md:w-auto">
        {([1, 2, 3, 4] as Rank[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRank(r)}
            className={`h-11 md:w-10 md:h-9 rounded-xl text-base md:text-sm font-extrabold border transition-all duration-150 ${
              rank === r
                ? rankActiveClass(r)
                : 'border-slate-300/80 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-500'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      {/* ルール・卓 */}
      <div className="grid grid-cols-2 gap-2 w-full md:w-auto md:flex md:gap-2">
        <select
          value={rule}
          onChange={(e) => setRule(e.target.value as Rule | '')}
          className="glass-input text-xs md:text-sm h-10 md:h-9 px-2.5 py-0 w-full md:w-28 font-semibold rounded-xl"
        >
          <option value="" disabled>ルール</option>
          <option value="東風">東風</option>
          <option value="東南">東南</option>
        </select>

        <select
          value={room}
          onChange={(e) => setRoom(e.target.value as Room | '')}
          className="glass-input text-xs md:text-sm h-10 md:h-9 px-2.5 py-0 w-full md:w-28 font-semibold rounded-xl"
        >
          <option value="" disabled>卓</option>
          <option value="特上卓">特上卓</option>
          <option value="鳳凰卓">鳳凰卓</option>
        </select>
      </div>

      {/* 対局後R・日時 */}
      <div className="flex gap-2 w-full md:w-auto">
        <input
          type="number"
          step="0.1"
          min={0}
          max={3000}
          value={rating}
          placeholder="対局後R"
          onChange={(e) => setRating(e.target.value === '' ? '' : Number(e.target.value))}
          className="glass-input text-xs md:text-sm h-10 md:h-9 px-3 py-0 w-1/3 md:w-28 font-bold tabular-nums rounded-xl"
        />
        <input
          type="datetime-local"
          value={date}
          onChange={handleDateChange}
          className="glass-input text-xs md:text-sm h-10 md:h-9 px-2.5 py-0 w-2/3 md:w-44 text-slate-600 dark:text-slate-300 tabular-nums rounded-xl"
        />
      </div>

      {/* 登録ボタン */}
      <button
        type="submit"
        disabled={!isFormValid}
        className={`h-11 md:h-9 px-5 w-full md:w-auto md:ml-auto rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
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