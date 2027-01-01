import { Dan, GameRecord } from '../types';
import { danOrder } from './calculator';

export type DanFilter = '全段位' | Dan;
export type PeriodPreset = 'thisMonth' | 'lastMonth' | 'last30Days' | 'thisYear';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function extractDateYmd(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return formatLocalYmd(d);
}

export function extractTimeHm(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const m = /[T\s](\d{2}:\d{2})/.exec(raw.trim());
  return m ? m[1] : '';
}

export function getPeriodPresetRange(
  preset: PeriodPreset,
  now = new Date()
): { from: string; to: string } {
  const y = now.getFullYear();
  const m = now.getMonth(); // 0..11
  const today = formatLocalYmd(now);

  if (preset === 'thisMonth') {
    return {
      from: `${y}-${pad2(m + 1)}-01`,
      to: today,
    };
  }

  if (preset === 'lastMonth') {
    const start = new Date(y, m - 1, 1);
    const end = new Date(y, m, 0);
    return {
      from: formatLocalYmd(start),
      to: formatLocalYmd(end),
    };
  }

  if (preset === 'last30Days') {
    const start = new Date(y, m, now.getDate() - 29);
    return {
      from: formatLocalYmd(start),
      to: today,
    };
  }

  // thisYear
  return {
    from: `${y}-01-01`,
    to: today,
  };
}

export function getAvailableDans(records: GameRecord[]): Dan[] {
  const set = new Set<Dan>();
  for (let i = 0; i < records.length; i++) {
    const d = records[i].startDan;
    if (d) set.add(d);
  }
  return danOrder.filter((d) => set.has(d));
}

export function isDateRangeInverted(dateFrom: string, dateTo: string): boolean {
  return Boolean(dateFrom && dateTo && dateFrom > dateTo);
}

export function filterRecordsByPeriodAndDan(
  records: GameRecord[],
  options: {
    dateFrom?: string;
    dateTo?: string;
    danFilter?: DanFilter;
  }
): GameRecord[] {
  const { dateFrom = '', dateTo = '', danFilter = '全段位' } = options;
  if (!dateFrom && !dateTo && danFilter === '全段位') {
    return records;
  }
  if (isDateRangeInverted(dateFrom, dateTo)) {
    return [];
  }

  return records.filter((r) => {
    if (danFilter !== '全段位' && r.startDan !== danFilter) return false;
    if (dateFrom || dateTo) {
      const ymd = extractDateYmd(r.date);
      if (!ymd) return false;
      if (dateFrom && ymd < dateFrom) return false;
      if (dateTo && ymd > dateTo) return false;
    }
    return true;
  });
}

/**
 * RFC 4180 準拠の CSV セルエスケープ。
 * guardFormula=true の場合、スプレッドシート数式インジェクション防止のため先頭記号を無害化する。
 */
export function escapeCsvCell(
  value: string | number | null | undefined,
  options?: { guardFormula?: boolean }
): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (options?.guardFormula && /^(?:[\s\t\r\n]*[=+\-@]|[\t\r])/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const CSV_HEADERS = [
  'No',
  '日時',
  '日付',
  '時刻',
  '卓',
  'ルール',
  '順位',
  '対局前段位',
  '対局前Pt',
  '変動Pt',
  '対局後段位',
  '対局後Pt',
  '対局前R',
  '対局後R',
  'R変動',
  '素点',
  'AI評価',
  'AIスコア',
  'メモ',
  '牌譜ID',
] as const;

export function buildGamesCsv(records: GameRecord[]): string {
  const lines: string[] = [CSV_HEADERS.map((h) => escapeCsvCell(h)).join(',')];

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const ymd = extractDateYmd(r.date) ?? '';
    const hm = extractTimeHm(r.date);
    const formattedDateTime = ymd ? (hm ? `${ymd} ${hm}` : ymd) : r.date;

    const row = [
      escapeCsvCell(r.gameIndex ?? i + 1),
      escapeCsvCell(formattedDateTime, { guardFormula: true }),
      escapeCsvCell(ymd),
      escapeCsvCell(hm),
      escapeCsvCell(r.room),
      escapeCsvCell(r.rule),
      escapeCsvCell(r.rank),
      escapeCsvCell(r.startDan),
      escapeCsvCell(r.startPoint !== undefined && Number.isFinite(r.startPoint) ? r.startPoint : ''),
      escapeCsvCell(r.delta ?? ''),
      escapeCsvCell(r.danAfter ?? ''),
      escapeCsvCell(r.pointAfter ?? ''),
      escapeCsvCell(
        r.ratingBefore !== undefined && Number.isFinite(r.ratingBefore)
          ? Math.round(r.ratingBefore)
          : ''
      ),
      escapeCsvCell(Math.round(r.ratingAfter ?? r.rating)),
      escapeCsvCell(r.ratingDelta !== undefined ? Math.round(r.ratingDelta) : ''),
      escapeCsvCell(r.finalScore ? r.finalScore : ''),
      escapeCsvCell(r.aiEvaluation ?? ''),
      escapeCsvCell(r.aiScore !== undefined && Number.isFinite(r.aiScore) ? r.aiScore : ''),
      escapeCsvCell(r.memo ?? '', { guardFormula: true }),
      escapeCsvCell(r.logId ?? '', { guardFormula: true }),
    ];

    lines.push(row.join(','));
  }

  // Excel で文字化けしないよう UTF-8 BOM + CRLF で出力
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function formatCsvFilename(filtered = false, now = new Date()): string {
  const y = now.getFullYear();
  const m = pad2(now.getMonth() + 1);
  const d = pad2(now.getDate());
  const hh = pad2(now.getHours());
  const mm = pad2(now.getMinutes());
  return filtered
    ? `tenhou-records-filtered-${y}${m}${d}-${hh}${mm}.csv`
    : `tenhou-records-${y}${m}${d}-${hh}${mm}.csv`;
}

export function downloadGamesCsv(
  records: GameRecord[],
  options?: { filtered?: boolean }
): string {
  const csv = buildGamesCsv(records);
  const filename = formatCsvFilename(Boolean(options?.filtered));
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}