import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  TrendingUp,
  Activity,
  BarChart2,
  Award,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Info,
  ArrowUpDown,
  Layers,
  Minimize2,
  X,
} from 'lucide-react';
import { Dan, GameRecord, Room, Settings } from '../types';
import { danOrder } from '../utils/calculator';
import {
  buildCandlesticks,
  buildDanBackgroundBands,
  computePinchVisibleCount,
  CandlestickMetric,
  CandlestickTimeframe,
  RuleFilter,
  RoomFilter,
  CandleData,
} from '../utils/candlestick';

interface Props {
  records: GameRecord[];
  settings: Settings;
}

const UP_COLOR = '#10b981'; // emerald-500 (陽線)
const DOWN_COLOR = '#f43f5e'; // rose-500 (陰線)
const FLAT_COLOR = '#94a3b8'; // slate-400 (十字線)
const SMA_SHORT_COLOR = '#f59e0b'; // amber-500
const SMA_LONG_COLOR = '#6366f1'; // indigo-500

const GAMES_PER_CANDLE_OPTIONS = [5, 10, 20, 50, 100];
const DEFAULT_VISIBLE_CANDLES = 60;
const MIN_VISIBLE_CANDLES = 6;
const RIGHT_AXIS_WIDTH = 66;
const LEFT_PADDING = 12;
const TOP_PADDING = 18;
const DAN_HEADER_TOP = 6;
const DAN_HEADER_HEIGHT = 18;
const BOTTOM_AXIS_HEIGHT = 28;
const PANE_GAP = 14;
const PRICE_HEIGHT = 320;
const VOLUME_HEIGHT = 76;

const SMA_SHORT_PERIOD = 5;
const SMA_LONG_PERIOD = 20;

interface DanBgStyle {
  bandFillClass: string;
  headerFillClass: string;
  labelFillClass: string;
  accentHex: string;
  badgeClass: string;
}

// 特上卓: 寒色系（スレート・スカイ・ティール・ブルー・シアン）
// 鳳凰卓: 紫〜紅紫〜炎橙〜黄金のロイヤル・暖色系
const DAN_BG_THEME: Record<Room, Record<Dan, DanBgStyle>> = {
  特上卓: {
    '4段': {
      bandFillClass: 'fill-slate-400/12 dark:fill-slate-400/12',
      headerFillClass: 'fill-slate-400/20 dark:fill-slate-500/22',
      labelFillClass: 'fill-slate-600 dark:fill-slate-300',
      accentHex: '#64748b',
      badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/40',
    },
    '5段': {
      bandFillClass: 'fill-sky-500/10 dark:fill-sky-400/12',
      headerFillClass: 'fill-sky-500/18 dark:fill-sky-400/20',
      labelFillClass: 'fill-sky-700 dark:fill-sky-300',
      accentHex: '#0ea5e9',
      badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-400/40',
    },
    '6段': {
      bandFillClass: 'fill-teal-500/11 dark:fill-teal-400/13',
      headerFillClass: 'fill-teal-500/20 dark:fill-teal-400/22',
      labelFillClass: 'fill-teal-700 dark:fill-teal-300',
      accentHex: '#14b8a6',
      badgeClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-400/40',
    },
    '7段': {
      bandFillClass: 'fill-blue-500/11 dark:fill-blue-400/14',
      headerFillClass: 'fill-blue-500/20 dark:fill-blue-400/22',
      labelFillClass: 'fill-blue-700 dark:fill-blue-300',
      accentHex: '#2563eb',
      badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-400/40',
    },
    '8段': {
      bandFillClass: 'fill-cyan-600/12 dark:fill-cyan-400/15',
      headerFillClass: 'fill-cyan-600/22 dark:fill-cyan-400/24',
      labelFillClass: 'fill-cyan-800 dark:fill-cyan-300',
      accentHex: '#0891b2',
      badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-400/40',
    },
    '9段': {
      bandFillClass: 'fill-blue-600/14 dark:fill-blue-500/16',
      headerFillClass: 'fill-blue-600/24 dark:fill-blue-500/26',
      labelFillClass: 'fill-blue-800 dark:fill-blue-200',
      accentHex: '#1d4ed8',
      badgeClass: 'bg-blue-600/15 text-blue-800 dark:text-blue-200 border-blue-500/40',
    },
    '10段': {
      bandFillClass: 'fill-teal-600/14 dark:fill-teal-500/16',
      headerFillClass: 'fill-teal-600/24 dark:fill-teal-500/26',
      labelFillClass: 'fill-teal-800 dark:fill-teal-200',
      accentHex: '#0f766e',
      badgeClass: 'bg-teal-600/15 text-teal-800 dark:text-teal-200 border-teal-500/40',
    },
  },
  鳳凰卓: {
    '4段': {
      bandFillClass: 'fill-violet-500/10 dark:fill-violet-400/12',
      headerFillClass: 'fill-violet-500/18 dark:fill-violet-400/20',
      labelFillClass: 'fill-violet-700 dark:fill-violet-300',
      accentHex: '#7c3aed',
      badgeClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-400/40',
    },
    '5段': {
      bandFillClass: 'fill-violet-500/11 dark:fill-violet-400/13',
      headerFillClass: 'fill-violet-500/19 dark:fill-violet-400/21',
      labelFillClass: 'fill-violet-700 dark:fill-violet-300',
      accentHex: '#8b5cf6',
      badgeClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-400/40',
    },
    '6段': {
      bandFillClass: 'fill-purple-500/10 dark:fill-purple-400/12',
      headerFillClass: 'fill-purple-500/18 dark:fill-purple-400/20',
      labelFillClass: 'fill-purple-700 dark:fill-purple-300',
      accentHex: '#a855f7',
      badgeClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-400/40',
    },
    '7段': {
      bandFillClass: 'fill-purple-500/10 dark:fill-purple-400/13',
      headerFillClass: 'fill-purple-500/18 dark:fill-purple-400/22',
      labelFillClass: 'fill-purple-700 dark:fill-purple-300',
      accentHex: '#9333ea',
      badgeClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-400/40',
    },
    '8段': {
      bandFillClass: 'fill-fuchsia-500/10 dark:fill-fuchsia-400/13',
      headerFillClass: 'fill-fuchsia-500/18 dark:fill-fuchsia-400/22',
      labelFillClass: 'fill-fuchsia-700 dark:fill-fuchsia-300',
      accentHex: '#c026d3',
      badgeClass: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-400/40',
    },
    '9段': {
      bandFillClass: 'fill-orange-500/10 dark:fill-orange-400/13',
      headerFillClass: 'fill-orange-500/18 dark:fill-orange-400/22',
      labelFillClass: 'fill-orange-700 dark:fill-orange-300',
      accentHex: '#ea580c',
      badgeClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-400/40',
    },
    '10段': {
      bandFillClass: 'fill-amber-400/14 dark:fill-amber-400/15',
      headerFillClass: 'fill-amber-400/24 dark:fill-amber-400/25',
      labelFillClass: 'fill-amber-800 dark:fill-amber-300',
      accentHex: '#d97706',
      badgeClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/40',
    },
  },
};

function getDanBgStyle(room: Room, dan: Dan): DanBgStyle {
  return DAN_BG_THEME[room]?.[dan] ?? DAN_BG_THEME['特上卓']['4段'];
}

function formatVal(val: number, metric: CandlestickMetric, isRelative: boolean): string {
  const rounded = Math.round(val);
  if (isRelative) {
    const sign = rounded > 0 ? '+' : '';
    if (metric === 'rating') return `${sign}${rounded}R`;
    return `${sign}${rounded}pt`;
  }
  return `${rounded}`;
}

function formatDelta(val: number, metric: CandlestickMetric): string {
  const rounded = Math.round(val);
  const sign = rounded > 0 ? '+' : '';
  return metric === 'rating' ? `${sign}${rounded}R` : `${sign}${rounded}pt`;
}

function computeNiceTicks(minVal: number, maxVal: number, targetCount: number): number[] {
  const span = maxVal - minVal;
  if (span <= 0) return [minVal];
  const rawStep = span / Math.max(1, targetCount - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceNormalized: number;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;
  const step = niceNormalized * magnitude;
  const start = Math.ceil(minVal / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= maxVal + step * 0.001; v += step) {
    ticks.push(Math.round(v * 100) / 100);
  }
  return ticks;
}

const CandlestickChart = React.memo(function CandlestickChart({ records, settings }: Props) {
  const [metric, setMetric] = useState<CandlestickMetric>('rating');
  const [timeframe, setTimeframe] = useState<CandlestickTimeframe>('day');
  const [gamesPerCandle, setGamesPerCandle] = useState<number>(10);
  const [ruleFilter, setRuleFilter] = useState<RuleFilter>('すべて');
  const [roomFilter, setRoomFilter] = useState<RoomFilter>('全卓');

  const [showSMA, setShowSMA] = useState<boolean>(true);
  const [showVolume, setShowVolume] = useState<boolean>(true);
  const [showDanMarkers, setShowDanMarkers] = useState<boolean>(true);
  const [showDanBg, setShowDanBg] = useState<boolean>(true);
  const [showHighLow, setShowHighLow] = useState<boolean>(true);
  const [compactSummary, setCompactSummary] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const [showTable, setShowTable] = useState<boolean>(true);
  const [tableMode, setTableMode] = useState<'ohlc' | 'stats'>('stats');
  const [tablePage, setTablePage] = useState<number>(1);
  const TABLE_PAGE_SIZE = 50;

  const [visibleCount, setVisibleCount] = useState<number>(DEFAULT_VISIBLE_CANDLES);
  const [viewEndOffset, setViewEndOffset] = useState<number>(0);

  const [hoverIdxInView, setHoverIdxInView] = useState<number | null>(null);
  const [hoverY, setHoverY] = useState<number | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(900);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    pointerType: string;
    startX: number;
    startY: number;
    startOffset: number;
    slotWidth: number;
    lockedHorizontal: boolean;
  }>({
    active: false,
    pointerId: null,
    pointerType: 'mouse',
    startX: 0,
    startY: 0,
    startOffset: 0,
    slotWidth: 10,
    lockedHorizontal: false,
  });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    active: boolean;
    initialDist: number;
    initialVisibleCount: number;
  }>({ active: false, initialDist: 0, initialVisibleCount: DEFAULT_VISIBLE_CANDLES });
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const result = useMemo(
    () =>
      buildCandlesticks(records, {
        metric,
        timeframe,
        gamesPerCandle,
        ruleFilter,
        roomFilter,
        initialDan: settings.currentDan,
        initialPoint: settings.currentPoint,
        initialRating: settings.currentRating,
        smaShortPeriod: SMA_SHORT_PERIOD,
        smaLongPeriod: SMA_LONG_PERIOD,
      }),
    [
      records,
      metric,
      timeframe,
      gamesPerCandle,
      ruleFilter,
      roomFilter,
      settings.currentDan,
      settings.currentPoint,
      settings.currentRating,
    ]
  );

  const { candles, effectiveMetric, isRelative, filteredGames } = result;
  const totalCandles = candles.length;
  const isFiltered = ruleFilter !== 'すべて' || roomFilter !== '全卓';

  useEffect(() => {
    setViewEndOffset(0);
    setHoverIdxInView(null);
    setHoverY(null);
    setTablePage(1);
  }, [metric, timeframe, gamesPerCandle, ruleFilter, roomFilter]);

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = Math.floor(el.clientWidth);
      if (w > 0) setContainerWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const actualVisibleCount = useMemo(() => {
    if (totalCandles === 0) return 0;
    const clamped = Math.max(MIN_VISIBLE_CANDLES, Math.min(visibleCount, totalCandles));
    return Math.min(clamped, totalCandles);
  }, [visibleCount, totalCandles]);

  const maxOffset = Math.max(0, totalCandles - actualVisibleCount);
  const clampedOffset = Math.max(0, Math.min(viewEndOffset, maxOffset));
  const endIndex = totalCandles - clampedOffset;
  const startIndex = Math.max(0, endIndex - actualVisibleCount);

  const visibleCandles = useMemo(
    () => candles.slice(startIndex, endIndex),
    [candles, startIndex, endIndex]
  );

  const danBands = useMemo(
    () => (showDanBg ? buildDanBackgroundBands(visibleCandles) : []),
    [showDanBg, visibleCandles]
  );

  const danLegendGroups = useMemo(() => {
    const tokujoSet = new Set<Dan>();
    const phoenixSet = new Set<Dan>();
    for (const band of danBands) {
      if (band.room === '鳳凰卓') phoenixSet.add(band.dan);
      else tokujoSet.add(band.dan);
    }
    const sortByDanOrder = (set: Set<Dan>) =>
      Array.from(set).sort((a, b) => danOrder.indexOf(a) - danOrder.indexOf(b));
    return {
      tokujo: sortByDanOrder(tokujoSet),
      phoenix: sortByDanOrder(phoenixSet),
    };
  }, [danBands]);

  const chartWidth = Math.max(320, containerWidth);
  const plotWidth = Math.max(120, chartWidth - LEFT_PADDING - RIGHT_AXIS_WIDTH);
  const volumePaneHeight = showVolume ? VOLUME_HEIGHT : 0;
  const totalGap = showVolume ? PANE_GAP : 0;
  const priceTop = showDanBg ? DAN_HEADER_TOP + DAN_HEADER_HEIGHT : TOP_PADDING;
  const priceBottom = priceTop + PRICE_HEIGHT;
  const volumeTop = priceBottom + totalGap;
  const volumeBottom = volumeTop + volumePaneHeight;
  const totalHeight = volumeBottom + BOTTOM_AXIS_HEIGHT;

  const priceBounds = useMemo(() => {
    if (visibleCandles.length === 0) return { min: 0, max: 100 };
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const c of visibleCandles) {
      if (c.low < minVal) minVal = c.low;
      if (c.high > maxVal) maxVal = c.high;
      if (showSMA) {
        if (c.smaShort !== null) {
          if (c.smaShort < minVal) minVal = c.smaShort;
          if (c.smaShort > maxVal) maxVal = c.smaShort;
        }
        if (c.smaLong !== null) {
          if (c.smaLong < minVal) minVal = c.smaLong;
          if (c.smaLong > maxVal) maxVal = c.smaLong;
        }
      }
    }
    if (minVal === maxVal) {
      const pad = effectiveMetric === 'rating' ? 10 : 50;
      return { min: minVal - pad, max: maxVal + pad };
    }
    const span = maxVal - minVal;
    const padRatio = showHighLow ? 0.18 : 0.1;
    const pad = Math.max(span * padRatio, effectiveMetric === 'rating' ? 5 : 22);
    return { min: minVal - pad, max: maxVal + pad };
  }, [visibleCandles, showSMA, showHighLow, effectiveMetric]);

  const maxVolume = useMemo(() => {
    let m = 1;
    for (const c of visibleCandles) {
      if (c.count > m) m = c.count;
    }
    return m;
  }, [visibleCandles]);

  const priceTicks = useMemo(
    () => computeNiceTicks(priceBounds.min, priceBounds.max, 6),
    [priceBounds.min, priceBounds.max]
  );

  const slotWidth = visibleCandles.length > 0 ? plotWidth / visibleCandles.length : plotWidth;
  const bodyWidth = Math.max(2, Math.min(26, slotWidth * 0.68));

  const yToPrice = useCallback(
    (y: number) => {
      const ratio = (y - priceTop) / PRICE_HEIGHT;
      return priceBounds.max - ratio * (priceBounds.max - priceBounds.min);
    },
    [priceBounds.max, priceBounds.min, priceTop]
  );

  const priceToY = useCallback(
    (val: number) => {
      const span = priceBounds.max - priceBounds.min;
      if (span <= 0) return priceTop + PRICE_HEIGHT / 2;
      return priceTop + ((priceBounds.max - val) / span) * PRICE_HEIGHT;
    },
    [priceBounds.max, priceBounds.min, priceTop]
  );

  const idxToX = useCallback(
    (idxInView: number) => LEFT_PADDING + (idxInView + 0.5) * slotWidth,
    [slotWidth]
  );

  const volumeToY = useCallback(
    (vol: number) => volumeBottom - (vol / maxVolume) * (volumePaneHeight - 10),
    [volumeBottom, maxVolume, volumePaneHeight]
  );

  const smaShortPoints = useMemo(() => {
    if (!showSMA) return '';
    const segments: string[] = [];
    for (let i = 0; i < visibleCandles.length; i++) {
      const v = visibleCandles[i].smaShort;
      if (v !== null) segments.push(`${idxToX(i).toFixed(1)},${priceToY(v).toFixed(1)}`);
    }
    return segments.join(' ');
  }, [visibleCandles, showSMA, idxToX, priceToY]);

  const smaLongPoints = useMemo(() => {
    if (!showSMA) return '';
    const segments: string[] = [];
    for (let i = 0; i < visibleCandles.length; i++) {
      const v = visibleCandles[i].smaLong;
      if (v !== null) segments.push(`${idxToX(i).toFixed(1)},${priceToY(v).toFixed(1)}`);
    }
    return segments.join(' ');
  }, [visibleCandles, showSMA, idxToX, priceToY]);

  // 株価チャート風: 表示期間内の最高値・最安値および主要スイング高値/安値
  const highLowAnnotations = useMemo(() => {
    if (!showHighLow || visibleCandles.length === 0) {
      return {
        maxIdx: -1,
        minIdx: -1,
        swingHighs: [] as number[],
        swingLows: [] as number[],
      };
    }

    let maxVal = -Infinity;
    let maxIdx = 0;
    let minVal = Infinity;
    let minIdx = 0;
    for (let i = 0; i < visibleCandles.length; i++) {
      const c = visibleCandles[i];
      // 同値の場合はより新しい足（右側）を優先
      if (c.high >= maxVal) {
        maxVal = c.high;
        maxIdx = i;
      }
      if (c.low <= minVal) {
        minVal = c.low;
        minIdx = i;
      }
    }

    const win = Math.max(2, Math.min(5, Math.floor(visibleCandles.length / 10)));
    const rawHighs: Array<{ idx: number; val: number }> = [];
    const rawLows: Array<{ idx: number; val: number }> = [];

    if (visibleCandles.length >= win * 2 + 1) {
      for (let i = win; i < visibleCandles.length - win; i++) {
        const curH = visibleCandles[i].high;
        const curL = visibleCandles[i].low;
        let isHigh = true;
        let isLow = true;
        for (let k = i - win; k <= i + win; k++) {
          if (k === i) continue;
          if (visibleCandles[k].high > curH || (visibleCandles[k].high === curH && k > i)) isHigh = false;
          if (visibleCandles[k].low < curL || (visibleCandles[k].low === curL && k > i)) isLow = false;
          if (!isHigh && !isLow) break;
        }
        if (isHigh && i !== maxIdx) rawHighs.push({ idx: i, val: curH });
        if (isLow && i !== minIdx) rawLows.push({ idx: i, val: curL });
      }
    }

    // 重要度（高値が高い順 / 安値が低い順）で選び、X距離が近すぎるラベルは間引く
    const pickNonOverlapping = (
      candidates: Array<{ idx: number; val: number }>,
      anchorIdx: number,
      maxCount: number
    ): number[] => {
      const picked: number[] = [];
      const minGapPx = 64;
      const anchorX = idxToX(anchorIdx);
      for (const item of candidates) {
        if (picked.length >= maxCount) break;
        const x = idxToX(item.idx);
        if (Math.abs(x - anchorX) < 76) continue;
        if (picked.some((pIdx) => Math.abs(idxToX(pIdx) - x) < minGapPx)) continue;
        picked.push(item.idx);
      }
      return picked;
    };

    rawHighs.sort((a, b) => b.val - a.val);
    rawLows.sort((a, b) => a.val - b.val);

    return {
      maxIdx,
      minIdx,
      swingHighs: pickNonOverlapping(rawHighs, maxIdx, 3),
      swingLows: pickNonOverlapping(rawLows, minIdx, 3),
    };
  }, [showHighLow, visibleCandles, idxToX]);

  const xTickIndices = useMemo(() => {
    if (visibleCandles.length === 0) return [];
    const maxLabels = Math.max(3, Math.floor(plotWidth / 88));
    const step = Math.max(1, Math.ceil(visibleCandles.length / maxLabels));
    const idxs: number[] = [];
    for (let i = 0; i < visibleCandles.length; i += step) idxs.push(i);
    const last = visibleCandles.length - 1;
    if (idxs[idxs.length - 1] !== last && last - idxs[idxs.length - 1] > step * 0.4) {
      idxs.push(last);
    }
    return idxs;
  }, [visibleCandles.length, plotWidth]);

  const zoomBy = useCallback(
    (factor: number) => {
      if (totalCandles === 0) return;
      const base = Math.min(visibleCount, totalCandles);
      const next = Math.round(base * factor);
      setVisibleCount(Math.max(MIN_VISIBLE_CANDLES, Math.min(totalCandles, next)));
    },
    [totalCandles, visibleCount]
  );

  const handleResetAll = useCallback(() => {
    setVisibleCount(Math.max(MIN_VISIBLE_CANDLES, totalCandles));
    setViewEndOffset(0);
  }, [totalCandles]);

  const handleJumpLatest = useCallback(() => {
    setViewEndOffset(0);
  }, []);

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el || totalCandles === 0) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.18 : 0.85;
      setVisibleCount((prev) => {
        const base = Math.min(prev, totalCandles);
        const next = Math.round(base * factor);
        return Math.max(MIN_VISIBLE_CANDLES, Math.min(totalCandles, next));
      });
    };
    const onTouchMove = (e: TouchEvent) => {
      // 2本指ピンチ中または横パン確定中はブラウザ既定のズーム・スクロールを抑止
      if (e.touches.length >= 2 || dragStateRef.current.lockedHorizontal) {
        e.preventDefault();
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchmove', onTouchMove);
    };
  }, [totalCandles]);

  const updateCrosshairAt = (svgEl: SVGSVGElement, clientX: number, clientY: number) => {
    const rect = svgEl.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x >= LEFT_PADDING && x <= LEFT_PADDING + plotWidth && visibleCandles.length > 0) {
      const rawIdx = Math.floor((x - LEFT_PADDING) / slotWidth);
      const clampedIdx = Math.max(0, Math.min(visibleCandles.length - 1, rawIdx));
      setHoverIdxInView(clampedIdx);
      setHoverY(y >= priceTop && y <= priceBottom ? y : null);
    } else if (dragStateRef.current.pointerType === 'mouse') {
      setHoverIdxInView(null);
      setHoverY(null);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2本指になった瞬間にピンチズームモードへ移行
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      dragStateRef.current.active = false;
      dragStateRef.current.lockedHorizontal = false;
      setIsDragging(false);
      pinchStateRef.current = {
        active: true,
        initialDist: Math.max(10, dist),
        initialVisibleCount: Math.max(MIN_VISIBLE_CANDLES, Math.min(visibleCount, totalCandles)),
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    // 1本指・マウス操作
    if (activePointersRef.current.size === 1) {
      const isMouse = e.pointerType === 'mouse';
      dragStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        startOffset: clampedOffset,
        slotWidth: Math.max(1, slotWidth),
        lockedHorizontal: isMouse,
      };
      if (isMouse) {
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      } else {
        // タッチ時はタップ位置の足を即時選択
        updateCrosshairAt(e.currentTarget, e.clientX, e.clientY);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // 2本指ピンチズーム処理
    if (pinchStateRef.current.active && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextCount = computePinchVisibleCount(
        pinchStateRef.current.initialVisibleCount,
        pinchStateRef.current.initialDist,
        dist,
        MIN_VISIBLE_CANDLES,
        totalCandles
      );
      setVisibleCount(nextCount);
      return;
    }

    if (dragStateRef.current.active && dragStateRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;

      if (!dragStateRef.current.lockedHorizontal) {
        // タッチ縦スクロールを優先し、明確な横スワイプ時のみパンを開始
        if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy) * 1.1) {
          dragStateRef.current.lockedHorizontal = true;
          setIsDragging(true);
        } else if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          dragStateRef.current.active = false;
          setIsDragging(false);
          return;
        }
      }

      if (dragStateRef.current.lockedHorizontal) {
        const shiftCandles = Math.round(dx / dragStateRef.current.slotWidth);
        const nextOffset = Math.max(
          0,
          Math.min(maxOffset, dragStateRef.current.startOffset + shiftCandles)
        );
        setViewEndOffset(nextOffset);
      }
    }

    if (e.pointerType === 'mouse' || dragStateRef.current.lockedHorizontal) {
      updateCrosshairAt(e.currentTarget, e.clientX, e.clientY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current.active = false;
    }
    if (dragStateRef.current.pointerId === e.pointerId || activePointersRef.current.size === 0) {
      dragStateRef.current.active = false;
      dragStateRef.current.pointerId = null;
      dragStateRef.current.lockedHorizontal = false;
      setIsDragging(false);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if not captured
    }
  };

  const handlePointerLeave = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && !dragStateRef.current.active) {
      setHoverIdxInView(null);
      setHoverY(null);
    }
  };
  const activeCandle: CandleData | null =
    hoverIdxInView !== null && visibleCandles[hoverIdxInView]
      ? visibleCandles[hoverIdxInView]
      : visibleCandles.length > 0
      ? visibleCandles[visibleCandles.length - 1]
      : null;

  const viewStats = useMemo(() => {
    if (visibleCandles.length === 0) return null;
    let high = -Infinity;
    let highLabel = '';
    let low = Infinity;
    let lowLabel = '';
    let upCount = 0;
    let downCount = 0;
    let games = 0;
    let rankSum = 0;

    for (const c of visibleCandles) {
      if (c.high >= high) {
        high = c.high;
        highLabel = c.fullLabel;
      }
      if (c.low <= low) {
        low = c.low;
        lowLabel = c.fullLabel;
      }
      if (c.isUp) upCount += 1;
      else if (!c.isFlat) downCount += 1;
      games += c.count;
      rankSum += c.avgRank * c.count;
    }

    const latest = visibleCandles[visibleCandles.length - 1];
    const first = visibleCandles[0];
    return {
      latest,
      periodChange: latest.close - first.open,
      high,
      highLabel,
      low,
      lowLabel,
      upCount,
      downCount,
      candleCount: visibleCandles.length,
      games,
      avgRank: games > 0 ? rankSum / games : 0,
    };
  }, [visibleCandles]);

  const metricLabel =
    effectiveMetric === 'rating'
      ? isRelative
        ? '累計R変動'
        : 'レーティング (R)'
      : effectiveMetric === 'cumulativePt'
      ? '累積ポイント (ΔPt)'
      : '段位ポイント (Pt)';

  const latestCandle = visibleCandles.length > 0 ? visibleCandles[visibleCandles.length - 1] : null;
  const latestColor = latestCandle
    ? latestCandle.isUp
      ? UP_COLOR
      : latestCandle.isFlat
      ? FLAT_COLOR
      : DOWN_COLOR
    : FLAT_COLOR;

  const zeroY = isRelative && priceBounds.min <= 0 && priceBounds.max >= 0 ? priceToY(0) : null;
  const allTableRows = useMemo(() => [...candles].reverse(), [candles]);
  const totalTablePages = Math.max(1, Math.ceil(allTableRows.length / TABLE_PAGE_SIZE));
  const safeTablePage = Math.min(tablePage, totalTablePages);
  const tableRows = useMemo(
    () => allTableRows.slice((safeTablePage - 1) * TABLE_PAGE_SIZE, safeTablePage * TABLE_PAGE_SIZE),
    [allTableRows, safeTablePage]
  );

  return (
    <div className="space-y-4">
      {/* ===== コントロールバー ===== */}
      <div className="flex flex-col gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* 指標切り替え */}
            <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
              {(
                [
                  { id: 'rating', label: 'レーティング (R)' },
                  { id: 'cumulativePt', label: '累積Pt' },
                  { id: 'point', label: '段位Pt' },
                ] as { id: CandlestickMetric; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setMetric(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    metric === opt.id
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* 足の単位切り替え */}
            <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
              {(
                [
                  { id: 'day', label: '日足' },
                  { id: 'week', label: '週足' },
                  { id: 'month', label: '月足' },
                  { id: 'games', label: 'N戦足' },
                ] as { id: CandlestickTimeframe; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setTimeframe(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    timeframe === opt.id
                      ? 'bg-white dark:bg-slate-700 text-cyan-600 dark:text-cyan-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* N戦足の本数選択 */}
            {timeframe === 'games' && (
              <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800/60 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                {GAMES_PER_CANDLE_OPTIONS.map((n) => (
                  <button
                    key={n}
                    onClick={() => setGamesPerCandle(n)}
                    className={`px-2 py-1 rounded-lg text-xs font-bold transition-all ${
                      gamesPerCandle === n
                        ? 'bg-cyan-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {n}戦
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 絞り込み */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={ruleFilter}
              onChange={(e) => setRuleFilter(e.target.value as RuleFilter)}
              className="glass-input text-xs font-bold py-1.5 px-2.5 h-8"
              aria-label="ルール絞り込み"
            >
              <option value="すべて">全ルール</option>
              <option value="東風">東風戦</option>
              <option value="東南">東南戦</option>
            </select>
            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value as RoomFilter)}
              className="glass-input text-xs font-bold py-1.5 px-2.5 h-8"
              aria-label="卓絞り込み"
            >
              <option value="全卓">全卓</option>
              <option value="特上卓">特上卓</option>
              <option value="鳳凰卓">鳳凰卓</option>
            </select>
          </div>
        </div>

        {/* 第2行: インジケーター & ズーム操作 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setShowSMA((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                showSMA
                  ? 'border-amber-400/60 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              <Activity size={13} />
              <span>移動平均 ({SMA_SHORT_PERIOD}/{SMA_LONG_PERIOD})</span>
            </button>
            <button
              onClick={() => setShowVolume((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                showVolume
                  ? 'border-emerald-400/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              <BarChart2 size={13} />
              <span>対局数バー</span>
            </button>
            <button
              onClick={() => setShowHighLow((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                showHighLow
                  ? 'border-cyan-400/60 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              <ArrowUpDown size={13} />
              <span>高値/安値</span>
            </button>
            <button
              onClick={() => setShowDanBg((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                showDanBg
                  ? 'border-purple-400/60 bg-purple-500/10 text-purple-700 dark:text-purple-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
              title="段位・卓（特上卓／鳳凰卓）ごとの背景色表示を切り替え"
            >
              <Layers size={13} />
              <span>段位背景</span>
            </button>
            {!isFiltered && (
              <button
                onClick={() => setShowDanMarkers((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                  showDanMarkers
                    ? 'border-indigo-400/60 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                <Award size={13} />
                <span>昇段/降段</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCompactSummary((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                compactSummary
                  ? 'border-indigo-400/70 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
              title="サマリー表示の簡易／詳細を切り替え（スマホ向け）"
            >
              <Minimize2 size={13} />
              <span>{compactSummary ? '簡易' : '詳細'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => zoomBy(0.75)}
              disabled={totalCandles <= MIN_VISIBLE_CANDLES}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-all"
              title="拡大"
              aria-label="拡大"
            >
              <ZoomIn size={14} />
            </button>
            <button
              onClick={() => zoomBy(1.33)}
              disabled={actualVisibleCount >= totalCandles}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-all"
              title="縮小"
              aria-label="縮小"
            >
              <ZoomOut size={14} />
            </button>
            <button
              onClick={handleResetAll}
              disabled={totalCandles === 0}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-all text-xs font-semibold"
              title="全期間を表示"
            >
              <Maximize2 size={12} />
              <span>全体</span>
            </button>
            <button
              onClick={handleJumpLatest}
              disabled={clampedOffset === 0}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-all text-xs font-semibold"
              title="最新足へ移動"
            >
              <RotateCcw size={12} />
              <span>最新</span>
            </button>
          </div>
        </div>
      </div>

      {/* 絞り込み時の注記 */}
      {isFiltered && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-indigo-50/80 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/20 text-xs text-indigo-700 dark:text-indigo-300">
          <Info size={14} className="shrink-0 mt-0.5" />
          <span>
            絞り込み中（{ruleFilter} / {roomFilter}・{filteredGames}戦）のため、
            {effectiveMetric === 'rating'
              ? 'レーティングは変動値(ΔR)を積算した相対推移を表示しています。'
              : 'ポイントは昇段・降段リセットに影響されない累積ポイント(ΔPt)を表示しています。'}
          </span>
        </div>
      )}

      {/* 段位Ptモードの注記 */}
      {!isFiltered && effectiveMetric === 'point' && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 text-xs text-amber-800 dark:text-amber-300">
          <div className="flex items-start gap-2">
            <Info size={14} className="shrink-0 mt-0.5" />
            <span>
              段位Ptは昇降段時にポイントがリセットされるため、昇降段を含む足は<strong>実獲得Pt基準で色分け・変動表示</strong>しています。段位をまたいだ純粋な増減トレンドは「累積Pt」がおすすめです。
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMetric('cumulativePt')}
            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors"
          >
            累積Ptへ切替
          </button>
        </div>
      )}

      {candles.length === 0 ? (
        <div className="py-16 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/30">
          <TrendingUp size={32} className="mx-auto mb-3 text-slate-400" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
            表示できる対局データがありません
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            対局を記録するか、絞り込み条件を変更してください。
          </p>
        </div>
      ) : (
        <>
          {/* ===== サマリーカード（簡易／詳細切替対応） ===== */}
          {viewStats && compactSummary && (
            <div className="rounded-xl px-3 py-2 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs tabular-nums">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">終値</span>
                <span className="font-extrabold text-slate-800 dark:text-slate-100">
                  {formatVal(viewStats.latest.close, effectiveMetric, isRelative)}
                </span>
                <span
                  className={`text-[11px] font-bold ${
                    viewStats.latest.isUp
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : viewStats.latest.isFlat
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  ({formatDelta(viewStats.latest.change, effectiveMetric)})
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                  H {formatVal(viewStats.high, effectiveMetric, isRelative)}
                </span>
                <span className="text-rose-600 dark:text-rose-400 font-bold">
                  L {formatVal(viewStats.low, effectiveMetric, isRelative)}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {viewStats.candleCount}本/{viewStats.games}戦 ・ 平順 <strong className="text-slate-700 dark:text-slate-200">{viewStats.avgRank.toFixed(2)}</strong>
              </div>
            </div>
          )}
          {viewStats && !compactSummary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  最新終値 ({metricLabel})
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-lg font-extrabold text-slate-800 dark:text-slate-100 tabular-nums">
                    {formatVal(viewStats.latest.close, effectiveMetric, isRelative)}
                  </span>
                  <span
                    className={`text-xs font-bold tabular-nums ${
                      viewStats.latest.isUp
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : viewStats.latest.isFlat
                        ? 'text-slate-500 dark:text-slate-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatDelta(viewStats.latest.change, effectiveMetric)}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  表示区間計: {formatDelta(viewStats.periodChange, effectiveMetric)}
                </div>
              </div>

              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  表示期間 高値 (High)
                </div>
                <div className="mt-1 text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatVal(viewStats.high, effectiveMetric, isRelative)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {viewStats.highLabel}
                </div>
              </div>

              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  表示期間 安値 (Low)
                </div>
                <div className="mt-1 text-lg font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatVal(viewStats.low, effectiveMetric, isRelative)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {viewStats.lowLabel}
                </div>
              </div>

              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  表示本数 / 対局数
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-lg font-extrabold text-slate-800 dark:text-slate-100 tabular-nums">
                    {viewStats.candleCount}本
                  </span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    {viewStats.games}戦
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  陽{viewStats.upCount} / 陰{viewStats.downCount} ・ 平順 {viewStats.avgRank.toFixed(2)}
                </div>
              </div>
            </div>
          )}

          {/* ===== チャート本体 ===== */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden shadow-inner">
            {activeCandle && (
              <div className="px-3 md:px-4 py-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-extrabold text-slate-800 dark:text-slate-100">
                    {activeCandle.fullLabel}
                  </span>
                  {(() => {
                    const style = getDanBgStyle(activeCandle.dominantRoom, activeCandle.dominantDan);
                    return (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-bold ${style.badgeClass}`}
                        title={
                          activeCandle.tokujoCount > 0 && activeCandle.phoenixCount > 0
                            ? `特上 ${activeCandle.tokujoCount}戦 / 鳳凰 ${activeCandle.phoenixCount}戦`
                            : `${activeCandle.dominantRoom} ${activeCandle.dominantDan}`
                        }
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full inline-block"
                          style={{ backgroundColor: style.accentHex }}
                        />
                        <span>
                          {activeCandle.dominantRoom === '鳳凰卓' ? '鳳凰' : '特上'} {activeCandle.dominantDan}
                        </span>
                      </span>
                    );
                  })()}
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">O</span>
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {formatVal(activeCandle.open, effectiveMetric, isRelative)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">H</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {formatVal(activeCandle.high, effectiveMetric, isRelative)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">L</span>
                    <span className="font-bold text-rose-600 dark:text-rose-400">
                      {formatVal(activeCandle.low, effectiveMetric, isRelative)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">C</span>
                    <span
                      className={`font-extrabold ${
                        activeCandle.isUp
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : activeCandle.isFlat
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatVal(activeCandle.close, effectiveMetric, isRelative)}
                    </span>
                  </span>
                  <span
                    className={`font-bold tabular-nums px-1.5 py-0.5 rounded ${
                      activeCandle.isUp
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : activeCandle.isFlat
                        ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {formatDelta(activeCandle.change, effectiveMetric)}
                    {effectiveMetric === 'point' && activeCandle.hasDanReset && (
                      <span className="ml-1 text-[10px] opacity-85">(実獲得)</span>
                    )}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300 font-semibold">
                    {activeCandle.count}戦 ({activeCandle.ranks.join('-')})
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    平順 <strong className="text-slate-800 dark:text-slate-100">{activeCandle.avgRank.toFixed(2)}</strong>
                  </span>
                  {showSMA && activeCandle.smaShort !== null && (
                    <span style={{ color: SMA_SHORT_COLOR }} className="font-bold">
                      MA{SMA_SHORT_PERIOD}: {activeCandle.smaShort.toFixed(1)}
                    </span>
                  )}
                  {showSMA && activeCandle.smaLong !== null && (
                    <span style={{ color: SMA_LONG_COLOR }} className="font-bold">
                      MA{SMA_LONG_PERIOD}: {activeCandle.smaLong.toFixed(1)}
                    </span>
                  )}
                  {activeCandle.promotions > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold">
                      ▲昇段{activeCandle.promotions > 1 ? `×${activeCandle.promotions}` : ''}
                    </span>
                  )}
                  {activeCandle.demotions > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold">
                      ▼降段{activeCandle.demotions > 1 ? `×${activeCandle.demotions}` : ''}
                    </span>
                  )}
                  {hoverIdxInView !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        setHoverIdxInView(null);
                        setHoverY(null);
                      }}
                      className="sm:hidden inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold"
                    >
                      <X size={10} /> 最新へ
                    </button>
                  )}
                </div>
              </div>
            )}
            {/* SVG描画エリア（1本指縦スクロールを許容しつつ横パン・2本指ピンチに対応） */}
            <div ref={chartContainerRef} className="w-full select-none touch-pan-y">
              <svg
                width={chartWidth}
                height={totalHeight}
                className={`block ${isDragging ? 'cursor-grabbing' : 'cursor-crosshair'}`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerLeave={handlePointerLeave}
              >
                <defs>
                  <clipPath id="candle-plot-clip">
                    <rect x={LEFT_PADDING} y={priceTop} width={plotWidth} height={PRICE_HEIGHT} />
                  </clipPath>
                  <clipPath id="dan-header-clip">
                    <rect x={LEFT_PADDING} y={DAN_HEADER_TOP} width={plotWidth} height={DAN_HEADER_HEIGHT} rx={4} />
                  </clipPath>
                </defs>

                {/* 段位×卓ごとの背景帯（最背面レイヤー） */}
                {showDanBg && danBands.length > 0 && (
                  <g style={{ pointerEvents: 'none' }}>
                    {danBands.map((band, bandIdx) => {
                      const x = LEFT_PADDING + band.startIndex * slotWidth;
                      const w = (band.endIndex - band.startIndex + 1) * slotWidth;
                      const style = getDanBgStyle(band.room, band.dan);
                      return (
                        <g key={`dan-bg-${band.room}-${band.dan}-${band.startIndex}`}>
                          {/* メインチャート背景 */}
                          <rect
                            x={x}
                            y={priceTop}
                            width={w}
                            height={PRICE_HEIGHT}
                            className={style.bandFillClass}
                          />
                          {/* 対局数（出来高）サブペイン背景 */}
                          {showVolume && (
                            <rect
                              x={x}
                              y={volumeTop}
                              width={w}
                              height={volumePaneHeight}
                              className={style.bandFillClass}
                            />
                          )}
                          {/* 段位・卓の切り替わり境界線 */}
                          {bandIdx > 0 && (
                            <>
                              <line
                                x1={x}
                                y1={priceTop}
                                x2={x}
                                y2={priceBottom}
                                stroke={style.accentHex}
                                strokeOpacity={0.42}
                                strokeWidth={1}
                                strokeDasharray="3 3"
                              />
                              {showVolume && (
                                <line
                                  x1={x}
                                  y1={volumeTop}
                                  x2={x}
                                  y2={volumeBottom}
                                  stroke={style.accentHex}
                                  strokeOpacity={0.35}
                                  strokeWidth={1}
                                  strokeDasharray="3 3"
                                />
                              )}
                            </>
                          )}
                        </g>
                      );
                    })}

                    {/* 上部段位ヘッダーストリップ */}
                    <g clipPath="url(#dan-header-clip)">
                      {danBands.map((band, bandIdx) => {
                        const x = LEFT_PADDING + band.startIndex * slotWidth;
                        const w = (band.endIndex - band.startIndex + 1) * slotWidth;
                        const style = getDanBgStyle(band.room, band.dan);
                        const roomFull = band.room === '鳳凰卓' ? '鳳凰' : '特上';
                        const roomShort = band.room === '鳳凰卓' ? '鳳' : '特';
                        const labelText =
                          w >= 62
                            ? `${roomFull} ${band.dan}`
                            : w >= 44
                            ? `${roomShort}${band.dan}`
                            : w >= 28
                            ? band.dan
                            : null;
                        return (
                          <g key={`dan-hdr-${band.room}-${band.dan}-${band.startIndex}`}>
                            <rect
                              x={x}
                              y={DAN_HEADER_TOP}
                              width={w}
                              height={DAN_HEADER_HEIGHT}
                              className={style.headerFillClass}
                            />
                            <rect
                              x={x}
                              y={DAN_HEADER_TOP}
                              width={w}
                              height={2.5}
                              fill={style.accentHex}
                              fillOpacity={0.85}
                            />
                            {bandIdx > 0 && (
                              <line
                                x1={x}
                                y1={DAN_HEADER_TOP}
                                x2={x}
                                y2={priceTop}
                                stroke={style.accentHex}
                                strokeOpacity={0.5}
                                strokeWidth={1}
                              />
                            )}
                            {labelText && (
                              <text
                                x={x + w / 2}
                                y={DAN_HEADER_TOP + 13.5}
                                textAnchor="middle"
                                fontSize={9.5}
                                fontWeight={700}
                                className={style.labelFillClass}
                              >
                                {labelText}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </g>

                    {/* ヘッダー下端の仕切り線 */}
                    <line
                      x1={LEFT_PADDING}
                      y1={priceTop}
                      x2={LEFT_PADDING + plotWidth}
                      y2={priceTop}
                      className="stroke-slate-200/80 dark:stroke-slate-800/80"
                      strokeWidth={1}
                    />
                  </g>
                )}

                {/* 水平グリッド & 右Y軸ラベル */}
                {priceTicks.map((tick) => {
                  const y = priceToY(tick);
                  if (y < priceTop - 2 || y > priceBottom + 2) return null;
                  return (
                    <g key={`tick-${tick}`}>
                      <line
                        x1={LEFT_PADDING}
                        y1={y}
                        x2={LEFT_PADDING + plotWidth}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                      />
                      <text
                        x={LEFT_PADDING + plotWidth + 8}
                        y={y + 4}
                        fontSize={11}
                        className="fill-slate-500 dark:fill-slate-400 tabular-nums"
                      >
                        {formatVal(tick, effectiveMetric, isRelative)}
                      </text>
                    </g>
                  );
                })}

                {/* 0ライン（相対推移のみ） */}
                {zeroY !== null && (
                  <line
                    x1={LEFT_PADDING}
                    y1={zeroY}
                    x2={LEFT_PADDING + plotWidth}
                    y2={zeroY}
                    className="stroke-slate-400 dark:stroke-slate-500"
                    strokeWidth={1.2}
                    strokeDasharray="6 4"
                  />
                )}

                {/* ペイン境界線 */}
                <line
                  x1={LEFT_PADDING}
                  y1={priceBottom}
                  x2={LEFT_PADDING + plotWidth}
                  y2={priceBottom}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth={1}
                />
                <line
                  x1={LEFT_PADDING + plotWidth}
                  y1={priceTop}
                  x2={LEFT_PADDING + plotWidth}
                  y2={volumeBottom}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth={1}
                />

                {/* 出来高サブペイン背景線とラベル */}
                {showVolume && (
                  <g>
                    <line
                      x1={LEFT_PADDING}
                      y1={volumeTop}
                      x2={LEFT_PADDING + plotWidth}
                      y2={volumeTop}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeWidth={1}
                    />
                    <text
                      x={LEFT_PADDING + 4}
                      y={volumeTop + 12}
                      fontSize={10}
                      className="fill-slate-400 dark:fill-slate-500 font-semibold"
                    >
                      対局数
                    </text>
                    <text
                      x={LEFT_PADDING + plotWidth + 8}
                      y={volumeTop + 12}
                      fontSize={10}
                      className="fill-slate-400 dark:fill-slate-500 tabular-nums"
                    >
                      {maxVolume}戦
                    </text>
                    <line
                      x1={LEFT_PADDING}
                      y1={volumeBottom}
                      x2={LEFT_PADDING + plotWidth}
                      y2={volumeBottom}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeWidth={1}
                    />
                  </g>
                )}

                {/* X軸ラベル */}
                {xTickIndices.map((idx) => {
                  const c = visibleCandles[idx];
                  if (!c) return null;
                  const x = idxToX(idx);
                  return (
                    <g key={`xtick-${c.key}`}>
                      <line
                        x1={x}
                        y1={priceTop}
                        x2={x}
                        y2={volumeBottom}
                        className="stroke-slate-100 dark:stroke-slate-800/40"
                        strokeWidth={1}
                      />
                      <text
                        x={x}
                        y={volumeBottom + 17}
                        textAnchor="middle"
                        fontSize={10.5}
                        className="fill-slate-500 dark:fill-slate-400 tabular-nums"
                      >
                        {c.label}
                      </text>
                    </g>
                  );
                })}

                {/* 最新終値の水平破線 */}
                {latestCandle && (
                  <line
                    x1={LEFT_PADDING}
                    y1={priceToY(latestCandle.close)}
                    x2={LEFT_PADDING + plotWidth}
                    y2={priceToY(latestCandle.close)}
                    stroke={latestColor}
                    strokeWidth={1}
                    strokeDasharray="4 3"
                    strokeOpacity={0.75}
                  />
                )}

                {/* 移動平均線 */}
                <g clipPath="url(#candle-plot-clip)">
                  {showSMA && smaLongPoints && (
                    <polyline
                      fill="none"
                      stroke={SMA_LONG_COLOR}
                      strokeWidth={1.6}
                      strokeOpacity={0.9}
                      points={smaLongPoints}
                    />
                  )}
                  {showSMA && smaShortPoints && (
                    <polyline
                      fill="none"
                      stroke={SMA_SHORT_COLOR}
                      strokeWidth={1.6}
                      strokeOpacity={0.95}
                      points={smaShortPoints}
                    />
                  )}
                </g>

                {/* ロウソク足本体 & ヒゲ & 段位マーカー */}
                <g clipPath="url(#candle-plot-clip)">
                  {visibleCandles.map((c, i) => {
                    const x = idxToX(i);
                    const color = c.isUp ? UP_COLOR : c.isFlat ? FLAT_COLOR : DOWN_COLOR;
                    const yHigh = priceToY(c.high);
                    const yLow = priceToY(c.low);
                    const yOpen = priceToY(c.open);
                    const yClose = priceToY(c.close);
                    const bodyTop = Math.min(yOpen, yClose);
                    const bodyHeight = Math.max(c.isFlat ? 1.5 : 2, Math.abs(yClose - yOpen));
                    const isHovered = hoverIdxInView === i;

                    return (
                      <g key={c.key}>
                        {isHovered && (
                          <rect
                            x={LEFT_PADDING + i * slotWidth}
                            y={priceTop}
                            width={slotWidth}
                            height={PRICE_HEIGHT}
                            fill={color}
                            fillOpacity={0.07}
                          />
                        )}
                        <line
                          x1={x}
                          y1={yHigh}
                          x2={x}
                          y2={yLow}
                          stroke={color}
                          strokeWidth={isHovered ? 2 : 1.4}
                        />
                        <rect
                          x={x - bodyWidth / 2}
                          y={bodyTop}
                          width={bodyWidth}
                          height={bodyHeight}
                          fill={color}
                          stroke={isHovered ? '#ffffff' : color}
                          strokeWidth={isHovered ? 1 : 0.5}
                          rx={Math.min(1.5, bodyWidth / 4)}
                        />
                        {showDanMarkers && !isFiltered && c.promotions > 0 && (
                          <polygon
                            points={`${x},${Math.max(priceTop + 4, yHigh - 12)} ${x - 4.5},${Math.max(priceTop + 11, yHigh - 5)} ${x + 4.5},${Math.max(priceTop + 11, yHigh - 5)}`}
                            fill={UP_COLOR}
                            stroke="#ffffff"
                            strokeWidth={0.8}
                          />
                        )}
                        {showDanMarkers && !isFiltered && c.demotions > 0 && (
                          <polygon
                            points={`${x},${Math.min(priceBottom - 4, yLow + 12)} ${x - 4.5},${Math.min(priceBottom - 11, yLow + 5)} ${x + 4.5},${Math.min(priceBottom - 11, yLow + 5)}`}
                            fill={DOWN_COLOR}
                            stroke="#ffffff"
                            strokeWidth={0.8}
                          />
                        )}
                      </g>
                    );
                  })}
                </g>

                {/* 出来高バー（対局数） */}
                {showVolume &&
                  visibleCandles.map((c, i) => {
                    const x = idxToX(i);
                    const color = c.isUp ? UP_COLOR : c.isFlat ? FLAT_COLOR : DOWN_COLOR;
                    const yTop = volumeToY(c.count);
                    const h = Math.max(2, volumeBottom - yTop);
                    const isHovered = hoverIdxInView === i;
                    return (
                      <rect
                        key={`vol-${c.key}`}
                        x={x - bodyWidth / 2}
                        y={yTop}
                        width={bodyWidth}
                        height={h}
                        fill={color}
                        fillOpacity={isHovered ? 0.85 : 0.42}
                        rx={1}
                      />
                    );
                  })}

                {/* 株価風: 期間高値・安値ライン & 吹き出し & スイング節目ラベル */}
                {showHighLow && highLowAnnotations.maxIdx >= 0 && highLowAnnotations.minIdx >= 0 && (() => {
                  const maxC = visibleCandles[highLowAnnotations.maxIdx];
                  const minC = visibleCandles[highLowAnnotations.minIdx];
                  if (!maxC || !minC) return null;

                  const maxX = idxToX(highLowAnnotations.maxIdx);
                  const maxY = priceToY(maxC.high);
                  const minX = idxToX(highLowAnnotations.minIdx);
                  const minY = priceToY(minC.low);

                  const maxLabelText = `高値 ${formatVal(maxC.high, effectiveMetric, isRelative)} (${maxC.label})`;
                  const minLabelText = `安値 ${formatVal(minC.low, effectiveMetric, isRelative)} (${minC.label})`;
                  const estWidth = (text: string) => Math.max(76, text.length * 7.2 + 16);
                  const maxW = estWidth(maxLabelText);
                  const minW = estWidth(minLabelText);
                  const boxH = 19;

                  const clampX = (centerX: number, w: number) =>
                    Math.max(LEFT_PADDING + 2, Math.min(LEFT_PADDING + plotWidth - w - 2, centerX - w / 2));

                  const maxExtraStem = showDanMarkers && !isFiltered && maxC.promotions > 0 ? 13 : 0;
                  const minExtraStem = showDanMarkers && !isFiltered && minC.demotions > 0 ? 13 : 0;

                  const maxBoxX = clampX(maxX, maxW);
                  const maxBoxY = Math.max(priceTop + 2, maxY - 11 - maxExtraStem - boxH);
                  const minBoxX = clampX(minX, minW);
                  const minBoxY = Math.min(priceBottom - boxH - 2, minY + 11 + minExtraStem);

                  return (
                    <g style={{ pointerEvents: 'none' }}>
                      {/* 最高値・最安値の水平破線（抵抗線 / 支持線） */}
                      <line
                        x1={LEFT_PADDING}
                        y1={maxY}
                        x2={LEFT_PADDING + plotWidth}
                        y2={maxY}
                        stroke={UP_COLOR}
                        strokeWidth={1}
                        strokeDasharray="3 4"
                        strokeOpacity={0.45}
                      />
                      <line
                        x1={LEFT_PADDING}
                        y1={minY}
                        x2={LEFT_PADDING + plotWidth}
                        y2={minY}
                        stroke={DOWN_COLOR}
                        strokeWidth={1}
                        strokeDasharray="3 4"
                        strokeOpacity={0.45}
                      />

                      {/* スイング高値（副ラベル） */}
                      {highLowAnnotations.swingHighs.map((sIdx) => {
                        const sc = visibleCandles[sIdx];
                        if (!sc) return null;
                        const sx = idxToX(sIdx);
                        const sy = priceToY(sc.high);
                        const txt = formatVal(sc.high, effectiveMetric, isRelative);
                        const sw = Math.max(38, txt.length * 6.8 + 10);
                        const sbx = clampX(sx, sw);
                        const extra = showDanMarkers && !isFiltered && sc.promotions > 0 ? 12 : 0;
                        const sby = Math.max(priceTop + 2, sy - 22 - extra);
                        return (
                          <g key={`sh-${sc.key}`}>
                            <line
                              x1={sx}
                              y1={sy - 1}
                              x2={sx}
                              y2={sby + 15}
                              stroke={UP_COLOR}
                              strokeWidth={1}
                              strokeOpacity={0.7}
                            />
                            <rect
                              x={sbx}
                              y={sby}
                              width={sw}
                              height={15}
                              rx={4}
                              className="fill-white/95 dark:fill-slate-900/95"
                              stroke={UP_COLOR}
                              strokeWidth={1}
                              strokeOpacity={0.75}
                            />
                            <text
                              x={sbx + sw / 2}
                              y={sby + 10.5}
                              textAnchor="middle"
                              fontSize={9.5}
                              fontWeight="bold"
                              fill={UP_COLOR}
                              className="tabular-nums"
                            >
                              {txt}
                            </text>
                          </g>
                        );
                      })}

                      {/* スイング安値（副ラベル） */}
                      {highLowAnnotations.swingLows.map((sIdx) => {
                        const sc = visibleCandles[sIdx];
                        if (!sc) return null;
                        const sx = idxToX(sIdx);
                        const sy = priceToY(sc.low);
                        const txt = formatVal(sc.low, effectiveMetric, isRelative);
                        const sw = Math.max(38, txt.length * 6.8 + 10);
                        const sbx = clampX(sx, sw);
                        const extra = showDanMarkers && !isFiltered && sc.demotions > 0 ? 12 : 0;
                        const sby = Math.min(priceBottom - 17, sy + 7 + extra);
                        return (
                          <g key={`sl-${sc.key}`}>
                            <line
                              x1={sx}
                              y1={sy + 1}
                              x2={sx}
                              y2={sby}
                              stroke={DOWN_COLOR}
                              strokeWidth={1}
                              strokeOpacity={0.7}
                            />
                            <rect
                              x={sbx}
                              y={sby}
                              width={sw}
                              height={15}
                              rx={4}
                              className="fill-white/95 dark:fill-slate-900/95"
                              stroke={DOWN_COLOR}
                              strokeWidth={1}
                              strokeOpacity={0.75}
                            />
                            <text
                              x={sbx + sw / 2}
                              y={sby + 10.5}
                              textAnchor="middle"
                              fontSize={9.5}
                              fontWeight="bold"
                              fill={DOWN_COLOR}
                              className="tabular-nums"
                            >
                              {txt}
                            </text>
                          </g>
                        );
                      })}

                      {/* 最高値コールアウト */}
                      <circle cx={maxX} cy={maxY} r={2.8} fill={UP_COLOR} stroke="#ffffff" strokeWidth={1} />
                      <line
                        x1={maxX}
                        y1={maxY - 2.5}
                        x2={maxX}
                        y2={maxBoxY + boxH}
                        stroke={UP_COLOR}
                        strokeWidth={1.2}
                      />
                      <rect x={maxBoxX} y={maxBoxY} width={maxW} height={boxH} rx={5} fill={UP_COLOR} />
                      <text
                        x={maxBoxX + maxW / 2}
                        y={maxBoxY + 12.8}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight="bold"
                        fill="#ffffff"
                        className="tabular-nums"
                      >
                        {maxLabelText}
                      </text>

                      {/* 最安値コールアウト */}
                      <circle cx={minX} cy={minY} r={2.8} fill={DOWN_COLOR} stroke="#ffffff" strokeWidth={1} />
                      <line
                        x1={minX}
                        y1={minY + 2.5}
                        x2={minX}
                        y2={minBoxY}
                        stroke={DOWN_COLOR}
                        strokeWidth={1.2}
                      />
                      <rect x={minBoxX} y={minBoxY} width={minW} height={boxH} rx={5} fill={DOWN_COLOR} />
                      <text
                        x={minBoxX + minW / 2}
                        y={minBoxY + 12.8}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight="bold"
                        fill="#ffffff"
                        className="tabular-nums"
                      >
                        {minLabelText}
                      </text>
                    </g>
                  );
                })()}

                {/* 最新終値の右軸バッジ */}
                {latestCandle && (
                  <g>
                    <rect
                      x={LEFT_PADDING + plotWidth + 2}
                      y={Math.max(priceTop, Math.min(priceBottom - 18, priceToY(latestCandle.close) - 9))}
                      width={RIGHT_AXIS_WIDTH - 4}
                      height={18}
                      rx={4}
                      fill={latestColor}
                    />
                    <text
                      x={LEFT_PADDING + plotWidth + RIGHT_AXIS_WIDTH / 2}
                      y={Math.max(priceTop + 12.5, Math.min(priceBottom - 5.5, priceToY(latestCandle.close) + 3.5))}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight="bold"
                      fill="#ffffff"
                      className="tabular-nums"
                    >
                      {formatVal(latestCandle.close, effectiveMetric, isRelative)}
                    </text>
                  </g>
                )}

                {/* クロスヘア */}
                {hoverIdxInView !== null && visibleCandles[hoverIdxInView] && (
                  <g style={{ pointerEvents: 'none' }}>
                    <line
                      x1={idxToX(hoverIdxInView)}
                      y1={priceTop}
                      x2={idxToX(hoverIdxInView)}
                      y2={volumeBottom}
                      className="stroke-slate-500 dark:stroke-slate-400"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                    <rect
                      x={Math.max(
                        LEFT_PADDING,
                        Math.min(LEFT_PADDING + plotWidth - 68, idxToX(hoverIdxInView) - 34)
                      )}
                      y={volumeBottom + 4}
                      width={68}
                      height={19}
                      rx={4}
                      className="fill-slate-700 dark:fill-slate-200"
                    />
                    <text
                      x={Math.max(
                        LEFT_PADDING + 34,
                        Math.min(LEFT_PADDING + plotWidth - 34, idxToX(hoverIdxInView))
                      )}
                      y={volumeBottom + 17}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight="bold"
                      className="fill-white dark:fill-slate-900 tabular-nums"
                    >
                      {visibleCandles[hoverIdxInView].label}
                    </text>

                    {hoverY !== null && (
                      <>
                        <line
                          x1={LEFT_PADDING}
                          y1={hoverY}
                          x2={LEFT_PADDING + plotWidth}
                          y2={hoverY}
                          className="stroke-slate-500 dark:stroke-slate-400"
                          strokeWidth={1}
                          strokeDasharray="3 3"
                        />
                        <rect
                          x={LEFT_PADDING + plotWidth + 2}
                          y={Math.max(priceTop, Math.min(priceBottom - 18, hoverY - 9))}
                          width={RIGHT_AXIS_WIDTH - 4}
                          height={18}
                          rx={4}
                          className="fill-slate-700 dark:fill-slate-200"
                        />
                        <text
                          x={LEFT_PADDING + plotWidth + RIGHT_AXIS_WIDTH / 2}
                          y={Math.max(priceTop + 12.5, Math.min(priceBottom - 5.5, hoverY + 3.5))}
                          textAnchor="middle"
                          fontSize={10.5}
                          fontWeight="bold"
                          className="fill-white dark:fill-slate-900 tabular-nums"
                        >
                          {formatVal(yToPrice(hoverY), effectiveMetric, isRelative)}
                        </text>
                      </>
                    )}
                  </g>
                )}
              </svg>
            </div>

            {/* フッター凡例 */}
            <div className="px-4 py-2 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: UP_COLOR }} />
                  陽線（上昇）
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: DOWN_COLOR }} />
                  陰線（下降）
                </span>
                {showSMA && (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-0.5 inline-block" style={{ backgroundColor: SMA_SHORT_COLOR }} />
                      SMA{SMA_SHORT_PERIOD}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-0.5 inline-block" style={{ backgroundColor: SMA_LONG_COLOR }} />
                      SMA{SMA_LONG_PERIOD}
                    </span>
                  </>
                )}
                {showHighLow && (
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3 border-t border-dashed inline-block" style={{ borderColor: UP_COLOR }} />
                    高値 / 安値（節目含む）
                  </span>
                )}
                {showDanMarkers && !isFiltered && (
                  <span className="inline-flex items-center gap-1">
                    <span className="text-emerald-500">▲</span>昇段 / <span className="text-rose-500">▼</span>降段
                  </span>
                )}
              </div>
              <span className="hidden sm:inline">ホイールで拡大縮小 ・ ドラッグで左右スクロール</span>
              <span className="sm:hidden text-[10.5px]">スワイプ移動 ・ ピンチ拡大縮小 ・ タップで詳細</span>
            </div>
            {showDanBg && (danLegendGroups.tokujo.length > 0 || danLegendGroups.phoenix.length > 0) && (
              <div className="px-4 py-1.5 border-t border-slate-200/60 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-900/40 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                {danLegendGroups.tokujo.length > 0 && (
                  <div className="inline-flex flex-wrap items-center gap-2">
                    <span className="font-bold text-teal-700 dark:text-teal-300 text-[10.5px]">特上卓</span>
                    {danLegendGroups.tokujo.map((dan) => {
                      const style = getDanBgStyle('特上卓', dan);
                      return (
                        <span key={`legend-tokujo-${dan}`} className="inline-flex items-center gap-1">
                          <span
                            className="w-2.5 h-2.5 rounded-sm inline-block border"
                            style={{
                              backgroundColor: `${style.accentHex}33`,
                              borderColor: style.accentHex,
                            }}
                          />
                          <span>{dan}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
                {danLegendGroups.phoenix.length > 0 && (
                  <div className="inline-flex flex-wrap items-center gap-2">
                    <span className="font-bold text-purple-700 dark:text-purple-300 text-[10.5px]">鳳凰卓</span>
                    {danLegendGroups.phoenix.map((dan) => {
                      const style = getDanBgStyle('鳳凰卓', dan);
                      return (
                        <span key={`legend-phoenix-${dan}`} className="inline-flex items-center gap-1">
                          <span
                            className="w-2.5 h-2.5 rounded-sm inline-block border"
                            style={{
                              backgroundColor: `${style.accentHex}33`,
                              borderColor: style.accentHex,
                            }}
                          />
                          <span>{dan}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ===== OHLC & 詳細集計テーブル（期間別・対戦数別集計を統合） ===== */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 overflow-hidden bg-white/95 dark:bg-slate-950/70">
            <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-900/70">
              <button
                onClick={() => setShowTable((v) => !v)}
                className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
              >
                <span>
                  {timeframe === 'games' ? `${gamesPerCandle}戦別` : timeframe === 'day' ? '日別' : timeframe === 'week' ? '週別' : '月別'} データ一覧（全{allTableRows.length}件）
                </span>
                {showTable ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
              {showTable && (
                <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-300/60 dark:border-slate-700/60">
                  <button
                    onClick={() => setTableMode('ohlc')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      tableMode === 'ohlc'
                        ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    OHLC
                  </button>
                  <button
                    onClick={() => setTableMode('stats')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      tableMode === 'stats'
                        ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    成績詳細（安定段位）
                  </button>
                </div>
              )}
            </div>
            {showTable && (
              <>
                <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 max-h-[28rem]">
                  {tableMode === 'ohlc' ? (
                    <table className="w-full text-xs text-left whitespace-nowrap">
                      <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="px-3 py-2.5">期間 / 区間</th>
                          <th className="px-3 py-2.5 text-right">始値 (O)</th>
                          <th className="px-3 py-2.5 text-right">高値 (H)</th>
                          <th className="px-3 py-2.5 text-right">安値 (L)</th>
                          <th className="px-3 py-2.5 text-right">終値 (C)</th>
                          <th className="px-3 py-2.5 text-right">変動</th>
                          <th className="px-3 py-2.5 text-right">対局数</th>
                          <th className="px-3 py-2.5 text-center">順位</th>
                          <th className="px-3 py-2.5 text-right">平順</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60 tabular-nums">
                        {tableRows.map((c) => (
                          <tr key={`row-${c.key}`} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors">
                            <td className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                              {c.fullLabel}
                              {c.promotions > 0 && (
                                <span className="ml-1.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">▲昇段</span>
                              )}
                              {c.demotions > 0 && (
                                <span className="ml-1.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">▼降段</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                              {formatVal(c.open, effectiveMetric, isRelative)}
                            </td>
                            <td className="px-3 py-2.5 text-right text-emerald-600 dark:text-emerald-400 font-semibold">
                              {formatVal(c.high, effectiveMetric, isRelative)}
                            </td>
                            <td className="px-3 py-2.5 text-right text-rose-600 dark:text-rose-400 font-semibold">
                              {formatVal(c.low, effectiveMetric, isRelative)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-slate-800 dark:text-slate-100">
                              {formatVal(c.close, effectiveMetric, isRelative)}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-bold ${
                              c.isUp ? 'text-emerald-600 dark:text-emerald-400' : c.isFlat ? 'text-slate-500 dark:text-slate-400' : 'text-rose-600 dark:text-rose-400'
                            }`}>
                              {formatDelta(c.change, effectiveMetric)}
                            </td>
                            <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">{c.count}</td>
                            <td className="px-3 py-2.5 text-center text-slate-600 dark:text-slate-300">{c.ranks.join('-')}</td>
                            <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-200 font-semibold">{c.avgRank.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-xs text-left whitespace-nowrap">
                      <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="px-3 py-2.5">期間 / 区間</th>
                          <th className="px-3 py-2.5 text-right">対局</th>
                          <th className="px-3 py-2.5 text-right text-slate-400 dark:text-slate-500">東/南</th>
                          <th className="px-3 py-2.5 text-right">平順</th>
                          <th className="px-3 py-2.5 text-center">順位</th>
                          <th className="px-3 py-2.5 text-right text-emerald-600 dark:text-emerald-400">トップ率</th>
                          <th className="px-3 py-2.5 text-right text-cyan-600 dark:text-cyan-400">連対率</th>
                          <th className="px-3 py-2.5 text-right text-rose-600 dark:text-rose-400">ラス率</th>
                          <th className="px-3 py-2.5 text-right text-indigo-600 dark:text-indigo-400">安定段位</th>
                          <th className="px-3 py-2.5 text-right">獲得Pt</th>
                          <th className="px-3 py-2.5 text-right text-purple-600 dark:text-purple-400">R変動</th>
                          <th className="px-3 py-2.5 text-right">平均Pt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60 tabular-nums">
                        {tableRows.map((c) => {
                          const topRate = c.count > 0 ? (c.ranks[0] / c.count) * 100 : 0;
                          const rentaiRate = c.count > 0 ? ((c.ranks[0] + c.ranks[1]) / c.count) * 100 : 0;
                          const lastRate = c.count > 0 ? (c.ranks[3] / c.count) * 100 : 0;
                          const avgPt = c.count > 0 ? c.totalDelta / c.count : 0;
                          const totalRatingDelta = Math.round(c.totalRatingDelta);
                          return (
                            <tr key={`stat-${c.key}`} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors">
                              <td className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-200">{c.fullLabel}</td>
                              <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-slate-200">{c.count}</td>
                              <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">{c.eastCount}/{c.southCount}</td>
                              <td className="px-3 py-2.5 text-right font-bold text-slate-800 dark:text-slate-100">{c.avgRank.toFixed(2)}</td>
                              <td className="px-3 py-2.5 text-center text-slate-600 dark:text-slate-300">{c.ranks.join('-')}</td>
                              <td className="px-3 py-2.5 text-right text-emerald-600 dark:text-emerald-400">{topRate.toFixed(1)}%</td>
                              <td className="px-3 py-2.5 text-right text-cyan-600 dark:text-cyan-400">{rentaiRate.toFixed(1)}%</td>
                              <td className="px-3 py-2.5 text-right text-rose-600 dark:text-rose-400">{lastRate.toFixed(1)}%</td>
                              <td className="px-3 py-2.5 text-right font-bold text-indigo-600 dark:text-indigo-400">{c.stableDan}</td>
                              <td className={`px-3 py-2.5 text-right font-bold ${c.totalDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                {c.totalDelta > 0 ? `+${c.totalDelta}` : c.totalDelta}
                              </td>
                              <td className={`px-3 py-2.5 text-right font-bold ${totalRatingDelta >= 0 ? 'text-purple-600 dark:text-purple-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                {totalRatingDelta > 0 ? `+${totalRatingDelta}` : totalRatingDelta}
                              </td>
                              <td className={`px-3 py-2.5 text-right font-bold ${avgPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                {avgPt > 0 ? `+${avgPt.toFixed(1)}` : avgPt.toFixed(1)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
                {totalTablePages > 1 && (
                  <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="tabular-nums">
                      {safeTablePage} / {totalTablePages} ページ
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setTablePage(1)}
                        disabled={safeTablePage === 1}
                        className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                        aria-label="最初のページ"
                      >
                        <ChevronsLeft size={14} />
                      </button>
                      <button
                        onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                        disabled={safeTablePage === 1}
                        className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                        aria-label="前のページ"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        onClick={() => setTablePage((p) => Math.min(totalTablePages, p + 1))}
                        disabled={safeTablePage === totalTablePages}
                        className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                        aria-label="次のページ"
                      >
                        <ChevronRight size={14} />
                      </button>
                      <button
                        onClick={() => setTablePage(totalTablePages)}
                        disabled={safeTablePage === totalTablePages}
                        className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                        aria-label="最後のページ"
                      >
                        <ChevronsRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
});

export default CandlestickChart;
