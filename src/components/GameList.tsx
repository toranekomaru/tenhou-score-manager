import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Dan, GameRecord, Rank, Room, Rule } from '../types';
import { db } from '../db/db';
import { isValidRoomForDan, resolveRoomForDan } from '../utils/calculator';
import {
  DanFilter,
  PeriodPreset,
  downloadGamesCsv,
  filterRecordsByPeriodAndDan,
  getAvailableDans,
  getPeriodPresetRange,
  isDateRangeInverted,
} from '../utils/recordFilterAndCsv';
import {
  Trash2,
  Pencil,
  Check,
  X,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Calendar,
  Download,
  AlertTriangle,
  LayoutGrid,
  Table2,
  Lock,
} from 'lucide-react';

interface Props {
  records: GameRecord[];
}

type TableFilter = 'all' | '鳳東' | '鳳南' | '特南' | '特東';
type TableCode = '鳳東' | '鳳南' | '特南' | '特東';
type RankFilter = 'all' | 1 | 2 | 3 | 4;
type ViewMode = 'card' | 'table';

const VIEW_MODE_STORAGE_KEY = 'tenhou_gamelist_view_mode';

interface EditPayload {
  date: string;
  room: Room;
  rule: Rule;
  rank: Rank;
  rating: number;
}

interface GameRowProps {
  record: GameRecord;
  isOdd: boolean;
  isEditing: boolean;
  onStartEdit: (id: number) => void;
  onCancelEdit: () => void;
  onSaveEdit: (id: number, payload: EditPayload) => void;
  onDelete: (id?: number) => void;
}

const RANK_BADGE: Record<number, string> = {
  1: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  2: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  3: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
  4: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
};

const RANK_ACTIVE_CLASS: Record<Rank, string> = {
  1: 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300',
  2: 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300',
  3: 'bg-purple-500/20 border-purple-500 text-purple-700 dark:text-purple-300',
  4: 'bg-rose-500/20 border-rose-500 text-rose-700 dark:text-rose-300',
};

function toTableCode(room: Room, rule: Rule): TableCode {
  if (room === '鳳凰卓') return rule === '東風' ? '鳳東' : '鳳南';
  return rule === '東風' ? '特東' : '特南';
}

function fromTableCode(code: TableCode): { room: Room; rule: Rule } {
  switch (code) {
    case '鳳東':
      return { room: '鳳凰卓', rule: '東風' };
    case '鳳南':
      return { room: '鳳凰卓', rule: '東南' };
    case '特東':
      return { room: '特上卓', rule: '東風' };
    case '特南':
      return { room: '特上卓', rule: '東南' };
  }
}

function toDatetimeLocalValue(dateStr: string): string {
  const normalized = dateStr.trim().replace(' ', 'T');
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(normalized);
  if (match) return match[1];
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

const GameRow = React.memo(function GameRow({
  record: r,
  isOdd,
  isEditing,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
}: GameRowProps) {
  const [draftDate, setDraftDate] = useState('');
  const [draftTable, setDraftTable] = useState<TableCode>('鳳南');
  const [draftRank, setDraftRank] = useState<Rank>(1);
  const [draftRating, setDraftRating] = useState('');
  const ratingInputRef = useRef<HTMLInputElement>(null);

  const canPhoenix = isValidRoomForDan('鳳凰卓', r.startDan);

  useEffect(() => {
    if (isEditing) {
      setDraftDate(toDatetimeLocalValue(r.date));
      setDraftTable(toTableCode(resolveRoomForDan(r.room, r.startDan), r.rule));
      setDraftRank(r.rank);
      setDraftRating(
        r.rating !== undefined && Number.isFinite(r.rating) ? String(Math.round(r.rating)) : ''
      );
      setTimeout(() => ratingInputRef.current?.focus(), 0);
    }
  }, [isEditing, r.date, r.room, r.rule, r.rank, r.rating, r.startDan]);

  const tableLabel = toTableCode(r.room, r.rule);
  const tableBadgeClass =
    tableLabel === '鳳東'
      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20'
      : tableLabel === '鳳南'
      ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20'
      : tableLabel === '特南'
      ? 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20'
      : 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/20';

  const formattedDate = useMemo(() => {
    const d = new Date(r.date);
    if (isNaN(d.getTime())) return r.date;
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${yy}/${mm}/${dd} ${hh}:${mi}`;
  }, [r.date]);

  const parsedRating = draftRating.trim() === '' ? NaN : Number(draftRating);
  const isDraftValid =
    draftDate.trim() !== '' && Number.isInteger(parsedRating) && parsedRating >= 0 && parsedRating <= 3000;

  const commitEdit = () => {
    if (!isDraftValid || r.id === undefined) return;
    const { room: parsedRoom, rule } = fromTableCode(draftTable);
    const room = resolveRoomForDan(parsedRoom, r.startDan);
    onSaveEdit(r.id, {
      date: draftDate,
      room,
      rule,
      rank: draftRank,
      rating: parsedRating,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit();
    } else if (e.key === 'Escape') {
      onCancelEdit();
    }
  };

  if (isEditing) {
    return (
      <tr className="bg-indigo-50/70 dark:bg-indigo-500/10" onKeyDown={handleKeyDown}>
        <td className="px-3 py-2 text-center text-xs font-bold text-indigo-600 dark:text-indigo-300 tabular-nums">
          {r.gameIndex}
        </td>
        <td className="px-2 py-2">
          <input
            type="datetime-local"
            value={draftDate}
            onChange={(e) => setDraftDate(e.target.value)}
            aria-label="日時"
            className="w-40 px-2 py-1 rounded-lg text-xs font-semibold tabular-nums bg-white dark:bg-slate-800 border border-indigo-400/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </td>
        <td className="px-2 py-2 text-center">
          <select
            value={draftTable}
            onChange={(e) => {
              const next = e.target.value as TableCode;
              if (!canPhoenix && fromTableCode(next).room === '鳳凰卓') return;
              setDraftTable(next);
            }}
            aria-label="卓"
            title={!canPhoenix ? `${r.startDan}の対局のため鳳凰卓は選択できません` : undefined}
            className="px-1.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 border border-indigo-400/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          >
            <option value="鳳東" disabled={!canPhoenix}>
              {canPhoenix ? '鳳東' : '鳳東 (7段〜)'}
            </option>
            <option value="鳳南" disabled={!canPhoenix}>
              {canPhoenix ? '鳳南' : '鳳南 (7段〜)'}
            </option>
            <option value="特東">特東</option>
            <option value="特南">特南</option>
          </select>
        </td>
        <td className="px-2 py-2 text-center">
          <div className="inline-flex gap-0.5">
            {([1, 2, 3, 4] as Rank[]).map((rk) => (
              <button
                key={rk}
                type="button"
                onClick={() => setDraftRank(rk)}
                className={`w-6 h-6 rounded-md text-xs font-extrabold border transition-all ${
                  draftRank === rk
                    ? RANK_ACTIVE_CLASS[rk]
                    : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                {rk}
              </button>
            ))}
          </div>
        </td>
        <td className="px-3 py-2 text-right text-[11px] text-slate-400 italic">再計算</td>
        <td className="px-3 py-2 text-center text-[11px] text-slate-400 italic">自動再計算</td>
        <td className="px-2 py-2 text-center">
          <input
            ref={ratingInputRef}
            type="number"
            step="1"
            inputMode="numeric"
            min={0}
            max={3000}
            value={draftRating}
            onChange={(e) => setDraftRating(e.target.value)}
            aria-label="レート"
            className="w-20 px-2 py-1 text-right rounded-lg text-xs font-bold tabular-nums bg-white dark:bg-slate-800 border border-indigo-400/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </td>
        <td className="px-2 py-2 text-center">
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={commitEdit}
              disabled={!isDraftValid}
              className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 transition-colors"
              title="保存 (Enter)"
              aria-label="保存"
            >
              <Check size={13} />
            </button>
            <button
              type="button"
              onClick={onCancelEdit}
              className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 transition-colors"
              title="キャンセル (Esc)"
              aria-label="キャンセル"
            >
              <X size={13} />
            </button>
          </div>
        </td>
      </tr>
    );
  }

  const delta = r.delta ?? 0;
  const displayRating = Math.round(r.ratingAfter ?? r.rating);
  const ratingDelta = Math.round(r.ratingDelta ?? 0);

  return (
    <tr
      className={`transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/40 ${
        isOdd ? 'bg-slate-50/40 dark:bg-slate-900/25' : ''
      }`}
    >
      <td className="px-3 py-2.5 text-center text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        {r.gameIndex}
      </td>
      <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
        {formattedDate}
      </td>
      <td className="px-3 py-2.5 text-center">
        <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border ${tableBadgeClass}`}>
          {tableLabel}
        </span>
      </td>
      <td className="px-3 py-2.5 text-center">
        <span
          className={`inline-flex items-center justify-center w-6 h-6 rounded-lg text-xs font-extrabold border ${
            RANK_BADGE[r.rank] ?? ''
          }`}
        >
          {r.rank}
        </span>
      </td>
      <td
        className={`px-3 py-2.5 text-right text-xs font-bold tabular-nums ${
          delta > 0
            ? 'text-emerald-600 dark:text-emerald-400'
            : delta < 0
            ? 'text-rose-600 dark:text-rose-400'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        {delta > 0 ? `+${delta}` : delta}
      </td>
      <td className="px-3 py-2.5 text-center text-xs tabular-nums">
        <span className="font-semibold text-indigo-600 dark:text-indigo-300">{r.danAfter}</span>
        <span className="mx-1 text-slate-400">/</span>
        <span className="font-bold text-slate-700 dark:text-slate-200">{r.pointAfter}pt</span>
      </td>
      <td className="px-3 py-2.5 text-center text-xs tabular-nums">
        <span className="font-bold text-slate-800 dark:text-slate-100">
          {displayRating}
        </span>
        <span
          className={`ml-1.5 text-[10px] font-bold ${
            ratingDelta > 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : ratingDelta < 0
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-400'
          }`}
        >
          ({ratingDelta > 0 ? `+${ratingDelta}` : ratingDelta})
        </span>
      </td>
      <td className="px-3 py-2.5 text-center">
        <div className="inline-flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => r.id !== undefined && onStartEdit(r.id)}
            className="text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 p-1 rounded-lg hover:bg-indigo-500/10 transition-colors"
            title="編集（日時・卓・順位・R）"
            aria-label="編集"
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            onClick={() => onDelete(r.id)}
            className="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 p-1 rounded-lg hover:bg-rose-500/10 transition-colors"
            title="削除"
            aria-label="削除"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
});

const GameCard = React.memo(function GameCard({
  record: r,
  isEditing,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
}: Omit<GameRowProps, 'isOdd'>) {
  const [draftDate, setDraftDate] = useState('');
  const [draftTable, setDraftTable] = useState<TableCode>('鳳南');
  const [draftRank, setDraftRank] = useState<Rank>(1);
  const [draftRating, setDraftRating] = useState('');

  const canPhoenix = isValidRoomForDan('鳳凰卓', r.startDan);

  useEffect(() => {
    if (isEditing) {
      setDraftDate(toDatetimeLocalValue(r.date));
      setDraftTable(toTableCode(resolveRoomForDan(r.room, r.startDan), r.rule));
      setDraftRank(r.rank);
      setDraftRating(
        r.rating !== undefined && Number.isFinite(r.rating) ? String(Math.round(r.rating)) : ''
      );
    }
  }, [isEditing, r.date, r.room, r.rule, r.rank, r.rating, r.startDan]);

  const formattedDate = useMemo(() => {
    const normalized = r.date.includes(' ') ? r.date.replace(' ', 'T') : r.date;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return r.date;
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${yy}/${mm}/${dd} ${hh}:${mi}`;
  }, [r.date]);

  const tableLabel = toTableCode(r.room, r.rule);
  const tableBadgeClass =
    r.room === '鳳凰卓'
      ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30'
      : 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30';

  const parsedRating = draftRating.trim() === '' ? NaN : Number(draftRating);
  const isDraftValid =
    draftDate.trim() !== '' &&
    Number.isInteger(parsedRating) &&
    parsedRating >= 0 &&
    parsedRating <= 3000;

  const commitEdit = () => {
    if (!isDraftValid || r.id === undefined) return;
    const { room: parsedRoom, rule } = fromTableCode(draftTable);
    const room = resolveRoomForDan(parsedRoom, r.startDan);
    onSaveEdit(r.id, {
      date: draftDate,
      room,
      rule,
      rank: draftRank,
      rating: parsedRating,
    });
  };

  if (isEditing) {
    return (
      <div className="rounded-xl p-3.5 bg-indigo-50/80 dark:bg-indigo-500/10 border border-indigo-400/60 space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-indigo-700 dark:text-indigo-300 tabular-nums">
            #{r.gameIndex} を編集
          </span>
          <button
            type="button"
            onClick={onCancelEdit}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            aria-label="キャンセル"
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-2.5">
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mb-1">日時</label>
            <input
              type="datetime-local"
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              className="glass-input w-full h-10 px-3 text-xs font-semibold tabular-nums rounded-xl"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-[10.5px] font-bold text-slate-500 dark:text-slate-400">卓</label>
              {!canPhoenix && (
                <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                  {r.startDan}のため鳳凰卓は選択不可
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['鳳東', '鳳南', '特東', '特南'] as TableCode[]).map((code) => {
                const isDisabled = fromTableCode(code).room === '鳳凰卓' && !canPhoenix;
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      if (!isDisabled) setDraftTable(code);
                    }}
                    title={isDisabled ? '鳳凰卓は7段以上から選択できます（6段以下は参加できません）' : undefined}
                    className={`h-9 rounded-lg text-xs font-extrabold border transition-all inline-flex items-center justify-center gap-1 ${
                      draftTable === code
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                        : isDisabled
                        ? 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400/70 dark:text-slate-600 cursor-not-allowed'
                        : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isDisabled && <Lock size={11} className="shrink-0 opacity-80" />}
                    <span>{code}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mb-1">順位</label>
            <div className="grid grid-cols-4 gap-1.5">
              {([1, 2, 3, 4] as Rank[]).map((rk) => (
                <button
                  key={rk}
                  type="button"
                  onClick={() => setDraftRank(rk)}
                  className={`h-10 rounded-xl text-sm font-extrabold border transition-all ${
                    draftRank === rk
                      ? RANK_ACTIVE_CLASS[rk]
                      : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {rk}位
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mb-1">対局後レート (R)</label>
            <input
              type="number"
              step="1"
              inputMode="numeric"
              min={0}
              max={3000}
              value={draftRating}
              onChange={(e) => setDraftRating(e.target.value)}
              className="glass-input w-full h-10 px-3 text-sm font-extrabold tabular-nums rounded-xl"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onCancelEdit}
            className="h-10 rounded-xl text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={commitEdit}
            disabled={!isDraftValid}
            className="h-10 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 inline-flex items-center justify-center gap-1"
          >
            <Check size={14} /> 保存する
          </button>
        </div>
      </div>
    );
  }

  const delta = r.delta ?? 0;
  const displayRating = Math.round(r.ratingAfter ?? r.rating);
  const ratingDelta = Math.round(r.ratingDelta ?? 0);

  return (
    <div className="rounded-xl p-3 bg-white/95 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-700/70 shadow-xs space-y-2.5 tabular-nums">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">#{r.gameIndex}</span>
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">{formattedDate}</span>
          <span className={`inline-block px-2 py-0.5 rounded-md text-[10.5px] font-bold border shrink-0 ${tableBadgeClass}`}>
            {tableLabel}
          </span>
        </div>
        <div className="inline-flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => r.id !== undefined && onStartEdit(r.id)}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-500/10 active:scale-95 transition-all"
            title="編集"
            aria-label="編集"
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            onClick={() => onDelete(r.id)}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-500/10 active:scale-95 transition-all"
            title="削除"
            aria-label="削除"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center text-base font-black border shrink-0 ${
            RANK_BADGE[r.rank] ?? ''
          }`}
        >
          {r.rank}
        </div>
        <div className="grid grid-cols-3 gap-2 flex-1 min-w-0">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2 py-1.5 text-center">
            <div className="text-[9.5px] font-semibold text-slate-400">±Pt</div>
            <div
              className={`text-xs font-extrabold ${
                delta > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : delta < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {delta > 0 ? `+${delta}` : delta}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2 py-1.5 text-center">
            <div className="text-[9.5px] font-semibold text-slate-400">段位 / Pt</div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
              <span className="text-indigo-600 dark:text-indigo-300">{r.danAfter}</span>{' '}
              {r.pointAfter}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2 py-1.5 text-center">
            <div className="text-[9.5px] font-semibold text-slate-400">レート</div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {displayRating}
              <span
                className={`ml-0.5 text-[10px] font-bold ${
                  ratingDelta > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : ratingDelta < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-400'
                }`}
              >
                ({ratingDelta > 0 ? `+${ratingDelta}` : ratingDelta})
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

const PERIOD_PRESETS: { id: PeriodPreset; label: string }[] = [
  { id: 'thisMonth', label: '今月' },
  { id: 'lastMonth', label: '先月' },
  { id: 'last30Days', label: '直近30日' },
  { id: 'thisYear', label: '今年' },
];

const GameList = React.memo(function GameList({ records }: Props) {
  const [tableFilter, setTableFilter] = useState<TableFilter>('all');
  const [rankFilter, setRankFilter] = useState<RankFilter>('all');
  const [danFilter, setDanFilter] = useState<DanFilter>('全段位');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === 'card' || saved === 'table') return saved;
    } catch {
      // ignore
    }
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
      ? 'card'
      : 'table';
  });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    setEditingId(null);
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const handleStartEdit = useCallback((id: number) => setEditingId(id), []);
  const handleCancelEdit = useCallback(() => setEditingId(null), []);

  const handleSaveEdit = useCallback(async (id: number, payload: EditPayload) => {
    await db.gameRecords.update(id, {
      date: payload.date,
      room: payload.room,
      rule: payload.rule,
      rank: payload.rank,
      rating: payload.rating,
    });
    setEditingId(null);
  }, []);

  const handleDelete = useCallback(async (id?: number) => {
    if (id === undefined) return;
    if (window.confirm('この対局記録を削除しますか？')) {
      await db.gameRecords.delete(id);
      setEditingId((prev) => (prev === id ? null : prev));
    }
  }, []);

  const availableDans = useMemo(() => getAvailableDans(records), [records]);
  const effectiveDanFilter: DanFilter =
    danFilter === '全段位' || availableDans.includes(danFilter as Dan) ? danFilter : '全段位';
  const rangeInverted = isDateRangeInverted(dateFrom, dateTo);

  const filteredChronological = useMemo(() => {
    const byPeriodAndDan = filterRecordsByPeriodAndDan(records, {
      dateFrom,
      dateTo,
      danFilter: effectiveDanFilter,
    });
    const result: GameRecord[] = [];
    for (let i = 0; i < byPeriodAndDan.length; i++) {
      const r = byPeriodAndDan[i];
      if (tableFilter === '鳳東' && !(r.room === '鳳凰卓' && r.rule === '東風')) continue;
      if (tableFilter === '鳳南' && !(r.room === '鳳凰卓' && r.rule === '東南')) continue;
      if (tableFilter === '特南' && !(r.room === '特上卓' && r.rule === '東南')) continue;
      if (tableFilter === '特東' && !(r.room === '特上卓' && r.rule === '東風')) continue;
      if (rankFilter !== 'all' && r.rank !== rankFilter) continue;
      result.push(r);
    }
    return result;
  }, [records, tableFilter, rankFilter, dateFrom, dateTo, effectiveDanFilter]);

  const reversedRecords = useMemo(
    () => [...filteredChronological].reverse(),
    [filteredChronological]
  );

  const hasFilter =
    tableFilter !== 'all' ||
    rankFilter !== 'all' ||
    effectiveDanFilter !== '全段位' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const resetAllFilters = () => {
    setTableFilter('all');
    setRankFilter('all');
    setDanFilter('全段位');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    setEditingId(null);
  };

  const totalCount = reversedRecords.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(page, totalPages);

  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return reversedRecords.slice(start, start + pageSize);
  }, [reversedRecords, currentPage, pageSize]);

  if (records.length === 0) {
    return (
      <div className="py-14 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/30">
        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">対局履歴がありません</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          上の入力フォームまたは「ログをインポート」から記録を追加してください。
        </p>
      </div>
    );
  }

  const startItem = totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalCount);

  return (
    <div className="space-y-4">
      {/* ===== フィルターバー ===== */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* 卓フィルター */}
          <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            {(['all', '鳳東', '鳳南', '特南', '特東'] as const).map((item) => {
              const isSelected = tableFilter === item;
              return (
                <button
                  key={item}
                  onClick={() => {
                    setTableFilter(tableFilter === item ? 'all' : item);
                    setPage(1);
                    setEditingId(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    isSelected
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item === 'all' ? '全卓' : item}
                </button>
              );
            })}
          </div>

          {/* 順位フィルター */}
          <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            {(['all', 1, 2, 3, 4] as const).map((item) => {
              const isSelected = rankFilter === item;
              const activeText =
                item === 1
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : item === 2
                  ? 'text-amber-600 dark:text-amber-400'
                  : item === 3
                  ? 'text-purple-600 dark:text-purple-400'
                  : item === 4
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-indigo-600 dark:text-indigo-300';
              return (
                <button
                  key={item}
                  onClick={() => {
                    setRankFilter(rankFilter === item ? 'all' : item);
                    setPage(1);
                    setEditingId(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    isSelected
                      ? `bg-white dark:bg-slate-700 ${activeText} shadow-sm`
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item === 'all' ? '全順位' : `${item}位`}
                </button>
              );
            })}
          </div>
        </div>

        {/* 件数 & 表示件数 & クリア */}
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-semibold tabular-nums">
            {totalCount === records.length ? `全${records.length}件` : `${totalCount} / ${records.length}件`}
          </span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
              setEditingId(null);
            }}
            className="glass-input text-xs font-bold py-1.5 px-2.5 h-8"
            aria-label="1ページの表示件数"
          >
            <option value={50}>50件</option>
            <option value={100}>100件</option>
            <option value={200}>200件</option>
          </select>
          {hasFilter && (
            <button
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-500 dark:hover:text-rose-400 transition-colors"
            >
              <RotateCcw size={12} />
              <span>クリア</span>
            </button>
          )}
          <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-300/60 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => changeViewMode('card')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold transition-all ${
                viewMode === 'card'
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
              title="カード表示（スマホ向け）"
              aria-label="カード表示"
            >
              <LayoutGrid size={13} />
              <span className="hidden sm:inline">カード</span>
            </button>
            <button
              type="button"
              onClick={() => changeViewMode('table')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold transition-all ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
              title="表表示"
              aria-label="表表示"
            >
              <Table2 size={13} />
              <span className="hidden sm:inline">表</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => downloadGamesCsv(filteredChronological, { filtered: hasFilter })}
            disabled={totalCount === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            title="絞り込み結果（時系列昇順）をCSV出力（Excel対応 UTF-8 BOM付き）"
          >
            <Download size={13} />
            <span>CSV</span>
          </button>
        </div>

        {/* 2段目: 期間・段位フィルター */}
        <div className="w-full flex flex-wrap items-center gap-2 pt-1">
          <div className="inline-flex items-center gap-1.5 text-xs">
            <Calendar size={13} className="text-indigo-500 dark:text-indigo-400 shrink-0" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
                setEditingId(null);
              }}
              aria-label="開始日"
              className="glass-input h-8 px-2 py-1 text-xs font-semibold tabular-nums rounded-lg"
            />
            <span className="text-slate-400 font-bold">〜</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
                setEditingId(null);
              }}
              aria-label="終了日"
              className="glass-input h-8 px-2 py-1 text-xs font-semibold tabular-nums rounded-lg"
            />
          </div>

          <div className="inline-flex flex-wrap items-center gap-1">
            {PERIOD_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  const range = getPeriodPresetRange(p.id);
                  setDateFrom(range.from);
                  setDateTo(range.to);
                  setPage(1);
                  setEditingId(null);
                }}
                className="px-2 py-1 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>

          <select
            value={effectiveDanFilter}
            onChange={(e) => {
              setDanFilter(e.target.value as DanFilter);
              setPage(1);
              setEditingId(null);
            }}
            aria-label="段位フィルター"
            className="glass-input h-8 px-2.5 py-1 text-xs font-bold rounded-lg"
          >
            <option value="全段位">全段位</option>
            {availableDans.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {rangeInverted && (
        <div className="p-2.5 rounded-xl bg-rose-50/90 dark:bg-rose-500/10 border border-rose-300/70 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
          <AlertTriangle size={14} className="shrink-0" />
          <span>開始日（{dateFrom}）が終了日（{dateTo}）より後になっています。日付範囲を確認してください。</span>
        </div>
      )}

      {totalCount === 0 ? (
        <div className="py-12 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400">
          <p className="text-sm font-semibold">条件に一致する対局履歴がありません。</p>
          <button
            onClick={resetAllFilters}
            className="mt-2 text-xs text-indigo-600 dark:text-indigo-400 font-bold underline underline-offset-2"
          >
            フィルターを解除する
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden">
          {viewMode === 'card' ? (
            <div className="p-2.5 sm:p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {paginatedRecords.map((r, i) => (
                <GameCard
                  key={r.id ?? r.gameIndex ?? i}
                  record={r}
                  isEditing={editingId === r.id}
                  onStartEdit={handleStartEdit}
                  onCancelEdit={handleCancelEdit}
                  onSaveEdit={handleSaveEdit}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left whitespace-nowrap">
                <thead className="bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 text-xs font-bold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-12">No.</th>
                    <th className="px-3 py-2.5 text-left">日時</th>
                    <th className="px-3 py-2.5 text-center w-20">卓</th>
                    <th className="px-3 py-2.5 text-center w-28">順位</th>
                    <th className="px-3 py-2.5 text-right w-20">±Pt</th>
                    <th className="px-3 py-2.5 text-center">段位 / Pt</th>
                    <th className="px-3 py-2.5 text-center">レート (R)</th>
                    <th className="px-3 py-2.5 text-center w-20">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                  {paginatedRecords.map((r, i) => (
                    <GameRow
                      key={r.id ?? r.gameIndex ?? i}
                      record={r}
                      isOdd={i % 2 !== 0}
                      isEditing={editingId === r.id}
                      onStartEdit={handleStartEdit}
                      onCancelEdit={handleCancelEdit}
                      onSaveEdit={handleSaveEdit}
                      onDelete={handleDelete}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ページネーション */}
          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              {startItem}〜{endItem}件 / 全{totalCount}件（{currentPage}/{totalPages}ページ）
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage(1)}
                  disabled={currentPage === 1}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                  aria-label="最初のページ"
                >
                  <ChevronsLeft size={14} />
                </button>
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                  aria-label="前のページ"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                  aria-label="次のページ"
                >
                  <ChevronRight size={14} />
                </button>
                <button
                  onClick={() => setPage(totalPages)}
                  disabled={currentPage === totalPages}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                  aria-label="最後のページ"
                >
                  <ChevronsRight size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

export default GameList;