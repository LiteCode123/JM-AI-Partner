export type View = "today" | "chat" | "calendar" | "graph" | "stats";

export type EntryMethod = "ai" | "manual";

export type GradeId = "low" | "normal" | "good" | "excellent";

export type MessageRole = "assistant" | "user";

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: string;
}

export interface ReviewSession {
  id: string;
  title: string;
  review: boolean;
  saved: boolean;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface DailyCard {
  id: string;
  date: string;
  title: string;
  summary: string;
  score: number;
  aiComment: string;
  entryMethod: EntryMethod;
  sourceSessionId: string | null;
  edited: boolean;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  timezone: string;
}

export interface BootstrapPayload {
  today: string;
  timezone: string;
  profile: UserProfile;
  cards: DailyCard[];
  sessions: ReviewSession[];
  guest?: boolean;
}

export interface SaveCardInput {
  date: string;
  summary: string;
  score: number;
}

export interface FinishReport {
  raw: string;
  score: number | null;
  grade: string | null;
  review: string;
  summary: string;
  missing: string[];
}

export interface FinishResult {
  session: ReviewSession;
  card: DailyCard | null;
  report: FinishReport;
}

export interface ReportSource {
  date: string;
  title: string;
  summary?: string;
  score: number | null;
  grade: GradeId | null;
}

export interface ReviewReport {
  kind: "week" | "month";
  label: string;
  rangeStart: string;
  rangeEnd: string;
  dayCount: number;
  recordedCount: number;
  average: number | null;
  gradeCounts: Record<GradeId, number>;
  sources: ReportSource[];
  highlights: DailyCard[];
}

export type DataMode = "checking" | "connected" | "demo" | "login";

export interface ConnectionState {
  mode: DataMode;
  message: string;
}