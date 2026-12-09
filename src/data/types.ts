export type QuestionKind =
  | "single"
  | "multi"
  | "judge"
  | "blank"
  | "short"
  | "analysis"
  | "operation"
  | "comprehensive";

export type QuestionType = "single" | "multi" | "judge" | "subjective";

export interface QuestionOption {
  key: string;
  text: string;
}

/** 从原书扫描页裁下来的配图 */
export interface QuestionFigure {
  /** 相对站点根目录的路径，如 figures/ch3-w-single-11.webp */
  src: string;
  /** 原书图注，如「图3-37」 */
  caption: string;
  /** 原书页码 */
  page: number;
  w: number;
  h: number;
}

/** 章节下的软件板块（目前只有 Office 章有：Word / Excel / PowerPoint） */
export interface Module {
  id: string;
  title: string;
  order: number;
}

export interface Question {
  id: string;
  chapterId: string;
  sectionId: string;
  moduleId?: string;
  no: number;
  /** 原书题号：Office 板块内的题号已按练习顺序重排，原书号另存于此 */
  bookNo?: number;
  type: QuestionType;
  kind: QuestionKind;
  stem: string;
  options: QuestionOption[];
  answer: string[];
  answerText?: string;
  analysis: string;
  answerable?: boolean;
  /** 题干依赖插图时才有 */
  figure?: QuestionFigure;
  source: { book: string; page: number };
}

export interface Section {
  id: string;
  chapterId: string;
  moduleId?: string;
  title: string;
  kind: QuestionKind;
  autoJudged: boolean;
  questionCount: number;
  usableCount: number;
}

export interface Chapter {
  id: string;
  title: string;
  order: number;
  modules?: Module[];
  sections: Section[];
  questions: Question[];
}

export interface Unit {
  id: string;
  chapterId: string;
  chapterTitle: string;
  moduleId?: string;
  moduleTitle?: string;
  title: string;
  kind: QuestionKind;
  autoJudged: boolean;
  questionCount: number;
  gradableCount: number;
}

export interface Manifest {
  book: string;
  source: string;
  dataVersion: string;
  totalQuestions: number;
  usableQuestions: number;
  excludedQuestions: number;
  chapters: { id: string; title: string; order: number; modules?: Module[] }[];
}

/**
 * 专题（专项册）。与「章节」平行的第二套目录：章节按知识点成体系，
 * 专题按题型成册（简答/计算/设计/综合），用于整册背诵而不是刷题判分。
 */
export interface TopicFigure extends QuestionFigure {
  /**
   * stem —— 题干配图，背诵时先给（如「根据下图…」）
   * answer —— 图本身就是答案（如「请绘制…的结构」），揭示答案后才给
   */
  role: "stem" | "answer";
}

export interface TopicMnemonic {
  /** 原书标注的是「口诀」还是「技巧」，照原书区分，不统一改名 */
  k: "口诀" | "技巧";
  t: string;
}

export interface TopicQuestion {
  id: string;
  no: number;
  g: string;
  page: number;
  title: string;
  /**
   * 结论型答案（计算题用）。简答/设计题没有这个字段——它们的答案就是 lines。
   * derived=true 表示原书没给答案、由本站补算，界面上必须显式标注。
   */
  answer?: string;
  derived?: boolean;
  /** 编号要点之前的引子（定义句、前提句），原书原文 */
  intro?: string;
  /** 综合应用题的操作要求（原书「操作要求」那几行） */
  require?: string[];
  /** 要点行，保留原书编号（①②③ / 1. 2. / 优点：…），只切行不改字 */
  lines: string[];
  note?: string;
  mn?: TopicMnemonic;
  figs?: TopicFigure[];
  /** 存疑/原书自身矛盾之处，界面上显式提示，不悄悄改 */
  flags?: string[];
}

export interface TopicGroup {
  id: string;
  title: string;
  weight?: string;
  range?: string;
  order: number;
  /** 本组的公式与规则（计算题册每组前面都有一页公式），背之前先过一遍 */
  method?: string[];
  /** 本组的讲义配图（设计题册的符号表、三种基本结构等） */
  figs?: TopicFigure[];
}

export interface Topic {
  id: string;
  title: string;
  subtitle: string;
  source: string;
  order: number;
  pageCount: number;
  planFigure?: QuestionFigure;
  /** 整册答案来源说明（计算题册：全部本站补算） */
  derivedNote?: string;
  /** 要点块的叫法：计算题叫「公式」，讲义类叫「要点」 */
  methodLabel?: string;
  /** 整册总结图（设计题册最后一页的对照表） */
  summaryFigure?: QuestionFigure;
  groups: TopicGroup[];
  questions: TopicQuestion[];
}

export interface TopicMeta {
  id: string;
  title: string;
  questionCount: number;
  groupCount: number;
  status: "ready" | "planned";
  note?: string;
}

export interface TopicIndex {
  dataVersion: string;
  topics: TopicMeta[];
}

export const KIND_LABEL: Record<QuestionKind, string> = {
  single: "单选题",
  multi: "多选题",
  judge: "判断题",
  blank: "填空题",
  short: "简答题",
  analysis: "分析题",
  operation: "操作题",
  comprehensive: "综合应用题",
};

export const GRADABLE: QuestionKind[] = ["single", "multi", "judge"];

/**
 * 作答方式。原书里只有选择/判断能自动判分，填空与主观题此前在站内"做不了"。
 * 现在按题型给出三种作答路径，让全部 1942 题都能练：
 *   choice —— 选择/判断，点选项自动判分
 *   blank  —— 填空，输入后与参考答案比对
 *   self   —— 简答/分析/操作/综合，揭示参考答案后自评
 */
export type AnswerMode = "choice" | "blank" | "self";

export function answerModeOf(q: Question): AnswerMode {
  if (q.options.length >= 2 && q.answer.length > 0) return "choice";
  if (q.kind === "blank" && (q.answerText ?? "").trim()) return "blank";
  return "self";
}
