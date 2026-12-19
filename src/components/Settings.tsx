import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { Settings as SettingsType, Dan } from '../types';
import { Save, Trash2, AlertTriangle } from 'lucide-react';
import { danOrder } from '../utils/calculator';
import { clearSkippedKeys } from '../utils/importDedupe';

interface Props {
  settings: SettingsType;
}

export default function SettingsPanel({ settings }: Props) {
  const [dan, setDan] = useState<Dan>(settings.currentDan);
  const [point, setPoint] = useState<number>(settings.currentPoint);
  const [rating, setRating] = useState<number>(settings.currentRating);
  const [delta1, setDelta1] = useState<number>(settings.ratingDeltas?.[1] ?? 6);
  const [delta2, setDelta2] = useState<number>(settings.ratingDeltas?.[2] ?? 2);
  const [delta3, setDelta3] = useState<number>(settings.ratingDeltas?.[3] ?? -2);
  const [delta4, setDelta4] = useState<number>(settings.ratingDeltas?.[4] ?? -6);
  const [msg, setMsg] = useState('');

  // 全削除用の状態
  const [confirmClear, setConfirmClear] = useState(false);
  const [alsoClearSkipped, setAlsoClearSkipped] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [clearMsg, setClearMsg] = useState('');

  const recordCount = useLiveQuery(() => db.gameRecords.count(), [], 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await db.settings.update(1, {
      currentDan: dan,
      currentPoint: point,
      currentRating: rating,
      ratingDeltas: {
        1: delta1,
        2: delta2,
        3: delta3,
        4: delta4,
      },
    });
    setMsg('設定を保存しました');
    setTimeout(() => setMsg(''), 3000);
  };

  const handleClearDatabase = async () => {
    setClearing(true);
    setClearMsg('');
    try {
      await db.gameRecords.clear();
      if (alsoClearSkipped) {
        clearSkippedKeys();
      }
      setConfirmClear(false);
      setClearMsg(
        alsoClearSkipped
          ? 'すべての対局データとスキップ記録を削除しました。'
          : 'すべての対局データを削除しました。'
      );
      setTimeout(() => setClearMsg(''), 4000);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-8">
      <form onSubmit={handleSave} className="space-y-6">
        <div className="space-y-2">
          <label className="block text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Start Dan / 初期段位
          </label>
          <select value={dan} onChange={(e) => setDan(e.target.value as Dan)} className="glass-input w-full font-medium">
            {danOrder.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label className="block text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Start Point / 初期ポイント
          </label>
          <input
            type="number"
            value={point}
            onChange={(e) => setPoint(Number(e.target.value))}
            className="glass-input w-full font-medium focus:ring-purple-500/50"
          />
        </div>
        <div className="space-y-2">
          <label className="block text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Start Rating / 初期R
          </label>
          <input
            type="number"
            step="0.1"
            value={rating}
            onChange={(e) => setRating(Number(e.target.value))}
            className="glass-input w-full font-medium focus:ring-purple-500/50"
          />
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800/80 pt-5 space-y-3">
          <h3 className="text-xs font-bold text-indigo-600 dark:text-indigo-300 tracking-wider uppercase">
            インポート用 仮レート増減設定
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            ログ取込時（R省略行・公開ログ等）、対局前Rに加算する仮のレーティング増減値を設定します。（1位＋6, 2位＋2, 3位-2, 4位-6 など）
          </p>
          <div className="grid grid-cols-4 gap-2.5">
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 text-center">1位</label>
              <input
                type="number"
                value={delta1}
                onChange={(e) => setDelta1(Number(e.target.value))}
                className="glass-input w-full font-bold text-center text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500/30 py-1.5"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 text-center">2位</label>
              <input
                type="number"
                value={delta2}
                onChange={(e) => setDelta2(Number(e.target.value))}
                className="glass-input w-full font-bold text-center text-amber-600 dark:text-amber-400 focus:ring-yellow-500/30 py-1.5"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 text-center">3位</label>
              <input
                type="number"
                value={delta3}
                onChange={(e) => setDelta3(Number(e.target.value))}
                className="glass-input w-full font-bold text-center text-purple-600 dark:text-purple-400 focus:ring-purple-500/30 py-1.5"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 text-center">4位</label>
              <input
                type="number"
                value={delta4}
                onChange={(e) => setDelta4(Number(e.target.value))}
                className="glass-input w-full font-bold text-center text-rose-600 dark:text-rose-400 focus:ring-rose-500/30 py-1.5"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="glass-button w-full bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm mt-4 py-2.5 text-sm font-bold rounded-xl"
        >
          <Save size={18} /> 設定を更新し、全履歴を再計算する
        </button>

        {msg && <p className="text-emerald-600 dark:text-emerald-400 text-center text-sm font-bold">{msg}</p>}
      </form>

      {/* ===== 端: データベース全削除 ===== */}
      <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
              <Trash2 size={13} /> データベース全削除
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              登録中の対局データ: <strong>{recordCount}件</strong>（初期設定の値は保持されます）
            </p>
          </div>
          {!confirmClear && (
            <button
              type="button"
              onClick={() => {
                setConfirmClear(true);
                setClearMsg('');
              }}
              disabled={recordCount === 0}
              className="px-3 py-1.5 rounded-xl text-xs font-bold border border-rose-300 dark:border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              全削除...
            </button>
          )}
        </div>

        {confirmClear && (
          <div className="rounded-xl p-3.5 bg-rose-50/80 dark:bg-rose-500/10 border border-rose-300/70 dark:border-rose-500/30 space-y-3">
            <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>
                対局データ <strong>{recordCount}件</strong> をすべて削除します。この操作は元に戻せません。
              </span>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={alsoClearSkipped}
                onChange={(e) => setAlsoClearSkipped(e.target.checked)}
                className="w-4 h-4 rounded accent-rose-600"
              />
              <span>恒久スキップ記録もあわせてリセットする（のどっちログ等を最初から貼り直す場合は推奨）</span>
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                disabled={clearing}
                className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleClearDatabase}
                disabled={clearing}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
              >
                <Trash2 size={13} />
                {clearing ? '削除中...' : '完全に削除する'}
              </button>
            </div>
          </div>
        )}

        {clearMsg && (
          <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center">
            {clearMsg}
          </p>
        )}
      </div>
    </div>
  );
}