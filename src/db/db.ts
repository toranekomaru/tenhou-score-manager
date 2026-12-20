import Dexie, { type EntityTable } from 'dexie';
import { GameRecord, Settings } from '../types';

export const db = new Dexie('TenhouManagerDB') as Dexie & {
  gameRecords: EntityTable<GameRecord, 'id'>;
  settings: EntityTable<Settings, 'id'>;
};

db.version(1).stores({
  gameRecords: '++id, date, startDan, room, rule',
  settings: 'id'
});

db.version(2).stores({
  gameRecords: '++id, date, startDan, room, rule, aiEvaluation',
  settings: 'id'
});

// 既存ユーザーの IndexedDB マイグレーション互換性維持のため v3 定義を保持
db.version(3).stores({
  gameRecords: '++id, date, startDan, room, rule, aiEvaluation',
  settings: 'id'
});

db.version(4).stores({
  gameRecords: '++id, date, startDan, room, rule, aiEvaluation, aiScore',
  settings: 'id'
});

export async function initializeSettings() {
  const existing = await db.settings.get(1);
  if (!existing) {
    await db.settings.add({
      id: 1,
      currentDan: "4段",
      currentPoint: 800,
      currentRating: 1800,
      ratingDeltas: {
        1: 6,
        2: 2,
        3: -2,
        4: -6
      }
    });
  } else if (!existing.ratingDeltas) {
    await db.settings.update(1, {
      ratingDeltas: {
        1: 6,
        2: 2,
        3: -2,
        4: -6
      }
    });
  }
}
