import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export interface ProgressRecord {
  attempts: number;
  correct: number;
  wrong: number;
  lastAt: number;
  streak: number;
}

/** 单次作答的留痕：数组最新一条在前，只留最近 20 次 */
export interface AnswerRecord {
  answer: string[];
  correct: boolean;
  at: number;
  sessionTitle: string;
}

export interface SessionState {
  id: string;
  unitIds: string[];
  chapterIds: string[];
  mode: "quiz" | "recite";
  title: string;
  questionIds: string[];
  index: number;
  answers: Record<string, string[]>;
  revealed: Record<string, boolean>;
  results: Record<string, boolean>;
  startedAt: number;
}

export interface Profile {
  name: string;
  examDate: string;
  dailyGoal: number;
  fontScale: "100" | "115" | "130";
  reduceMotion: boolean;
}

interface AppState {
  profile: Profile;
  /** 每题的作答历史，用于重做时留痕；不受「清除答题记录」以外的操作影响 */
  answerLog: Record<string, AnswerRecord[]>;
  progress: Record<string, ProgressRecord>;
  wrongBook: Record<string, { count: number; lastAt: number; resolved: boolean }>;
  favorites: string[];
  notes: Record<string, { text: string; updatedAt: number }>;
  /** 专题背题的两态自评：known 记住了 / review 再看一遍（只记状态，不做间隔重复调度） */
  recite: Record<string, "known" | "review">;
  sessions: SessionState[];
  current: SessionState | null;
  /** 题库版本，确认后重置本地数据 */
  dataVersion: string;
  /** 旧题号迁移是否已跑过（Office 拆板块后用 legacy.json 换一次 id） */
  legacyMerged: boolean;

  setProfile: (p: Partial<Profile>) => void;
  /** 追加一次作答留痕 */
  logAnswer: (qid: string, answer: string[], correct: boolean, sessionTitle: string) => void;
  recordAnswer: (qid: string, correct: boolean) => void;
  addWrong: (qid: string) => void;
  removeWrong: (qid: string) => void;
  /** 申诉：把刚判错的一次改正（填空题参考答案来自扫描件，可能有 OCR 误差） */
  amendAnswer: (qid: string) => void;
  toggleFavorite: (qid: string) => void;
  saveNote: (qid: string, text: string) => void;
  /** 背题自评；传 null 表示清掉这条记录 */
  markRecite: (qid: string, state: "known" | "review" | null) => void;
  removeNote: (qid: string) => void;
  startSession: (s: SessionState) => void;
  updateSession: (patch: Partial<SessionState>) => void;
  endSession: () => void;
  clearSession: () => void;
  /** 只清作答明细、累计正确率与错题本；笔记、收藏、背诵自评保留 */
  clearAnswerRecords: () => void;
  resetAll: () => void;
  /** 按「旧 id -> 新 id」把本地记录搬到新题号上，只跑一次 */
  migrateIds: (map: Record<string, string>) => void;
  markLegacyMerged: () => void;
}

const storage = createJSONStorage(() => {
  if (typeof window === "undefined") {
    return {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    } as unknown as Storage;
  }
  return window.localStorage;
});

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      profile: {
        name: "同学",
        examDate: "",
        dailyGoal: 30,
        fontScale: "100",
        reduceMotion: false,
      },
      answerLog: {},
      progress: {},
      wrongBook: {},
      favorites: [],
      notes: {},
      recite: {},
      sessions: [],
      current: null,
      dataVersion: "",
      legacyMerged: false,

      setProfile: (p) => set((s) => ({ profile: { ...s.profile, ...p } })),

      logAnswer: (qid, answer, correct, sessionTitle) =>
        set((s) => ({
          answerLog: {
            ...s.answerLog,
            [qid]: [
              { answer: [...answer], correct, at: Date.now(), sessionTitle },
              ...(s.answerLog[qid] ?? []),
            ].slice(0, 20),
          },
        })),

      recordAnswer: (qid, correct) =>
        set((s) => {
          const prev = s.progress[qid] ?? {
            attempts: 0,
            correct: 0,
            wrong: 0,
            lastAt: 0,
            streak: 0,
          };
          const next: ProgressRecord = {
            attempts: prev.attempts + 1,
            correct: prev.correct + (correct ? 1 : 0),
            wrong: prev.wrong + (correct ? 0 : 1),
            lastAt: Date.now(),
            streak: correct ? prev.streak + 1 : 0,
          };
          return { progress: { ...s.progress, [qid]: next } };
        }),

      addWrong: (qid) =>
        set((s) => {
          const prev = s.wrongBook[qid];
          return {
            wrongBook: {
              ...s.wrongBook,
              [qid]: {
                count: (prev?.count ?? 0) + 1,
                lastAt: Date.now(),
                resolved: false,
              },
            },
          };
        }),

      removeWrong: (qid) =>
        set((s) => {
          const next = { ...s.wrongBook };
          delete next[qid];
          return { wrongBook: next };
        }),

      amendAnswer: (qid) =>
        set((s) => {
          const prev = s.progress[qid];
          const progress =
            prev && prev.wrong > 0
              ? {
                  ...s.progress,
                  [qid]: {
                    ...prev,
                    wrong: prev.wrong - 1,
                    correct: prev.correct + 1,
                    streak: prev.streak + 1,
                  },
                }
              : s.progress;
          const wrongBook = { ...s.wrongBook };
          delete wrongBook[qid];
          const history = s.answerLog[qid];
          const answerLog =
            history?.length && !history[0].correct
              ? {
                  ...s.answerLog,
                  [qid]: [{ ...history[0], correct: true }, ...history.slice(1)],
                }
              : s.answerLog;
          return { progress, wrongBook, answerLog };
        }),

      toggleFavorite: (qid) =>
        set((s) => ({
          favorites: s.favorites.includes(qid)
            ? s.favorites.filter((x) => x !== qid)
            : [...s.favorites, qid],
        })),

      markRecite: (qid, state) =>
        set((s) => {
          const recite = { ...s.recite };
          if (state) recite[qid] = state;
          else delete recite[qid];
          return { recite };
        }),

      saveNote: (qid, text) =>
        set((s) => {
          const notes = { ...s.notes };
          if (!text.trim()) delete notes[qid];
          else notes[qid] = { text, updatedAt: Date.now() };
          return { notes };
        }),

      removeNote: (qid) =>
        set((s) => {
          const notes = { ...s.notes };
          delete notes[qid];
          return { notes };
        }),

      startSession: (s) => set(() => ({ current: s })),

      updateSession: (patch) =>
        set((s) => (s.current ? { current: { ...s.current, ...patch } } : s)),

      endSession: () =>
        set((s) => {
          if (!s.current) return s;
          const sessions = [s.current, ...s.sessions.filter((x) => x.id !== s.current!.id)].slice(0, 50);
          return { current: null, sessions };
        }),

      clearSession: () => set({ current: null }),

      clearAnswerRecords: () =>
        set({
          answerLog: {},
          progress: {},
          wrongBook: {},
          sessions: [],
          current: null,
        }),

      resetAll: () =>
        set({
          answerLog: {},
          progress: {},
          wrongBook: {},
          favorites: [],
          notes: {},
          recite: {},
          sessions: [],
          current: null,
        }),

      migrateIds: (map) =>
        set((s) => {
          const fix = (id: string) => map[id] ?? id;
          const remap = <T,>(rec: Record<string, T>) => {
            const out: Record<string, T> = {};
            for (const [k, v] of Object.entries(rec)) out[fix(k)] = v;
            return out;
          };
          const fixSession = (x: SessionState): SessionState => ({
            ...x,
            questionIds: x.questionIds.map(fix),
            answers: remap(x.answers),
            revealed: remap(x.revealed),
            results: remap(x.results),
          });
          return {
            answerLog: remap(s.answerLog),
            progress: remap(s.progress),
            wrongBook: remap(s.wrongBook),
            notes: remap(s.notes),
            favorites: [...new Set(s.favorites.map(fix))],
            sessions: s.sessions.map(fixSession),
            current: s.current ? fixSession(s.current) : null,
          };
        }),

      markLegacyMerged: () => set({ legacyMerged: true }),
    }),
    {
      name: "msz.v1.app",
      version: 1,
      storage,
      // 延后到挂载后再读取本地数据，保证服务端与客户端首帧一致（无水合告警）
      skipHydration: true,
      partialize: (s) => ({
        profile: s.profile,
        answerLog: s.answerLog,
        progress: s.progress,
        wrongBook: s.wrongBook,
        favorites: s.favorites,
        notes: s.notes,
        recite: s.recite,
        sessions: s.sessions,
        current: s.current,
        dataVersion: s.dataVersion,
        legacyMerged: s.legacyMerged,
      }),
    },
  ),
);

/** 单题掌握度 0~100：连续正确加分，答错清零 */
export function masteryOf(rec?: ProgressRecord): number {
  if (!rec || rec.attempts === 0) return 0;
  const base = Math.min(100, rec.correct * 25 + rec.streak * 15 - rec.wrong * 10);
  return Math.max(0, base);
}

export function masteryLabel(v: number) {
  if (v >= 80) return "已掌握";
  if (v >= 50) return "较熟悉";
  if (v > 0) return "需巩固";
  return "未学习";
}
