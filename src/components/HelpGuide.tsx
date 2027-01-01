import React, { useState } from 'react';
import {
  ArrowRight,
  Send,
  UserSearch,
  FileJson,
  Clipboard,
  Database,
  BarChart3,
  CandlestickChart as CandlestickChartIcon,
  List,
  CalendarRange,
  Trophy,
  Settings,
  ShieldCheck,
  Pencil,
  Info,
  ChevronDown,
  ChevronUp,
  Activity,
  Calculator,
  BookOpen,
  Target,
} from 'lucide-react';
import { rankPointTable, danOrder, danConfig } from '../utils/calculator';

const FLOW_STEPS = [
  {
    step: 'STEP 1',
    title: '成績を入力',
    icon: <Send size={18} />,
    accent: 'text-indigo-600 dark:text-indigo-400',
    iconBg: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400',
    desc: 'のどっち貼付（初期設定不要・おすすめ）、上部フォームの手入力、名前入力の差分取得、JSON取込の4方法に対応。',
  },
  {
    step: 'STEP 2',
    title: '保存・自動計算',
    icon: <Database size={18} />,
    accent: 'text-cyan-600 dark:text-cyan-400',
    iconBg: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400',
    desc: 'ブラウザ内（IndexedDB）へローカル保存。のどっちログはログ内の段位・Pt・Rをそのまま起点に、手入力は直前値（または初期設定）から自動計算。',
  },
  {
    step: 'STEP 3',
    title: '分析・振り返り',
    icon: <BarChart3 size={18} />,
    accent: 'text-emerald-600 dark:text-emerald-400',
    iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    desc: '基本集計・ロウソク足チャート・曜日別集計・記録室・上部コンディション帯へリアルタイムに反映。',
  },
];

const INPUT_METHODS = [
  {
    title: '① テキスト貼り付け（のどっち・最もおすすめ）',
    badge: 'GitHub Pages単体OK・初期設定不要',
    badgeClass: 'bg-emerald-600 text-white',
    icon: <Clipboard size={16} className="text-emerald-600 dark:text-emerald-400" />,
    points: [
      'GitHub Pages 上で利用する場合に最も手軽でおすすめの方法です。非公式の天鳳ログ検索サイト「のどっち」（https://nodocchi.moe/tenhoulog）の対局一覧をコピー＆ペーストして取り込めます（Node.js 不要）。',
      '初期設定は不要です。ログ内の「開始段位・開始Pt・対局前R」をそのまま使用し、初期設定を無視して計算するため、何もない状態から貼っても実際のポイントとズレません。',
      '手順: ① のどっちで自分の天鳳IDを検索 → ② 対局一覧の行をコピー → ③「対局履歴 → ログをインポート → のどっち貼付」へ貼り付け → ④ 解析・重複確認して登録（その後に手入力した分は、ログの最新値から自動計算で続きます）。',
      '特上卓・鳳凰卓の4人戦が対象です（一般卓・上級卓・三麻は自動スキップ）。R表記がない行のみ「仮レート増減設定」で補完されます。',
    ],
  },
  {
    title: '② 上部フォームで手入力',
    badge: '毎日の追記・自動計算',
    badgeClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    icon: <Send size={16} className="text-indigo-600 dark:text-indigo-400" />,
    points: [
      '「鳳凰 / 特上」「東南 / 東風」は前回の選択を自動記憶するため、通常は 順位 → 対局後R → 登録 の3操作で完了します（6段以下では鳳凰卓は選択できず、自動的に特上卓になります）。',
      '手入力の対局は直前の段位・Pt・Rから自動計算されます（ログを一切貼らず手入力のみで始める場合のみ、「初期設定」に起点の段位・Pt・Rを入力してください）。',
      '対局後Rを入力すると直近Rとの変動（+4.5 / -6.0 等）が横にプレビュー表示されます。日時は現在時刻に自動追従します。',
    ],
  },
  {
    title: '③ 名前で差分登録（鳳凰卓）',
    badge: 'npm run dev 専用',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    icon: <UserSearch size={16} className="text-amber-600 dark:text-amber-400" />,
    points: [
      '「対局履歴 → ログをインポート → 名前で差分登録」で天鳳プレイヤー名（完全一致）を入力し、ボタンを押すだけで差分を取得します。',
      '同時1接続・クールダウン30分・2.5秒間隔・ETag/サイズ差分スキップで低負荷動作し、牌譜（.mjlog）本体は取得しません。',
      '公開ログには段位・Pt・対局後Rが含まれないため、手入力と同様に直前値と「仮レート増減設定」から自動計算されます。',
    ],
  },
  {
    title: '④ JSONファイル読込（鳳凰卓）',
    badge: 'PC側Node.js必須',
    badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
    icon: <FileJson size={16} className="text-cyan-600 dark:text-cyan-400" />,
    points: [
      '「読み込み処理」自体はブラウザ完結で GitHub Pages 上でも動きますが、JSONを生成するスクリプト（npm run fetch:tenhou -- --player あなたのID）は手元PC（リポジトリ＋Node.js）での実行が必須です。',
      'Node.js 環境がない場合は、①（のどっち貼付）をご利用ください。',
    ],
  },
];

const SCREEN_GUIDES = [
  {
    icon: <Activity size={16} className="text-amber-600 dark:text-amber-400" />,
    name: '上部ステータス＆コンディション帯',
    role: '現在地と直近の波を常時確認',
    detail:
      '最新の段位・Pt・Rに加え、現在の連続記録（3連続トップ/ラス・6連続連対/逆連対・15戦ラスなし/トップなし）と、直近10・50・100戦の平均順位・トップ率・ラス率を表示します。',
  },
  {
    icon: <List size={16} className="text-indigo-600 dark:text-indigo-400" />,
    name: '対局履歴',
    role: '1戦ごとの確認・修正・インポート',
    detail:
      '卓・順位・期間（開始日〜終了日／今月・先月・直近30日・今年）・段位で絞り込み＆CSV出力が可能。スマホ向けのカード表示と表表示を切り替えられ、各行・カードの鉛筆ボタンから「日時・卓・順位・R」をインライン編集、ゴミ箱ボタンで削除できます。変更は全タブへ即時再計算されます。',
  },
  {
    icon: <BarChart3 size={16} className="text-emerald-600 dark:text-emerald-400" />,
    name: '基本集計',
    role: '総合力と水準チェック',
    detail:
      '安定段位・平均順位（2.50基準ゲージ）・獲得Pt・R変動の4大KPIに加え、着順ドーナツ、25%基準線付きの1〜4位バー、連対率/ラス回避率ゲージ、直近20戦フォーム帯、卓・ルール別比較カード、段位別比較テーブルを確認できます。期間（日付範囲）・段位別フィルターや絞り込み結果のCSV出力にも対応しています。',
  },
  {
    icon: <CandlestickChartIcon size={16} className="text-cyan-600 dark:text-cyan-400" />,
    name: 'ロウソク足チャート',
    role: '推移トレンドと期間・対戦数別集計',
    detail:
      'R / 累積Pt（段位リセットなし）/ 段位Pt を切り替え、日足・週足・月足・N戦足で表示。移動平均（SMA5/20）・対局数バー・昇降段マーカー・ホイール/ピンチ拡大縮小・ドラッグ/スワイプ移動・タップ詳細表示・簡易サマリー切替に対応。下部の表で「OHLC」と「成績詳細（安定段位・東/南・率）」を切り替えられます。',
  },
  {
    icon: <CalendarRange size={16} className="text-purple-600 dark:text-purple-400" />,
    name: '曜日・時間・打数（傾向分析）',
    role: '曜日・時間帯・1日の打数・セッション傾向',
    detail:
      '「曜日別」「時間帯別（24時間グラフ・6時間帯・曜日×時間帯ヒートマップ）」「1日の打数・セッション（何戦目か・打ちすぎ日・ラス後ティルト分析・直近セッション一覧）」を切り替え可能。全卓/鳳凰/特上・ルール・期間での絞り込みや、4:00区切り・休憩判定間隔の調整にも対応しています。',
  },
  {
    icon: <Trophy size={16} className="text-amber-600 dark:text-amber-400" />,
    name: '記録室',
    role: '卓別の最高/最低記録と連続記録',
    detail:
      '鳳凰卓と特上卓を完全に分けて計算します。上部の2枚カードをクリックすると、選択した卓の連続記録・マイルストーン（最高/最低R・段位PT）・日/週/月別ランキングに切り替わります。',
  },
  {
    icon: <Target size={16} className="text-indigo-600 dark:text-indigo-400" />,
    name: '昇段試算（シミュレーター／目標トラッカー）',
    role: '昇降段の確率・均衡ライン・目標管理',
    detail:
      '現在Ptから昇段・降段までの残りPtや連続回数、期待Pt/戦、EV=0の均衡ライン（許容ラス率・必要トップ率）を表示。東風（1.0倍）と東南（1.5倍）の配点重み・それぞれの着順分布と打数比率を考慮した「東風＋東南」混合試算と安定段位にも対応。目標管理・マルコフ連鎖確率グラフ・対局履歴に沿った昇降段確率の時系列推移グラフ（1戦ごと／日ごと）・着順シナリオ電卓・段位別ロードマップを確認できます（上部Pointsバーのクリックでも移動できます）。',
  },
  {
    icon: <Settings size={16} className="text-slate-600 dark:text-slate-300" />,
    name: '初期設定・バックアップ',
    role: '計算の起点・仮R設定・JSONバックアップ/復元',
    detail:
      '手入力用の「初期段位・初期Pt・初期R」と仮レート増減設定に加え、全対局・設定・目標トラッカー・恒久スキップ記録を丸ごと書き出し／復元できるJSONバックアップ（完全復元・差分追加）とDB全削除を行えます。',
  },
];

const HelpGuide = React.memo(function HelpGuide() {
  const [showPtTable, setShowPtTable] = useState(false);
  return (
    <div className="space-y-6">
      {/* ===== ① 全体フロー（入力 → 自動計算 → 出力） ===== */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <BookOpen size={14} className="text-indigo-500 dark:text-indigo-400" />
          全体の流れ（入力 → 計算 → 出力）
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
          {FLOW_STEPS.map((item, idx) => (
            <div key={item.step} className="relative flex items-stretch gap-2">
              <div className="flex-1 rounded-2xl p-4 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className={`text-[10.5px] font-extrabold tracking-widest ${item.accent}`}>
                    {item.step}
                  </span>
                  <div className={`p-2 rounded-xl ${item.iconBg}`}>{item.icon}</div>
                </div>
                <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{item.title}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
              </div>
              {idx < FLOW_STEPS.length - 1 && (
                <div className="hidden md:flex items-center text-slate-400 dark:text-slate-500 shrink-0">
                  <ArrowRight size={16} />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ===== ② 入力方法ガイド ===== */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <Send size={14} className="text-emerald-500 dark:text-emerald-400" />
          成績の入力方法
        </h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {INPUT_METHODS.map((m) => (
            <div
              key={m.title}
              className="rounded-2xl p-4 bg-white/95 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/70 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {m.icon}
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{m.title}</h4>
                </div>
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${m.badgeClass}`}>
                  {m.badge}
                </span>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
                {m.points.map((pt, i) => {
                  const url = 'https://nodocchi.moe/tenhoulog';
                  if (pt.includes(url)) {
                    const [before, after] = pt.split(url);
                    return (
                      <li key={i}>
                        {before}
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-indigo-600 dark:text-indigo-400 underline underline-offset-2 font-semibold break-all"
                        >
                          {url}
                        </a>
                        {after}
                      </li>
                    );
                  }
                  return <li key={i}>{pt}</li>;
                })}
              </ul>
            </div>
          ))}
        </div>

        {/* 重複防止 & 修正の案内 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl p-3.5 bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/20 flex items-start gap-2.5 text-xs text-indigo-800 dark:text-indigo-200">
            <ShieldCheck size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-extrabold">重複チェック & 恒久スキップ</div>
              <p className="leading-relaxed text-indigo-700/90 dark:text-indigo-300/90">
                インポート時は「対局ID／日時完全一致」に加え、同じ卓・ルール・順位で日時が近い手入力データ（既定 <strong>±60分以内</strong>）を<strong>重複候補</strong>として初期OFFにします。未チェックのまま登録・スキップした対局は保存され、次回以降は再登録されません。
              </p>
            </div>
          </div>

          <div className="rounded-xl p-3.5 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
            <Pencil size={16} className="text-cyan-600 dark:text-cyan-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-extrabold">仮Rや誤入力の修正</div>
              <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                対局履歴タブの各行にある鉛筆ボタンから、<strong>日時・卓・順位・R</strong> をまとめて編集できます（Enter保存 / Esc取消）。編集や削除を行うと、全画面の段位・Pt・チャートが自動で再計算されます。
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ===== ③ 出力・画面別ガイド ===== */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <BarChart3 size={14} className="text-cyan-500 dark:text-cyan-400" />
          出力・各画面の見方
        </h3>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 divide-y divide-slate-200/70 dark:divide-slate-800/60">
          {SCREEN_GUIDES.map((g) => (
            <div key={g.name} className="p-3.5 md:p-4 flex flex-col sm:flex-row sm:items-start gap-2.5 sm:gap-4">
              <div className="flex items-center gap-2 sm:w-56 shrink-0">
                <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 shrink-0">
                  {g.icon}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">{g.name}</div>
                  <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">{g.role}</div>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex-1">
                {g.detail}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* ===== ④ 計算ロジック・判定閾値 ===== */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <Calculator size={14} className="text-purple-500 dark:text-purple-400" />
          計算ロジックと判定基準
        </h3>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-xl p-4 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 space-y-2 text-xs">
            <h4 className="font-extrabold text-slate-800 dark:text-slate-100">安定段位・段位進行</h4>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
              <li>
                <strong>安定段位</strong> = （1位得点 + 2位得点 − 2 × 4位回数）÷ 4位回数
                <br />
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  鳳凰卓: 1位+6 / 2位+3 ・ 特上卓: 1位+5 / 2位+2（東風・東南混合時は 東風1.0倍 / 東南1.5倍 の配点重みで算出）
                </span>
              </li>
              <li>
                <strong>昇段 / 降段</strong>: 各段位の昇段Ptに到達すると次段位の初期Ptへ、0Pt未満で前段位の初期Ptへ自動移行します（4段0Pt・10段上限で停止）。
              </li>
              <li>
                <strong>累積Pt（ロウソク足）</strong>: 昇段・降段リセットを無視し、各対局の ±Pt を単純積算した推移です。
              </li>
            </ul>
          </div>

          <div className="rounded-xl p-4 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 space-y-2 text-xs">
            <h4 className="font-extrabold text-slate-800 dark:text-slate-100">コンディション帯の判定閾値</h4>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              <span>連続トップ / ラス: <strong>3連続以上</strong></span>
              <span>連続連対 / 逆連対: <strong>6連続以上</strong></span>
              <span>ラスなし / トップなし: <strong>15戦以上</strong></span>
              <span>直近10戦: <strong>2.00 / 3.00</strong>・50%</span>
              <span>直近50戦: <strong>2.28 / 2.72</strong>・34%</span>
              <span>直近100戦: <strong>2.34 / 2.66</strong>・32%</span>
            </div>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
              ※ 直近N戦は「平均順位（好調/不調）」または「トップ率/ラス率」の超過時に強調表示されます。
            </p>
          </div>
        </div>

        {/* 折りたたみ: 段位ポイント配分表（calculator.tsから動的参照） */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPtTable((v) => !v)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
          >
            <span>段位ポイント配分表（特上卓・鳳凰卓 / 4段〜10段）</span>
            {showPtTable ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {showPtTable && (
            <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-center whitespace-nowrap tabular-nums">
                <thead className="bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-3 py-2 text-left">段位</th>
                    <th className="px-3 py-2">初期 / 昇段</th>
                    <th className="px-3 py-2">特上 東風 (1/2/3/4)</th>
                    <th className="px-3 py-2">特上 東南 (1/2/3/4)</th>
                    <th className="px-3 py-2">鳳凰 東風 (1/2/3/4)</th>
                    <th className="px-3 py-2">鳳凰 東南 (1/2/3/4)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                  {danOrder.map((dan) => {
                    const cfg = danConfig[dan];
                    const fmt = (arr?: number[]) =>
                      arr ? arr.map((v) => (v > 0 ? `+${v}` : String(v))).join(' / ') : '-';
                    return (
                      <tr key={dan} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                        <td className="px-3 py-2 text-left font-bold text-indigo-600 dark:text-indigo-300">{dan}</td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          {cfg.initial} / {cfg.promotion}
                        </td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-200">
                          {fmt(rankPointTable['特上卓']['東風'][dan])}
                        </td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-200">
                          {fmt(rankPointTable['特上卓']['東南'][dan])}
                        </td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-200">
                          {fmt(rankPointTable['鳳凰卓']['東風'][dan])}
                        </td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-200">
                          {fmt(rankPointTable['鳳凰卓']['東南'][dan])}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ===== ⑤ データ保存・注意事項 ===== */}
      <div className="rounded-xl p-3.5 bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
        <Info size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-extrabold">データ保存と注意事項</div>
          <p className="leading-relaxed text-amber-800/90 dark:text-amber-200/90">
            すべての対局データはお使いのブラウザ内（<strong>IndexedDB</strong>）に保存され、外部サーバーへ送信されません。ブラウザの「閲覧データ・サイトデータの削除」を行うと記録が消去されるため、「初期設定」タブの <strong>JSONバックアップ保存</strong> で定期的に控えを取ることをおすすめします。なお、テーマ・目標トラッカー・前回選択した卓／ルール・プレイヤー名・恒久スキップ記録は <strong>localStorage</strong> に保存されます。また、ページ表示時に Google Fonts およびアクセス解析用の Google Analytics（<code className="font-mono">gtag.js</code>）を読み込みます。
          </p>
        </div>
      </div>
    </div>
  );
});

export default HelpGuide;
