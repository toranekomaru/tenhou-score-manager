import React, { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { Settings as SettingsType, Dan } from '../types';
import {
  Save,
  Trash2,
  AlertTriangle,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  FileJson,
  ShieldCheck,
  RefreshCw,
  X,
} from 'lucide-react';
import { calculateHistory, danOrder, sortRecordsChronologically } from '../utils/calculator';
import { clearSkippedKeys, loadSkippedKeys } from '../utils/importDedupe';
import {
  MAX_BACKUP_FILE_BYTES,
  ParsedBackupData,
  RestoreMode,
  exportCurrentBackup,
  loadLastBackupAt,
  parseBackupJson,
  restoreBackupData,
} from '../utils/backup';
import { downloadGamesCsv } from '../utils/recordFilterAndCsv';

interface Props {
  settings: SettingsType;
}

function formatDateTimeJa(iso: string | null): string {
  if (!iso) return '未実施';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${hh}:${mm}`;
}

export default function SettingsPanel({ settings }: Props) {
  const [dan, setDan] = useState<Dan>(settings.currentDan);
  const [point, setPoint] = useState<number>(settings.currentPoint);
  const [rating, setRating] = useState<number>(Math.round(settings.currentRating));
  const [delta1, setDelta1] = useState<number>(Math.round(settings.ratingDeltas?.[1] ?? 6));
  const [delta2, setDelta2] = useState<number>(Math.round(settings.ratingDeltas?.[2] ?? 2));
  const [delta3, setDelta3] = useState<number>(Math.round(settings.ratingDeltas?.[3] ?? -2));
  const [delta4, setDelta4] = useState<number>(Math.round(settings.ratingDeltas?.[4] ?? -6));
  const [msg, setMsg] = useState('');

  // バックアップ・復元用の状態
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => loadLastBackupAt());
  const [skippedKeyCount, setSkippedKeyCount] = useState<number>(() => loadSkippedKeys().size);
  const [exporting, setExporting] = useState(false);
  const [backupMsg, setBackupMsg] = useState('');
  const [backupErr, setBackupErr] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parsedBackup, setParsedBackup] = useState<ParsedBackupData | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('replace');
  const [restoreSkipped, setRestoreSkipped] = useState(true);
  const [restoreGoals, setRestoreGoals] = useState(true);
  const [overwriteSettingsInMerge, setOverwriteSettingsInMerge] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 全削除用の状態
  const [confirmClear, setConfirmClear] = useState(false);
  const [alsoClearSkipped, setAlsoClearSkipped] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [clearMsg, setClearMsg] = useState('');

  const recordCount = useLiveQuery(() => db.gameRecords.count(), [], 0);

  // 復元など外部から db.settings が更新された場合にフォームへ再同期
  const [prevSettings, setPrevSettings] = useState(settings);
  if (settings !== prevSettings) {
    setPrevSettings(settings);
    setDan(settings.currentDan);
    setPoint(settings.currentPoint);
    setRating(Math.round(settings.currentRating));
    setDelta1(Math.round(settings.ratingDeltas?.[1] ?? 6));
    setDelta2(Math.round(settings.ratingDeltas?.[2] ?? 2));
    setDelta3(Math.round(settings.ratingDeltas?.[3] ?? -2));
    setDelta4(Math.round(settings.ratingDeltas?.[4] ?? -6));
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const clampedRating = Math.max(0, Math.min(3000, Math.round(rating)));
    await db.settings.update(1, {
      currentDan: dan,
      currentPoint: Math.round(point),
      currentRating: clampedRating,
      ratingDeltas: {
        1: Math.round(delta1),
        2: Math.round(delta2),
        3: Math.round(delta3),
        4: Math.round(delta4),
      },
    });
    setRating(clampedRating);
    setMsg('設定を保存しました');
    setTimeout(() => setMsg(''), 3000);
  };

  const handleExportCsv = async () => {
    setExporting(true);
    setBackupErr('');
    setBackupMsg('');
    try {
      const raw = await db.gameRecords.orderBy('date').toArray();
      const sorted = sortRecordsChronologically(raw);
      const computed = calculateHistory(
        sorted,
        settings.currentDan,
        settings.currentPoint,
        settings.currentRating
      );
      const filename = downloadGamesCsv(computed, { filtered: false });
      setBackupMsg(`CSVファイルを出力しました（${filename} / ${computed.length}件）。`);
    } catch (err) {
      console.error(err);
      setBackupErr('CSVのエクスポート中にエラーが発生しました。');
    } finally {
      setExporting(false);
    }
  };

  const handleExportBackup = async () => {
    setExporting(true);
    setBackupErr('');
    setBackupMsg('');
    try {
      const { snapshot, filename } = await exportCurrentBackup();
      setLastBackupAt(snapshot.exportedAt);
      setSkippedKeyCount(snapshot.skippedKeys.length);
      setBackupMsg(
        `バックアップを保存しました（${filename} / 対局 ${snapshot.gameRecords.length}件・スキップ ${snapshot.skippedKeys.length}件）。`
      );
    } catch (err) {
      console.error(err);
      setBackupErr('バックアップのエクスポート中にエラーが発生しました。');
    } finally {
      setExporting(false);
    }
  };

  const handleBackupFile = async (file: File | undefined) => {
    if (!file) return;
    setBackupErr('');
    setBackupMsg('');
    setSelectedFileName(file.name);
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setParsedBackup(null);
      setBackupErr('バックアップファイルのサイズが大きすぎます（上限 20MB）。');
      return;
    }
    try {
      const text = await file.text();
      const result = parseBackupJson(text);
      if (!result.ok) {
        setParsedBackup(null);
        setBackupErr(result.error);
        return;
      }
      setParsedBackup(result.data);
      setRestoreMode('replace');
      setRestoreSkipped(true);
      setRestoreGoals(Boolean(result.data.goals));
      setOverwriteSettingsInMerge(false);
    } catch {
      setParsedBackup(null);
      setBackupErr('ファイルの読み込みに失敗しました。');
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await handleBackupFile(file);
  };

  const handleCancelRestore = () => {
    setParsedBackup(null);
    setSelectedFileName('');
    setBackupErr('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleExecuteRestore = async () => {
    if (!parsedBackup) return;
    setRestoring(true);
    setBackupErr('');
    setBackupMsg('');
    try {
      const res = await restoreBackupData(parsedBackup, {
        mode: restoreMode,
        overwriteSettingsInMerge,
        restoreSkippedKeys: restoreSkipped,
        restoreGoals,
      });
      setSkippedKeyCount(loadSkippedKeys().size);
      setParsedBackup(null);
      setSelectedFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (res.mode === 'replace') {
        setBackupMsg(
          `完全復元が完了しました（対局 ${res.addedRecords}件${res.restoredSettings ? '・初期設定' : ''}${
            res.restoredGoals ? '・目標設定' : ''
          }${restoreSkipped ? `・スキップ記録 ${res.restoredSkippedKeys}件` : ''}）。`
        );
      } else {
        setBackupMsg(
          `差分追加が完了しました（新規追加 ${res.addedRecords}件 / 重複スキップ ${res.skippedDuplicateRecords}件${
            res.restoredSettings ? '・初期設定を更新' : ''
          }${res.restoredGoals ? '・目標設定を復元' : ''}）。`
        );
      }
    } catch (err) {
      console.error(err);
      setBackupErr('復元処理中にエラーが発生しました。既存データは保護されています。');
    } finally {
      setRestoring(false);
    }
  };

  const handleClearDatabase = async () => {
    setClearing(true);
    setClearMsg('');
    try {
      await db.gameRecords.clear();
      if (alsoClearSkipped) {
        clearSkippedKeys();
        setSkippedKeyCount(0);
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
      {/* ===== ① 初期設定・仮レート増減フォーム ===== */}
      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
              Start Point / 初期Pt
            </label>
            <input
              type="number"
              value={point}
              onChange={(e) => setPoint(Number(e.target.value))}
              className="glass-input w-full font-medium focus:ring-purple-500/50 tabular-nums"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Start Rating / 初期R
            </label>
            <input
              type="number"
              step="1"
              min={0}
              max={3000}
              inputMode="numeric"
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="glass-input w-full font-medium focus:ring-purple-500/50 tabular-nums"
            />
          </div>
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
                step="1"
                inputMode="numeric"
                value={delta1}
                onChange={(e) => setDelta1(Number(e.target.value))}
                className="glass-input w-full font-bold text-center text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500/30 py-1.5"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 text-center">2位</label>
              <input
                type="number"
                step="1"
                inputMode="numeric"
                value={delta2}
                onChange={(e) => setDelta2(Number(e.target.value))}
                className="glass-input w-full font-bold text-center text-amber-600 dark:text-amber-400 focus:ring-yellow-500/30 py-1.5"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 text-center">3位</label>
              <input
                type="number"
                step="1"
                inputMode="numeric"
                value={delta3}
                onChange={(e) => setDelta3(Number(e.target.value))}
                className="glass-input w-full font-bold text-center text-purple-600 dark:text-purple-400 focus:ring-purple-500/30 py-1.5"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 text-center">4位</label>
              <input
                type="number"
                step="1"
                inputMode="numeric"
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

      {/* ===== ② JSONバックアップ（エクスポート／完全復元） ===== */}
      <div className="border-t border-slate-200 dark:border-slate-800 pt-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <FileJson size={16} className="text-indigo-500 dark:text-indigo-400" />
              JSONバックアップ（エクスポート / 完全復元）
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              全対局データ・初期設定・目標トラッカー設定・恒久スキップ記録を1つのJSONファイルに保存・復元できます。
            </p>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            最終バックアップ: <strong>{formatDateTimeJa(lastBackupAt)}</strong>
          </span>
        </div>

        {/* エクスポートカード */}
        <div className="rounded-2xl p-4 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 text-xs tabular-nums">
            <div className="font-bold text-slate-700 dark:text-slate-200">現在の保存データ</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              対局履歴 <strong>{recordCount}件</strong> / 恒久スキップ記録 <strong>{skippedKeyCount}件</strong> / 初期設定・目標設定
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting || recordCount === 0}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              title="Excel / Google スプレッドシート向けの全履歴CSVを書き出します"
            >
              <Download size={14} />
              CSV出力
            </button>
            <button
              type="button"
              onClick={handleExportBackup}
              disabled={exporting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download size={15} />
              {exporting ? '書き出し中...' : 'JSONでバックアップ保存'}
            </button>
          </div>
        </div>

        {/* 復元ドロップゾーン */}
        {!parsedBackup ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition-all ${
              isDragging
                ? 'border-indigo-500 bg-indigo-500/10'
                : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/40 hover:border-indigo-400 dark:hover:border-indigo-500/60'
            }`}
          >
            <Upload size={22} className="mx-auto mb-1.5 text-indigo-500 dark:text-indigo-400" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              バックアップJSONをドロップ、またはクリックして復元
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              選択後に中身をプレビュー確認してから「完全復元（上書き）」または「差分追加」を選べます
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => handleBackupFile(e.target.files?.[0])}
            />
          </div>
        ) : (
          /* 復元プレビュー＆実行パネル */
          <div className="rounded-2xl p-4 bg-indigo-50/60 dark:bg-indigo-500/10 border border-indigo-300/80 dark:border-indigo-500/35 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                  <ShieldCheck size={15} className="shrink-0" />
                  バックアップ内容の確認
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  ファイル: <strong className="font-mono">{selectedFileName}</strong>
                  {parsedBackup.exportedAt && (
                    <span className="ml-2 text-slate-500 dark:text-slate-400 tabular-nums">
                      (作成: {formatDateTimeJa(parsedBackup.exportedAt)})
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelRestore}
                disabled={restoring}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                aria-label="閉じる"
              >
                <X size={15} />
              </button>
            </div>

            {/* プレビューサマリー */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
              <div className="rounded-xl p-2.5 bg-white/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">対局データ</div>
                <div className="text-base font-black text-slate-800 dark:text-slate-100">
                  {parsedBackup.validRecords.length}件
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  鳳 {parsedBackup.roomCounts.phoenix} / 特 {parsedBackup.roomCounts.upper}
                </div>
              </div>
              <div className="rounded-xl p-2.5 bg-white/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">収録期間</div>
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 mt-0.5 leading-snug">
                  {parsedBackup.dateRange ? (
                    <>
                      <div>{parsedBackup.dateRange.first.slice(0, 10)}</div>
                      <div>〜 {parsedBackup.dateRange.last.slice(0, 10)}</div>
                    </>
                  ) : (
                    'なし'
                  )}
                </div>
              </div>
              <div className="rounded-xl p-2.5 bg-white/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">初期設定</div>
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 mt-0.5">
                  {parsedBackup.hasSettings
                    ? `${parsedBackup.settings.currentDan} ${parsedBackup.settings.currentPoint}pt / R${parsedBackup.settings.currentRating}`
                    : '未収録'}
                </div>
              </div>
              <div className="rounded-xl p-2.5 bg-white/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">付帯設定</div>
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 mt-0.5 leading-snug">
                  <div>スキップ: {parsedBackup.skippedKeys.length}件</div>
                  <div>目標設定: {parsedBackup.goals ? 'あり' : 'なし'}</div>
                </div>
              </div>
            </div>

            {parsedBackup.invalidRecordCount > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle size={14} className="shrink-0" />
                <span>形式不正のレコード {parsedBackup.invalidRecordCount}件 は自動的に除外されます。</span>
              </div>
            )}

            {/* 復元モード切替 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRestoreMode('replace')}
                className={`text-left rounded-xl p-3 border transition-all ${
                  restoreMode === 'replace'
                    ? 'border-indigo-500 bg-white dark:bg-slate-900 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/40 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  完全復元（現在のデータを上書き）
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  現在の対局・設定をバックアップ内容で丸ごと置き換えます。端末移行や初期化後の復元に最適です。
                </div>
              </button>
              <button
                type="button"
                onClick={() => setRestoreMode('merge')}
                className={`text-left rounded-xl p-3 border transition-all ${
                  restoreMode === 'merge'
                    ? 'border-indigo-500 bg-white dark:bg-slate-900 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/40 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  差分追加（既存データを残して統合）
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  今のデータを消さず、日時・logId が重複しない対局だけを追加します。
                </div>
              </button>
            </div>

            {/* 復元オプション */}
            <div className="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-200">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={restoreSkipped}
                  onChange={(e) => setRestoreSkipped(e.target.checked)}
                  className="w-4 h-4 rounded accent-indigo-600"
                />
                <span>
                  恒久スキップ記録（{parsedBackup.skippedKeys.length}件）も
                  {restoreMode === 'replace' ? '置き換える' : '統合する'}
                </span>
              </label>
              {parsedBackup.goals && (
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={restoreGoals}
                    onChange={(e) => setRestoreGoals(e.target.checked)}
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>目標トラッカー設定（目標 {parsedBackup.goals.targetDan} / R{parsedBackup.goals.targetRating}）も復元する</span>
                </label>
              )}
              {restoreMode === 'merge' && parsedBackup.hasSettings && (
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={overwriteSettingsInMerge}
                    onChange={(e) => setOverwriteSettingsInMerge(e.target.checked)}
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>初期設定・仮レート増減設定もバックアップの値で上書きする</span>
                </label>
              )}
            </div>

            {/* 上書き前の安全警告 */}
            {restoreMode === 'replace' && recordCount > 0 && (
              <div className="p-3 rounded-xl bg-rose-50/90 dark:bg-rose-500/10 border border-rose-300/70 dark:border-rose-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle size={14} className="shrink-0" />
                  現在の対局データ <strong>{recordCount}件</strong> は上書きされます。
                </span>
                <button
                  type="button"
                  onClick={handleExportBackup}
                  disabled={exporting}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 font-bold text-[11px] hover:bg-rose-50 dark:hover:bg-rose-500/20"
                >
                  先に今のデータを保存
                </button>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCancelRestore}
                disabled={restoring}
                className="px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleExecuteRestore}
                disabled={restoring}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50 transition-colors ${
                  restoreMode === 'replace'
                    ? 'bg-indigo-600 hover:bg-indigo-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                <RefreshCw size={13} className={restoring ? 'animate-spin' : ''} />
                {restoring
                  ? '復元中...'
                  : restoreMode === 'replace'
                  ? '完全復元を実行する'
                  : '差分追加を実行する'}
              </button>
            </div>
          </div>
        )}

        {backupErr && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{backupErr}</span>
          </div>
        )}

        {backupMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs flex items-start gap-2 font-semibold">
            <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
            <span>{backupMsg}</span>
          </div>
        )}
      </div>

      {/* ===== ③ データベース全削除 ===== */}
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
