import React, { useMemo, useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Target,
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  Sparkles,
  Award,
  Flag,
  Calculator,
  RotateCcw,
  Plus,
  Minus,
  Info,
  SlidersHorizontal,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Layers,
  Lock,
} from 'lucide-react';
import { Dan, GameRecord, Room, Rule, Settings } from '../types';
import { danConfig, danOrder } from '../utils/calculator';
import {
  SimBasis,
  SimScope,
  SimRuleMode,
  RankRates,
  RankCounts,
  MixedRateProfile,
  GoalSettings,
  getDefaultRoomAndRule,
  getDefaultSimRuleMode,
  isValidRoomForDan,
  loadGoalSettings,
  saveGoalSettings,
  clearGoalSettings,
  getDefaultGoalSettings,
  summarizeRecordsForSim,
  normalizeRates,
  calcBoundaryInfo,
  calcMixedBreakeven,
  calcStableDanByRoom,
  calcStableDanFromProfile,
  runDanDpSimulation,
  buildRoadmap,
  simulateScenario,
} from '../utils/danSimulator';
import DanProbHistoryChart from './DanProbHistoryChart';

interface Props {
  records: GameRecord[];
  settings: Settings;
}

const BASIS_OPTIONS: { id: SimBasis; label: string }[] = [
  { id: 'all', label: '全戦' },
  { id: 'recent100', label: '直近100戦' },
  { id: 'recent300', label: '直近300戦' },
  { id: 'recent500', label: '直近500戦' },
  { id: 'custom', label: 'カスタム' },
];

const RULE_MODE_OPTIONS: { id: SimRuleMode; label: string }[] = [
  { id: '混合', label: '東風＋東南' },
  { id: '東南', label: '東南' },
  { id: '東風', label: '東風' },
];

const RANK_LABELS = ['1位', '2位', '3位', '4位'] as const;
const RANK_TEXT_CLASS = [
  'text-emerald-600 dark:text-emerald-400',
  'text-amber-600 dark:text-amber-400',
  'text-purple-600 dark:text-purple-400',
  'text-rose-600 dark:text-rose-400',
] as const;

function formatSigned(val: number, decimals = 0, unit = ''): string {
  const fixed = decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
  const num = Number(fixed);
  const sign = num > 0 ? '+' : '';
  return `${sign}${fixed}${unit}`;
}

function formatPct(rate: number | null, decimals = 1): string {
  if (rate === null || !Number.isFinite(rate)) return '-';
  return `${(rate * 100).toFixed(decimals)}%`;
}

function ratesToRoundedPct(rates: RankRates): [number, number, number, number] {
  const norm = normalizeRates(rates);
  const rounded = norm.map((v) => Math.round(v * 1000) / 10) as [number, number, number, number];
  const diff = Math.round((100 - (rounded[0] + rounded[1] + rounded[2] + rounded[3])) * 10) / 10;
  rounded[0] = Math.round((rounded[0] + diff) * 10) / 10;
  return rounded;
}

function getCurrentMonthPrefix(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function calcDaysUntil(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

interface TooltipPayloadItem {
  name?: string;
  value?: number;
  dataKey?: string;
  color?: string;
}

function ProbTooltip({
  active,
  payload,
  label,
  isMaxDan,
  isMinDan,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: number;
  isMaxDan: boolean;
  isMinDan: boolean;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const promo = payload.find((p) => p.dataKey === 'promoteProb')?.value ?? 0;
  const demo = payload.find((p) => p.dataKey === 'demoteProb')?.value ?? 0;
  const stay = Math.max(0, Math.round((100 - promo - demo) * 10) / 10);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-lg px-3 py-2 text-xs tabular-nums space-y-1">
      <div className="font-extrabold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800 pb-1">
        {label}戦後
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
          {isMaxDan ? '天鳳位到達' : '昇段済'}
        </span>
        <span className="font-extrabold text-slate-800 dark:text-slate-100">{promo.toFixed(1)}%</span>
      </div>
      {!isMinDan && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-rose-600 dark:text-rose-400 font-bold">降段済</span>
          <span className="font-extrabold text-slate-800 dark:text-slate-100">{demo.toFixed(1)}%</span>
        </div>
      )}
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-500 dark:text-slate-400 font-semibold">同段継続</span>
        <span className="font-bold text-slate-600 dark:text-slate-300">{stay.toFixed(1)}%</span>
      </div>
    </div>
  );
}

const DanSimulator = React.memo(function DanSimulator({ records, settings }: Props) {
  const lastRecord = records.length > 0 ? records[records.length - 1] : null;
  const currentDan: Dan = lastRecord?.danAfter ?? settings.currentDan;
  const currentPoint: number = lastRecord?.pointAfter ?? settings.currentPoint;
  const currentRating: number = Math.round(
    lastRecord ? (lastRecord.ratingAfter ?? lastRecord.rating) : settings.currentRating
  );

  const defaultRR = useMemo(
    () => getDefaultRoomAndRule(records, currentDan),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentDan, records.length]
  );

  const [selectedRoom, setSelectedRoom] = useState<Room>(defaultRR.room);
  const [selectedRuleMode, setSelectedRuleMode] = useState<SimRuleMode>(() =>
    getDefaultSimRuleMode(records, defaultRR.room)
  );
  const [basis, setBasis] = useState<SimBasis>(records.length > 0 ? 'all' : 'custom');
  const [scope, setScope] = useState<SimScope>('matched');

  // カスタム着順分布（東風・東南それぞれ個別に調整可能）
  const [customEastPct, setCustomEastPct] = useState<[number, number, number, number]>([25, 25, 25, 25]);
  const [customSouthPct, setCustomSouthPct] = useState<[number, number, number, number]>([25, 25, 25, 25]);
  const [customEastRatioPct, setCustomEastRatioPct] = useState<number>(50);
  const [customEditTarget, setCustomEditTarget] = useState<Rule>('東南');

  // 着順シナリオ電卓（混合モード時は東南/東風を選択可能）
  const [scenarioRuleInMixed, setScenarioRuleInMixed] = useState<Rule>('東南');
  const [scenarioCounts, setScenarioCounts] = useState<RankCounts>([0, 0, 0, 0]);
  const [showGoalEditor, setShowGoalEditor] = useState(false);

  const [goals, setGoals] = useState<GoalSettings>(() =>
    loadGoalSettings(currentDan, currentRating)
  );

  const canPhoenix = isValidRoomForDan('鳳凰卓', currentDan);
  const effectiveRoom: Room = selectedRoom === '鳳凰卓' && !canPhoenix ? '特上卓' : selectedRoom;
  const isMixed = selectedRuleMode === '混合';

  useEffect(() => {
    saveGoalSettings(goals);
  }, [goals]);

  const recordStats = useMemo(() => {
    const b = basis === 'custom' ? 'all' : basis;
    return summarizeRecordsForSim(records, effectiveRoom, selectedRuleMode, b, scope);
  }, [records, effectiveRoom, selectedRuleMode, basis, scope]);

  const allScopeCount = useMemo(
    () =>
      selectedRuleMode === '混合'
        ? records.filter((r) => r.room === effectiveRoom).length
        : records.filter((r) => r.room === effectiveRoom && r.rule === selectedRuleMode).length,
    [records, effectiveRoom, selectedRuleMode]
  );

  const activeCustomTarget: Rule = isMixed ? customEditTarget : selectedRuleMode;
  const activeCustomPct = activeCustomTarget === '東風' ? customEastPct : customSouthPct;
  const activeCustomSum = useMemo(
    () => Math.round((activeCustomPct[0] + activeCustomPct[1] + activeCustomPct[2] + activeCustomPct[3]) * 10) / 10,
    [activeCustomPct]
  );

  const activeProfile: MixedRateProfile = useMemo(() => {
    if (basis === 'custom') {
      const eRates = normalizeRates([
        customEastPct[0] / 100,
        customEastPct[1] / 100,
        customEastPct[2] / 100,
        customEastPct[3] / 100,
      ]);
      const sRates = normalizeRates([
        customSouthPct[0] / 100,
        customSouthPct[1] / 100,
        customSouthPct[2] / 100,
        customSouthPct[3] / 100,
      ]);
      return {
        mode: selectedRuleMode,
        eastRatio:
          selectedRuleMode === '東風'
            ? 1
            : selectedRuleMode === '東南'
            ? 0
            : Math.max(0, Math.min(1, customEastRatioPct / 100)),
        eastRates: eRates,
        southRates: sRates,
      };
    }

    if (!recordStats.hasRecords) {
      return {
        mode: selectedRuleMode,
        eastRatio: selectedRuleMode === '東風' ? 1 : selectedRuleMode === '東南' ? 0 : 0.5,
        eastRates: [0.25, 0.25, 0.25, 0.25],
        southRates: [0.25, 0.25, 0.25, 0.25],
      };
    }

    return {
      mode: selectedRuleMode,
      eastRatio:
        selectedRuleMode === '東風'
          ? 1
          : selectedRuleMode === '東南'
          ? 0
          : recordStats.eastRatio,
      eastRates: recordStats.eastCount > 0 ? recordStats.eastRates : recordStats.rates,
      southRates: recordStats.southCount > 0 ? recordStats.southRates : recordStats.rates,
    };
  }, [basis, selectedRuleMode, customEastPct, customSouthPct, customEastRatioPct, recordStats]);

  // 1戦あたりの実効着順率（東風・東南混合時は比率加重平均）
  const activeRates: RankRates = useMemo(() => {
    if (activeProfile.mode === '東風') return normalizeRates(activeProfile.eastRates);
    if (activeProfile.mode === '東南') return normalizeRates(activeProfile.southRates);
    const pE = activeProfile.eastRatio;
    const pS = 1 - pE;
    const e = normalizeRates(activeProfile.eastRates);
    const s = normalizeRates(activeProfile.southRates);
    return normalizeRates([
      pE * e[0] + pS * s[0],
      pE * e[1] + pS * s[1],
      pE * e[2] + pS * s[2],
      pE * e[3] + pS * s[3],
    ]);
  }, [activeProfile]);

  const activeStableDan = useMemo(() => {
    if (basis === 'custom') {
      return calcStableDanFromProfile(effectiveRoom, activeProfile);
    }
    return recordStats.stableDanNum;
  }, [basis, effectiveRoom, activeProfile, recordStats.stableDanNum]);

  const eastStableDanSub = useMemo(() => {
    if (basis === 'custom') {
      const e = normalizeRates(activeProfile.eastRates);
      return calcStableDanByRoom([e[0] * 1000, e[1] * 1000, e[2] * 1000, e[3] * 1000], effectiveRoom);
    }
    return recordStats.eastStableDanNum;
  }, [basis, activeProfile.eastRates, effectiveRoom, recordStats.eastStableDanNum]);

  const southStableDanSub = useMemo(() => {
    if (basis === 'custom') {
      const s = normalizeRates(activeProfile.southRates);
      return calcStableDanByRoom([s[0] * 1000, s[1] * 1000, s[2] * 1000, s[3] * 1000], effectiveRoom);
    }
    return recordStats.southStableDanNum;
  }, [basis, activeProfile.southRates, effectiveRoom, recordStats.southStableDanNum]);

  const activeAvgRank = useMemo(() => {
    if (basis === 'custom') {
      return (
        activeRates[0] * 1 +
        activeRates[1] * 2 +
        activeRates[2] * 3 +
        activeRates[3] * 4
      );
    }
    return recordStats.avgRank;
  }, [basis, activeRates, recordStats.avgRank]);

  // ゲージ・境界計算（混合時は東南・東風両方の境界を算出し、主表示は割合が多い方）
  const primarySingleRule: Rule = isMixed
    ? activeProfile.eastRatio > 0.5
      ? '東風'
      : '東南'
    : selectedRuleMode;
  const boundary = useMemo(
    () => calcBoundaryInfo(currentDan, currentPoint, effectiveRoom, primarySingleRule),
    [currentDan, currentPoint, effectiveRoom, primarySingleRule]
  );
  const boundaryEast = useMemo(
    () => calcBoundaryInfo(currentDan, currentPoint, effectiveRoom, '東風'),
    [currentDan, currentPoint, effectiveRoom]
  );
  const boundarySouth = useMemo(
    () => calcBoundaryInfo(currentDan, currentPoint, effectiveRoom, '東南'),
    [currentDan, currentPoint, effectiveRoom]
  );

  const breakeven = useMemo(
    () => calcMixedBreakeven(effectiveRoom, currentDan, activeProfile),
    [effectiveRoom, currentDan, activeProfile]
  );

  const dpResult = useMemo(
    () =>
      runDanDpSimulation({
        dan: currentDan,
        point: currentPoint,
        room: effectiveRoom,
        rule: primarySingleRule,
        rates: activeRates,
        mixedProfile: activeProfile,
        maxGames: 1500,
        chartMaxGames: 500,
      }),
    [currentDan, currentPoint, effectiveRoom, primarySingleRule, activeRates, activeProfile]
  );

  const roadmap = useMemo(
    () =>
      buildRoadmap({
        currentDan,
        currentPoint,
        targetDan: goals.targetDan,
        room: effectiveRoom,
        rule: primarySingleRule,
        rates: activeRates,
        mixedProfile: activeProfile,
      }),
    [currentDan, currentPoint, goals.targetDan, effectiveRoom, primarySingleRule, activeRates, activeProfile]
  );

  const effectiveScenarioRule: Rule = isMixed ? scenarioRuleInMixed : selectedRuleMode;
  const scenarioBoundary = effectiveScenarioRule === '東風' ? boundaryEast : boundarySouth;
  const scenarioResult = useMemo(
    () =>
      simulateScenario({
        dan: currentDan,
        point: currentPoint,
        room: effectiveRoom,
        rule: effectiveScenarioRule,
        counts: scenarioCounts,
      }),
    [currentDan, currentPoint, effectiveRoom, effectiveScenarioRule, scenarioCounts]
  );

  const { thisMonthGames, maxRatingEver } = useMemo(() => {
    const prefix = getCurrentMonthPrefix();
    let monthCount = 0;
    let maxR = currentRating;
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      if (r.date.startsWith(prefix)) monthCount += 1;
      const rv = Math.round(r.ratingAfter ?? r.rating);
      if (rv > maxR) maxR = rv;
    }
    return { thisMonthGames: monthCount, maxRatingEver: maxR };
  }, [records, currentRating]);

  const currentIdx = danOrder.indexOf(currentDan);
  const targetDanIdx = danOrder.indexOf(goals.targetDan);
  const remainingGoalPt = useMemo(() => {
    if (targetDanIdx <= currentIdx) return 0;
    let sum = Math.max(0, danConfig[currentDan].promotion - currentPoint);
    for (let i = currentIdx + 1; i < targetDanIdx; i++) {
      const cfg = danConfig[danOrder[i]];
      sum += cfg.promotion - cfg.initial;
    }
    return sum;
  }, [currentIdx, targetDanIdx, currentDan, currentPoint]);

  const ratingDiffToGoal = goals.targetRating - currentRating;
  const ratingGoalBase = useMemo(() => {
    if (ratingDiffToGoal <= 0) return Math.max(0, goals.targetRating - 200);
    return Math.max(0, Math.min(currentRating - 50, goals.targetRating - 200));
  }, [currentRating, goals.targetRating, ratingDiffToGoal]);
  const ratingProgressPct = useMemo(() => {
    if (ratingDiffToGoal <= 0) return 100;
    const span = goals.targetRating - ratingGoalBase;
    if (span <= 0) return 0;
    return Math.max(0, Math.min(100, ((currentRating - ratingGoalBase) / span) * 100));
  }, [currentRating, goals.targetRating, ratingGoalBase, ratingDiffToGoal]);

  const estimatedGamesToTargetR = useMemo(() => {
    if (ratingDiffToGoal <= 0 || basis === 'custom') return null;
    if (recordStats.avgRDelta === null || recordStats.avgRDelta <= 0.01) return null;
    return Math.ceil(ratingDiffToGoal / recordStats.avgRDelta);
  }, [ratingDiffToGoal, basis, recordStats.avgRDelta]);

  const daysUntilGoal = goals.targetDate ? calcDaysUntil(goals.targetDate) : null;
  const dailyPaceForTargetDan =
    daysUntilGoal !== null && daysUntilGoal > 0 && roadmap.totalEstimatedGamesToTarget !== null
      ? Math.ceil(roadmap.totalEstimatedGamesToTarget / daysUntilGoal)
      : null;

  const monthlyGoalPct =
    goals.monthlyGameGoal > 0
      ? Math.min(100, (thisMonthGames / goals.monthlyGameGoal) * 100)
      : 0;

  const updateCustomPct = (idx: number, raw: number) => {
    const val = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw * 10) / 10)) : 0;
    const setter = activeCustomTarget === '東風' ? setCustomEastPct : setCustomSouthPct;
    setter((prev) => {
      const next: [number, number, number, number] = [...prev];
      next[idx] = val;
      return next;
    });
  };

  const handleNormalizeCustom = () => {
    const setter = activeCustomTarget === '東風' ? setCustomEastPct : setCustomSouthPct;
    setter(
      ratesToRoundedPct([
        activeCustomPct[0] / 100,
        activeCustomPct[1] / 100,
        activeCustomPct[2] / 100,
        activeCustomPct[3] / 100,
      ])
    );
  };

  const handleLoadActualToCustom = () => {
    const src = summarizeRecordsForSim(records, effectiveRoom, selectedRuleMode, 'all', scope);
    if (!src.hasRecords) return;
    if (isMixed) {
      setCustomEastRatioPct(Math.round(src.eastRatio * 100));
      if (src.eastCount > 0) setCustomEastPct(ratesToRoundedPct(src.eastRates));
      if (src.southCount > 0) setCustomSouthPct(ratesToRoundedPct(src.southRates));
    } else if (selectedRuleMode === '東風') {
      setCustomEastPct(ratesToRoundedPct(src.rates));
    } else {
      setCustomSouthPct(ratesToRoundedPct(src.rates));
    }
  };

  const adjustScenario = (idx: number, diff: number) => {
    setScenarioCounts((prev) => {
      const next: RankCounts = [...prev];
      next[idx] = Math.max(0, Math.min(99, next[idx] + diff));
      return next;
    });
  };

  const handleResetGoals = () => {
    clearGoalSettings();
    setGoals(getDefaultGoalSettings(currentDan, currentRating));
  };

  const promoTargetLabel = boundary.isMaxDan ? '天鳳位' : boundary.nextDan ?? '昇段';
  const topPreviewPct =
    boundary.previewTopPt !== null
      ? Math.max(0, Math.min(100, (boundary.previewTopPt / boundary.promotionPt) * 100))
      : null;
  const lastPreviewPct =
    boundary.previewLastPt !== null
      ? Math.max(0, Math.min(100, (boundary.previewLastPt / boundary.promotionPt) * 100))
      : null;
  const initialMarkerPct = Math.max(0, Math.min(100, (boundary.initialPt / boundary.promotionPt) * 100));

  const statusChips: { label: string; className: string }[] = [];
  if (isMixed) {
    if (boundaryEast.isPromoteNextTop || boundarySouth.isPromoteNextTop) {
      const detail =
        boundaryEast.isPromoteNextTop && boundarySouth.isPromoteNextTop
          ? '次トップで昇段リーチ'
          : '東南なら次トップで昇段リーチ';
      statusChips.push({
        label: boundary.isMaxDan ? '次トップ圏内で天鳳位' : detail,
        className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      });
    }
    if (boundaryEast.isDemoteNextLast || boundarySouth.isDemoteNextLast) {
      const detail =
        boundaryEast.isDemoteNextLast && boundarySouth.isDemoteNextLast
          ? '次ラスで降段警戒'
          : '東南は次ラスで降段警戒';
      statusChips.push({
        label: detail,
        className: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      });
    }
  } else {
    if (boundary.isPromoteNextSecond) {
      statusChips.push({
        label: boundary.isMaxDan ? '次2着以上で天鳳位' : '次2着以上で昇段リーチ',
        className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      });
    } else if (boundary.isPromoteNextTop) {
      statusChips.push({
        label: boundary.isMaxDan ? '次トップで天鳳位' : '次トップで昇段リーチ',
        className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      });
    }
    if (boundary.isDemoteNextLast) {
      statusChips.push({
        label: '次ラスで降段警戒',
        className: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      });
    }
  }
  if (statusChips.length === 0) {
    statusChips.push({
      label: boundary.isMinDan ? '降段なし（4段）' : '安定圏',
      className: 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300/60 dark:border-slate-700',
    });
  }

  const eastPctLabel = Math.round(activeProfile.eastRatio * 100);
  const southPctLabel = 100 - eastPctLabel;
  const activeModeLabel =
    selectedRuleMode === '混合' ? `東風${eastPctLabel}%＋東南${southPctLabel}%` : selectedRuleMode;

  return (
    <div className="space-y-6">
      {/* ===== コントロールバー ===== */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            {(['鳳凰卓', '特上卓'] as Room[]).map((rm) => {
              const disabled = rm === '鳳凰卓' && !canPhoenix;
              return (
                <button
                  key={rm}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    if (!disabled) setSelectedRoom(rm);
                  }}
                  title={disabled ? '鳳凰卓は7段以上から選択できます（6段以下は参加できません）' : undefined}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1 ${
                    effectiveRoom === rm
                      ? rm === '鳳凰卓'
                        ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-purple-300 shadow-sm'
                        : 'bg-white dark:bg-slate-700 text-teal-600 dark:text-teal-300 shadow-sm'
                      : disabled
                      ? 'text-slate-400/70 dark:text-slate-600 cursor-not-allowed'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {disabled && <Lock size={11} className="shrink-0 opacity-80" />}
                  <span>{rm}</span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            {RULE_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedRuleMode(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  selectedRuleMode === opt.id
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            {BASIS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBasis(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  basis === opt.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {basis !== 'custom' && records.length > 0 && (
            <button
              type="button"
              onClick={() => setScope((s) => (s === 'matched' ? 'allTables' : 'matched'))}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all whitespace-nowrap ${
                scope === 'matched'
                  ? 'border-indigo-300 dark:border-indigo-500/40 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
              title="基準とする着順分布の集計対象を切替"
            >
              {scope === 'matched' ? `同卓のみ(${allScopeCount}戦)` : `全卓合算(${records.length}戦)`}
            </button>
          )}
        </div>
      </div>

      {basis !== 'custom' && !recordStats.hasRecords && (
        <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={14} className="shrink-0" />
            {effectiveRoom}・{selectedRuleMode === '混合' ? '東風/東南' : selectedRuleMode} の対局履歴がありません（仮で均等25%として試算中）。
          </span>
          <div className="flex items-center gap-2">
            {records.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setScope('allTables');
                  if (selectedRuleMode !== '混合') setSelectedRuleMode('混合');
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px]"
              >
                全卓・全ルールを使う
              </button>
            )}
            <button
              type="button"
              onClick={() => setBasis('custom')}
              className="px-2.5 py-1 rounded-lg border border-amber-400/70 bg-white/80 dark:bg-slate-800 text-amber-700 dark:text-amber-300 font-bold text-[11px]"
            >
              カスタム入力へ
            </button>
          </div>
        </div>
      )}

      {basis !== 'custom' && recordStats.hasRecords && recordStats.count < 30 && (
        <div className="p-2.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <Info size={13} className="text-indigo-500 dark:text-indigo-400 shrink-0" />
          <span>
            現在のサンプル数は <strong>{recordStats.count}戦</strong> と少なめです。偏りが大きく出るため、全卓合算やカスタム分布での確認もおすすめです。
          </span>
        </div>
      )}

      {/* ===== ① 現在地 & 昇段・降段ゲージ ===== */}
      <div className="rounded-2xl p-4 md:p-5 bg-gradient-to-br from-indigo-500/10 via-white/95 to-white dark:from-indigo-500/15 dark:via-slate-900/70 dark:to-slate-900/50 border border-indigo-200/80 dark:border-indigo-500/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="text-xl md:text-2xl font-black text-slate-800 dark:text-slate-100">
              {currentDan}
            </span>
            <span className="text-xl md:text-2xl font-black text-indigo-600 dark:text-indigo-300 tabular-nums">
              {currentPoint}
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-0.5">
                / {boundary.promotionPt}pt
              </span>
            </span>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
              ({boundary.progressPct.toFixed(1)}%)
            </span>
            <span className="text-xs font-semibold text-purple-600 dark:text-purple-400 tabular-nums">
              現在 R{currentRating}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {statusChips.map((chip) => (
              <span
                key={chip.label}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${chip.className}`}
              >
                {chip.label}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="relative h-5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-visible border border-slate-300/60 dark:border-slate-700/60">
            {lastPreviewPct !== null && (
              <div
                className="absolute top-0 bottom-0 rounded-l-full bg-rose-500/20"
                style={{ left: `${lastPreviewPct}%`, width: `${Math.max(0, boundary.progressPct - lastPreviewPct)}%` }}
              />
            )}
            <div
              className="absolute top-0 bottom-0 left-0 rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500 transition-all duration-300"
              style={{ width: `${boundary.progressPct}%` }}
            />
            {topPreviewPct !== null && topPreviewPct > boundary.progressPct && (
              <div
                className="absolute top-0 bottom-0 bg-emerald-500/35 border-r-2 border-emerald-600 dark:border-emerald-400 transition-all"
                style={{ left: `${boundary.progressPct}%`, width: `${Math.max(0, topPreviewPct - boundary.progressPct)}%` }}
              />
            )}
            <div
              className="absolute -top-1 -bottom-1 w-0.5 bg-slate-500/80 dark:bg-slate-300/80"
              style={{ left: `${initialMarkerPct}%` }}
              title={`初期配分 ${boundary.initialPt}pt`}
            />
            {lastPreviewPct !== null && (
              <div
                className="absolute -top-1 -bottom-1 w-0.5 bg-rose-600 dark:bg-rose-400"
                style={{ left: `${lastPreviewPct}%` }}
                title={`${primarySingleRule}次1戦ラス: ${boundary.isDemoteNextLast ? '降段' : `${boundary.previewLastPt}pt`}`}
              />
            )}
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white dark:bg-slate-900 border-2 border-indigo-600 dark:border-indigo-400 shadow"
              style={{ left: `${boundary.progressPct}%` }}
              title={`現在 ${currentPoint}pt`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{boundary.isMinDan ? '0pt（下限ストップ）' : '0pt（-1ptで降段）'}</span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-slate-500/80" />
                初期 {boundary.initialPt}pt
              </span>
              {boundary.rankDeltas && (
                <>
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    {isMixed ? `${primarySingleRule}` : ''}次1位 {formatSigned(boundary.rankDeltas[0], 0, 'pt')} →{' '}
                    {boundary.isPromoteNextTop ? promoTargetLabel : `${boundary.previewTopPt}pt`}
                  </span>
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                    {isMixed ? `${primarySingleRule}` : ''}次4位 {formatSigned(boundary.rankDeltas[3], 0, 'pt')} →{' '}
                    {boundary.isDemoteNextLast ? '降段' : `${boundary.previewLastPt}pt`}
                  </span>
                </>
              )}
            </div>
            <span>
              {boundary.promotionPt}pt（{promoTargetLabel}）
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-xl p-3.5 bg-white/90 dark:bg-slate-900/70 border border-emerald-200/80 dark:border-emerald-500/25 space-y-1 tabular-nums">
            <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
              <TrendingUp size={13} /> {promoTargetLabel}まで残り
            </div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 leading-none">
              {boundary.pointsToPromote}
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-1">pt</span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isMixed ? (
                <>
                  東南1位 <strong className="text-slate-700 dark:text-slate-200">{boundarySouth.topToPromote}回</strong>
                  {' / '}東風1位 <strong className="text-slate-700 dark:text-slate-200">{boundaryEast.topToPromote}回</strong>
                </>
              ) : boundary.topToPromote !== null ? (
                <>
                  連続1位 <strong className="text-slate-700 dark:text-slate-200">{boundary.topToPromote}回</strong>
                  {boundary.secondToPromote !== null && (
                    <> / 2位 <strong className="text-slate-700 dark:text-slate-200">{boundary.secondToPromote}回</strong></>
                  )}
                </>
              ) : (
                '-'
              )}
            </div>
          </div>

          <div className="rounded-xl p-3.5 bg-white/90 dark:bg-slate-900/70 border border-rose-200/80 dark:border-rose-500/25 space-y-1 tabular-nums">
            <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1">
              <ShieldAlert size={13} /> 降段まで（-1pt以下）
            </div>
            {boundary.isMinDan ? (
              <>
                <div className="text-2xl font-black text-slate-600 dark:text-slate-300 leading-none">降段なし</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">4段は0ptでストップ</div>
              </>
            ) : (
              <>
                <div className="text-2xl font-black text-rose-600 dark:text-rose-400 leading-none">
                  {boundary.pointsToDemote}
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-1">pt</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isMixed ? (
                    <>
                      東南 <strong className="text-slate-700 dark:text-slate-200">{boundarySouth.survivableLasts}ラス</strong>耐え
                      {' / '}東風 <strong className="text-slate-700 dark:text-slate-200">{boundaryEast.survivableLasts}ラス</strong>耐え
                    </>
                  ) : (
                    <>
                      連続ラス <strong className="text-slate-700 dark:text-slate-200">{boundary.lastToDemote}回</strong>で降段
                      （<strong className="text-slate-700 dark:text-slate-200">{boundary.survivableLasts}ラス</strong>耐え）
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="rounded-xl p-3.5 bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/70 space-y-1 tabular-nums">
            <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
              <Sparkles size={13} /> 期待Pt・安定段位（{currentDan}）
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div
                className={`text-2xl font-black leading-none ${
                  breakeven && breakeven.evPt > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : breakeven && breakeven.evPt < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {breakeven ? formatSigned(breakeven.evPt, 1) : '-'}
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 ml-0.5">pt/戦</span>
              </div>
              <span className="text-sm font-black text-indigo-600 dark:text-indigo-400">
                {activeStableDan !== null ? `安定 ${activeStableDan.toFixed(2)}段` : '安定 -'}
              </span>
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
              {isMixed ? (
                <>
                  <span>
                    東風{basis === 'custom' ? `${eastPctLabel}%` : `${recordStats.eastCount}戦`}:{' '}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {eastStableDanSub !== null ? `${eastStableDanSub.toFixed(2)}段` : '-'}
                    </strong>
                  </span>
                  {' / '}
                  <span>
                    東南{basis === 'custom' ? `${southPctLabel}%` : `${recordStats.southCount}戦`}:{' '}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {southStableDanSub !== null ? `${southStableDanSub.toFixed(2)}段` : '-'}
                    </strong>
                  </span>
                </>
              ) : (
                <>
                  100戦換算{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {breakeven ? formatSigned(breakeven.evPer100, 0, 'pt') : '-'}
                  </strong>
                </>
              )}
            </div>
          </div>

          <div className="rounded-xl p-3.5 bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/70 space-y-1 tabular-nums">
            <div className="text-[11px] font-bold text-cyan-700 dark:text-cyan-300 flex items-center gap-1">
              <Award size={13} /> EV=0 の均衡ライン
            </div>
            <div className="text-xs space-y-1 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">許容ラス率</span>
                <span className="font-extrabold text-slate-800 dark:text-slate-100">
                  {breakeven ? formatPct(breakeven.maxLastRate) : '-'}
                  {breakeven?.maxLastRate !== null && breakeven?.maxLastRate !== undefined && (
                    <span
                      className={`ml-1 text-[10px] font-bold ${
                        activeRates[3] <= breakeven.maxLastRate
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      ({formatSigned((activeRates[3] - breakeven.maxLastRate) * 100, 1)}%)
                    </span>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">必要トップ率</span>
                <span className="font-extrabold text-slate-800 dark:text-slate-100">
                  {breakeven ? formatPct(breakeven.minTopRate) : '-'}
                  {breakeven?.minTopRate !== null && breakeven?.minTopRate !== undefined && (
                    <span
                      className={`ml-1 text-[10px] font-bold ${
                        activeRates[0] >= breakeven.minTopRate
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      ({formatSigned((activeRates[0] - breakeven.minTopRate) * 100, 1)}%)
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {isMixed && (
          <div className="flex items-center gap-1.5 text-[10.5px] text-indigo-700/90 dark:text-indigo-300/90 pt-0.5">
            <Info size={12} className="shrink-0" />
            <span>
              東風（1.0倍）と東南（1.5倍）の配点重みおよび各ルールの着順分布・打数比率（{activeModeLabel}）をそれぞれ考慮して安定段位・期待Pt・確率を算出しています。
            </span>
          </div>
        )}
      </div>

      {/* カスタム着順分布パネル（混合時は東風/東南それぞれの比率＆着順を設定可能） */}
      {basis === 'custom' && (
        <div className="rounded-2xl p-4 bg-slate-50/90 dark:bg-slate-800/50 border border-indigo-200/80 dark:border-indigo-500/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
              <SlidersHorizontal size={14} />
              カスタム着順分布（{isMixed ? `${activeCustomTarget}用を編集中` : `${selectedRuleMode}用`}）
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                  Math.abs(activeCustomSum - 100) < 0.05
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                合計 {activeCustomSum.toFixed(1)}%
                {Math.abs(activeCustomSum - 100) >= 0.05 && '（正規化して計算中）'}
              </span>
              {Math.abs(activeCustomSum - 100) >= 0.05 && (
                <button
                  type="button"
                  onClick={handleNormalizeCustom}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white"
                >
                  100%に調整
                </button>
              )}
              {records.length > 0 && (
                <button
                  type="button"
                  onClick={handleLoadActualToCustom}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  実績を反映
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (activeCustomTarget === '東風') setCustomEastPct([25, 25, 25, 25]);
                  else setCustomSouthPct([25, 25, 25, 25]);
                }}
                className="px-2 py-1 rounded-lg text-[11px] font-bold border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                均等25%
              </button>
            </div>
          </div>

          {isMixed && (
            <div className="rounded-xl p-3 bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">打数比率</span>
                  <span className="text-indigo-600 dark:text-indigo-300">
                    東風 {customEastRatioPct}% / 東南 {100 - customEastRatioPct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={customEastRatioPct}
                  onChange={(e) => setCustomEastRatioPct(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                  aria-label="東風比率"
                />
              </div>

              <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60 shrink-0">
                {(['東南', '東風'] as Rule[]).map((rl) => (
                  <button
                    key={rl}
                    type="button"
                    onClick={() => setCustomEditTarget(rl)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      customEditTarget === rl
                        ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {rl}の着順を編集
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {RANK_LABELS.map((label, i) => {
              const targetNorm =
                activeCustomTarget === '東風'
                  ? normalizeRates(activeProfile.eastRates)
                  : normalizeRates(activeProfile.southRates);
              return (
                <div
                  key={label}
                  className="rounded-xl p-3 bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/70 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-extrabold ${RANK_TEXT_CLASS[i]}`}>{label}率</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={activeCustomPct[i]}
                        onChange={(e) => updateCustomPct(i, Number(e.target.value))}
                        className="w-16 px-2 py-1 text-right rounded-lg text-xs font-extrabold tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100"
                      />
                      <span className="text-[11px] text-slate-500">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    step={0.5}
                    value={Math.min(60, activeCustomPct[i])}
                    onChange={(e) => updateCustomPct(i, Number(e.target.value))}
                    className="w-full accent-indigo-600 cursor-pointer"
                  />
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums text-right">
                    実効値 {(targetNorm[i] * 100).toFixed(1)}%
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {/* ===== ② 目標トラッカー ===== */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
            <Flag size={14} className="text-indigo-500 dark:text-indigo-400" />
            目標トラッカー（自動保存）
          </h3>
          <button
            type="button"
            onClick={() => setShowGoalEditor((v) => !v)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            {showGoalEditor ? '設定を閉じる' : '目標を編集'}
          </button>
        </div>

        {showGoalEditor && (
          <div className="rounded-2xl p-4 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  目標段位
                </label>
                <select
                  value={goals.targetDan}
                  onChange={(e) => setGoals((g) => ({ ...g, targetDan: e.target.value as Dan }))}
                  className="glass-input w-full py-1.5 px-3 text-xs font-bold"
                >
                  {danOrder.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  目標レーティング (R)
                </label>
                <input
                  type="number"
                  min={0}
                  max={3000}
                  step={10}
                  value={goals.targetRating}
                  onChange={(e) =>
                    setGoals((g) => ({
                      ...g,
                      targetRating: Math.max(0, Math.min(3000, Math.round(Number(e.target.value) || 0))),
                    }))
                  }
                  className="glass-input w-full py-1.5 px-3 text-xs font-bold tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  達成希望日（任意）
                </label>
                <input
                  type="date"
                  value={goals.targetDate}
                  onChange={(e) => setGoals((g) => ({ ...g, targetDate: e.target.value }))}
                  className="glass-input w-full py-1.5 px-3 text-xs font-bold tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  月間対局数目標（0=未設定）
                </label>
                <input
                  type="number"
                  min={0}
                  max={9999}
                  step={10}
                  value={goals.monthlyGameGoal}
                  onChange={(e) =>
                    setGoals((g) => ({
                      ...g,
                      monthlyGameGoal: Math.max(0, Math.min(9999, Math.round(Number(e.target.value) || 0))),
                    }))
                  }
                  className="glass-input w-full py-1.5 px-3 text-xs font-bold tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleResetGoals}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-rose-500 dark:hover:text-rose-400"
              >
                <RotateCcw size={12} /> 目標を初期値に戻す
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="rounded-2xl p-4 bg-white/95 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/70 space-y-2.5 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Target size={14} className="text-indigo-500 dark:text-indigo-400" />
                目標段位: {goals.targetDan}
              </span>
              {roadmap.alreadyReachedTarget && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={11} /> 達成済
                </span>
              )}
            </div>

            {roadmap.alreadyReachedTarget ? (
              <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                現在の <strong>{currentDan}</strong> は目標の {goals.targetDan} に到達済みです。次の目標を設定できます。
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                    {currentDan}
                  </span>
                  <ArrowRight size={12} className="text-slate-400" />
                  {targetDanIdx - currentIdx > 1 && (
                    <>
                      <span className="text-slate-500 dark:text-slate-400">
                        あと{targetDanIdx - currentIdx}昇段
                      </span>
                      <ArrowRight size={12} className="text-slate-400" />
                    </>
                  )}
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    {goals.targetDan}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">単純残りPt目安</span>
                  <span className="text-lg font-black text-slate-800 dark:text-slate-100">
                    {remainingGoalPt}
                    <span className="text-[11px] font-semibold text-slate-500 ml-0.5">pt</span>
                  </span>
                </div>

                <div className="text-[11px] pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  {roadmap.totalEstimatedGamesToTarget !== null ? (
                    <span className="text-slate-600 dark:text-slate-300">
                      線形見込み:{' '}
                      <strong className="text-indigo-600 dark:text-indigo-300 text-sm">
                        約 {roadmap.totalEstimatedGamesToTarget.toLocaleString()} 戦
                      </strong>
                    </span>
                  ) : (
                    <span className="text-rose-600 dark:text-rose-400 font-semibold">
                      {roadmap.blockingDan} で期待Ptが0以下のため到達ペース未算出
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="rounded-2xl p-4 bg-white/95 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/70 space-y-2.5 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Sparkles size={14} className="text-purple-500 dark:text-purple-400" />
                目標R: R{goals.targetRating}
              </span>
              {ratingDiffToGoal <= 0 ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={11} /> 達成済
                </span>
              ) : (
                <span className="text-xs font-extrabold text-purple-600 dark:text-purple-400">
                  あと +{ratingDiffToGoal}R
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-purple-500 to-indigo-500 transition-all"
                  style={{ width: `${ratingProgressPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
                <span>現在 R{currentRating}</span>
                <span>自己最高 R{maxRatingEver}</span>
              </div>
            </div>

            <div className="text-[11px] pt-1 border-t border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              {ratingDiffToGoal <= 0 ? (
                '目標レーティングに到達しています。'
              ) : basis === 'custom' ? (
                '実績ペース（全戦 / 直近N戦）選択時に到達目安戦数を表示します。'
              ) : estimatedGamesToTargetR !== null ? (
                <>
                  平均 {formatSigned(recordStats.avgRDelta ?? 0, 2, 'R/戦')} なら{' '}
                  <strong className="text-purple-600 dark:text-purple-400">
                    約 {estimatedGamesToTargetR.toLocaleString()} 戦
                  </strong>
                </>
              ) : recordStats.avgRDelta !== null ? (
                <>平均R変動 {formatSigned(recordStats.avgRDelta, 2, 'R/戦')}（上昇ペース外）</>
              ) : (
                '対局データがありません。'
              )}
            </div>
          </div>

          <div className="rounded-2xl p-4 bg-white/95 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/70 space-y-2.5 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Calendar size={14} className="text-cyan-600 dark:text-cyan-400" />
                今月の打数・目標ペース
              </span>
              <span className="text-xs font-extrabold text-cyan-600 dark:text-cyan-400">
                今月 {thisMonthGames}戦
              </span>
            </div>

            {goals.monthlyGameGoal > 0 ? (
              <div className="space-y-1">
                <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      monthlyGoalPct >= 100 ? 'bg-emerald-500' : 'bg-cyan-500'
                    }`}
                    style={{ width: `${monthlyGoalPct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
                  <span>{monthlyGoalPct.toFixed(0)}% 達成</span>
                  <span>
                    目標 {goals.monthlyGameGoal}戦（残り {Math.max(0, goals.monthlyGameGoal - thisMonthGames)}戦）
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                「目標を編集」から月間対局数目標を設定できます。
              </div>
            )}

            <div className="text-[11px] pt-1 border-t border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              {goals.targetDate ? (
                daysUntilGoal !== null && daysUntilGoal > 0 ? (
                  dailyPaceForTargetDan !== null ? (
                    <>
                      期限まで残り <strong>{daysUntilGoal}日</strong>（目安{' '}
                      <strong className="text-cyan-600 dark:text-cyan-400">
                        約 {dailyPaceForTargetDan} 戦/日
                      </strong>
                      ）
                    </>
                  ) : (
                    <>期限まで残り <strong>{daysUntilGoal}日</strong></>
                  )
                ) : daysUntilGoal === 0 ? (
                  '本日が達成希望日です。'
                ) : (
                  <span className="text-amber-600 dark:text-amber-400">
                    達成希望日（{goals.targetDate}）を過ぎています。
                  </span>
                )
              ) : (
                '達成希望日を設定すると1日あたりの目安対局数を算出します。'
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ===== ③ 昇段・降段確率シミュレーション（厳密DP） ===== */}
      {dpResult && (
        <div className="rounded-2xl p-4 md:p-5 bg-white/95 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/70 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <TrendingUp size={16} className="text-emerald-500" />
                {currentDan} の昇段・降段確率シミュレーション
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                前提: {effectiveRoom}・{activeModeLabel} / 開始 {currentPoint}pt / 合成分布 [
                {activeRates.map((v) => `${(v * 100).toFixed(1)}%`).join(' - ')}]（平順{' '}
                {activeAvgRank !== null ? activeAvgRank.toFixed(2) : '-'}）
              </p>
            </div>
            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {dpResult.converged
                ? `最大${dpResult.maxSimulatedGames}戦で収束`
                : `${dpResult.maxSimulatedGames}戦時点（残留 ${(dpResult.stayProb * 100).toFixed(1)}%）`}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
            <div className="rounded-xl p-3 bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/25">
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                {boundary.isMaxDan ? '天鳳位到達確率' : '先に昇段する確率'}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                  {(dpResult.promoteProb * 100).toFixed(1)}%
                </span>
                {dpResult.expectedGamesIfPromote !== null && (
                  <span className="text-[11px] text-slate-600 dark:text-slate-300">
                    平均 {Math.round(dpResult.expectedGamesIfPromote)}戦
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl p-3 bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/25">
              <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                先に降段する確率
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-black text-rose-600 dark:text-rose-400">
                  {boundary.isMinDan ? '0.0%' : `${(dpResult.demoteProb * 100).toFixed(1)}%`}
                </span>
                {!boundary.isMinDan && dpResult.expectedGamesIfDemote !== null && (
                  <span className="text-[11px] text-slate-600 dark:text-slate-300">
                    平均 {Math.round(dpResult.expectedGamesIfDemote)}戦
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                昇降段どちらかに決着する平均戦数
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-800 dark:text-slate-100">
                  {dpResult.expectedGamesAny !== null
                    ? `${Math.round(dpResult.expectedGamesAny)}戦`
                    : '-'}
                </span>
                {dpResult.settledPromoteRatio !== null && !dpResult.converged && (
                  <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    決着内昇段 {(dpResult.settledPromoteRatio * 100).toFixed(1)}%
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 tabular-nums">
            {dpResult.checkpoints
              .filter((c) => [50, 100, 300, 500, 1000].includes(c.games))
              .slice(0, 6)
              .map((cp) => (
                <div
                  key={cp.games}
                  className="rounded-xl p-3 bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-slate-700 dark:text-slate-200">
                      {cp.games}戦後
                    </span>
                    <div className="flex items-center gap-2 text-[10.5px] font-bold">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        昇 {cp.promoteProb.toFixed(1)}%
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        続 {cp.stayProb.toFixed(1)}%
                      </span>
                      {!boundary.isMinDan && (
                        <span className="text-rose-600 dark:text-rose-400">
                          降 {cp.demoteProb.toFixed(1)}%
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800">
                    <div className="h-full bg-emerald-500" style={{ width: `${cp.promoteProb}%` }} />
                    <div className="h-full bg-slate-300 dark:bg-slate-600" style={{ width: `${cp.stayProb}%` }} />
                    <div className="h-full bg-rose-500" style={{ width: `${cp.demoteProb}%` }} />
                  </div>
                </div>
              ))}
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dpResult.series} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="promoGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="demoGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                <XAxis
                  dataKey="game"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(v) => `${v}戦`}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(v) => `${v}%`}
                />
                <ReferenceLine y={50} stroke="#64748b" strokeDasharray="4 4" strokeOpacity={0.5} />
                <Tooltip
                  content={
                    <ProbTooltip isMaxDan={boundary.isMaxDan} isMinDan={boundary.isMinDan} />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="promoteProb"
                  name={boundary.isMaxDan ? '天鳳位到達' : '昇段済'}
                  stroke="#10b981"
                  strokeWidth={2.2}
                  fill="url(#promoGrad)"
                  isAnimationActive={false}
                />
                {!boundary.isMinDan && (
                  <Area
                    type="monotone"
                    dataKey="demoteProb"
                    name="降段済"
                    stroke="#f43f5e"
                    strokeWidth={2.2}
                    fill="url(#demoGrad)"
                    isAnimationActive={false}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
            ※ 現在の着順分布{isMixed ? '（および東風・東南の打数比率）' : ''}が各局独立に続く仮定での厳密な状態遷移計算です。実際の成績は卓レベルや好不調の波によって変動します。
          </p>
        </div>
      )}
      {/* ===== ④ 昇段・降段確率の履歴推移 ===== */}
      <DanProbHistoryChart
        records={records}
        initialDan={settings.currentDan}
        initialPoint={settings.currentPoint}
        selectedRoom={effectiveRoom}
        canPhoenix={canPhoenix}
        ruleMode={selectedRuleMode}
        scope={scope}
        fixedProfile={activeProfile}
        fixedSampleCount={basis === 'custom' ? 0 : recordStats.count}
        isCustomBasis={basis === 'custom'}
      />
      {/* ===== ⑤ 着順シナリオ電卓 ===== */}
      {scenarioResult && scenarioBoundary.rankDeltas && (
        <div className="rounded-2xl p-4 md:p-5 bg-white/95 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/70 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <Calculator size={16} className="text-indigo-500 dark:text-indigo-400" />
                もしここからこう打ったら？（着順シナリオ電卓）
              </h3>
              {isMixed && (
                <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-300/60 dark:border-slate-700/60">
                  {(['東南', '東風'] as Rule[]).map((rl) => (
                    <button
                      key={rl}
                      type="button"
                      onClick={() => setScenarioRuleInMixed(rl)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-all ${
                        scenarioRuleInMixed === rl
                          ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {rl}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: '+1トップ', counts: [1, 0, 0, 0] as RankCounts },
                { label: '+1ラス', counts: [0, 0, 0, 1] as RankCounts },
                { label: '5戦(2-1-1-1)', counts: [2, 1, 1, 1] as RankCounts },
                { label: '10戦(3-3-2-2)', counts: [3, 3, 2, 2] as RankCounts },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setScenarioCounts(preset.counts)}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setScenarioCounts([0, 0, 0, 0])}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:text-rose-500 dark:hover:text-rose-400"
              >
                <RotateCcw size={12} /> リセット
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {RANK_LABELS.map((label, i) => (
              <div
                key={label}
                className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/70 space-y-2 tabular-nums"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-extrabold ${RANK_TEXT_CLASS[i]}`}>{label}</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatSigned(scenarioBoundary.rankDeltas![i], 0, 'pt')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => adjustScenario(i, -1)}
                    className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                    aria-label={`${label}を減らす`}
                  >
                    <Minus size={14} />
                  </button>
                  <span className="text-lg font-black text-slate-800 dark:text-slate-100">
                    {scenarioCounts[i]}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustScenario(i, 1)}
                    className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                    aria-label={`${label}を増やす`}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl p-3.5 bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-3 tabular-nums">
            <div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                合計（{effectiveScenarioRule} {scenarioResult.totalGames}戦・リセットなし換算）
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`text-xl font-black ${
                    scenarioResult.totalDelta > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : scenarioResult.totalDelta < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {formatSigned(scenarioResult.totalDelta, 0, 'pt')}
                </span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  （換算 {scenarioResult.rawFinalPt}pt）
                </span>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                最良順（1→4位で消化した場合）
              </div>
              <div className="mt-1 text-base font-black text-slate-800 dark:text-slate-100">
                {scenarioResult.bestOrder.dan} {scenarioResult.bestOrder.point}pt
              </div>
              {(scenarioResult.bestOrder.promotions > 0 || scenarioResult.bestOrder.demotions > 0) && (
                <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                  昇段 {scenarioResult.bestOrder.promotions}回 / 降段 {scenarioResult.bestOrder.demotions}回
                </div>
              )}
            </div>

            <div>
              <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                最悪順（4→1位で消化した場合）
              </div>
              <div className="mt-1 text-base font-black text-slate-800 dark:text-slate-100">
                {scenarioResult.worstOrder.dan} {scenarioResult.worstOrder.point}pt
              </div>
              {(scenarioResult.worstOrder.promotions > 0 || scenarioResult.worstOrder.demotions > 0) && (
                <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                  昇段 {scenarioResult.worstOrder.promotions}回 / 降段 {scenarioResult.worstOrder.demotions}回
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===== ⑥ 段位別ロードマップ ===== */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <Layers size={14} className="text-indigo-500 dark:text-indigo-400" />
          {effectiveRoom}・{activeModeLabel} 段位別ロードマップ（現在の分布を全段位に適用）
        </h3>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right whitespace-nowrap tabular-nums">
              <thead className="bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-3 py-2.5 text-left">段位</th>
                  <th className="px-3 py-2.5 text-center">配点 (1/2/3/4)</th>
                  <th className="px-3 py-2.5">初期/昇段</th>
                  <th className="px-3 py-2.5">期待Pt/戦</th>
                  <th className="px-3 py-2.5">許容ラス率</th>
                  <th className="px-3 py-2.5">必要トップ率</th>
                  <th className="px-3 py-2.5">通過目安</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                {roadmap.rows.map((row) => (
                  <tr
                    key={row.dan}
                    className={`transition-colors ${
                      row.isCurrent
                        ? 'bg-indigo-50/80 dark:bg-indigo-500/15 font-bold'
                        : row.isTarget
                        ? 'bg-emerald-50/60 dark:bg-emerald-500/10'
                        : row.isWithinGoal
                        ? 'bg-slate-50/60 dark:bg-slate-900/40'
                        : ''
                    }`}
                  >
                    <td className="px-3 py-2.5 text-left font-bold text-slate-800 dark:text-slate-100">
                      <span className="inline-flex items-center gap-1.5">
                        {row.dan}
                        {row.isCurrent && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9.5px]">
                            現在
                          </span>
                        )}
                        {row.isTarget && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9.5px]">
                            目標
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center text-slate-600 dark:text-slate-300">
                      {row.eastDeltas && row.southDeltas ? (
                        <div className="space-y-0.5 text-[10.5px] leading-tight">
                          <div>東: {row.eastDeltas.map((d) => (d > 0 ? `+${d}` : String(d))).join(' / ')}</div>
                          <div>南: {row.southDeltas.map((d) => (d > 0 ? `+${d}` : String(d))).join(' / ')}</div>
                        </div>
                      ) : (
                        row.rankDeltas.map((d) => (d > 0 ? `+${d}` : String(d))).join(' / ')
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                      {row.initialPt} / {row.promotionPt}
                    </td>
                    <td
                      className={`px-3 py-2.5 font-extrabold ${
                        row.evPt > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : row.evPt < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatSigned(row.evPt, 1)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">
                      {formatPct(row.maxLastRate)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">
                      {formatPct(row.minTopRate)}
                    </td>
                    <td className="px-3 py-2.5 font-bold text-slate-700 dark:text-slate-200">
                      {row.estimatedGames !== null
                        ? `約 ${Math.round(row.estimatedGames).toLocaleString()} 戦`
                        : (
                            <span className="text-rose-600 dark:text-rose-400 text-[11px] inline-flex items-center gap-0.5">
                              <TrendingDown size={12} /> 負期待
                            </span>
                          )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
});

export default DanSimulator;
