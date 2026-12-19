export type Rank = 1 | 2 | 3 | 4;
export type Rule = "東風" | "東南";
export type Room = "特上卓" | "鳳凰卓";
export type Dan = 
  | "4段" | "5段" | "6段" | "7段"
  | "8段" | "9段" | "10段";
export type AiEvaluation = "S+" | "S" | "S-" | "A" | "B" | "C" | "D";
export const AI_EVALUATION_OPTIONS: AiEvaluation[] = ["S+", "S", "S-", "A", "B", "C", "D"];

export type GameRecord = {
  id?: number; 
  date: string; 
  rank: Rank;
  finalScore: number; // 使用する方針に変更可能だが現状はUI入力のみ
  rule: Rule;
  room: Room;
  startDan: Dan; // その対局のゲーム開始時の段位と認識するが処理で上書きされる
  startPoint?: number; // ログ由来: その対局開始時のポイント（設定時は初期設定を無視）
  ratingBefore?: number; // ログ由来: その対局前のレーティング
  rating: number; 
  logId?: string; // 公開ログの対局ID（重複判定用）
  aiEvaluation?: AiEvaluation; // AIによる対局評価
  aiScore?: number; // AIによる100点満点の評価
  memo?: string; // メモ

  // 計算によって追加されるフィールド
  gameIndex?: number;
  delta?: number;
  danAfter?: Dan;
  pointAfter?: number;
  ratingAfter?: number;
  ratingDelta?: number;
};

export type Settings = {
  id?: number; 
  currentDan: Dan;
  currentPoint: number;
  currentRating: number;
  ratingDeltas?: {
    1: number;
    2: number;
    3: number;
    4: number;
  };
};
