export type LearningSourceKind = "demo" | "excel" | "api";

export interface LearningRef {
  id: string;
  name: string;
}

export interface LearningPaper extends LearningRef {
  short?: string;
  url?: string;
}

export interface LearningRelation {
  source: string;
  sourceName: string;
  type: string;
  target: string;
  targetName: string;
}

export interface LearningActivity {
  id: string;
  userId: string;
  date: string;
  timezone: string;
  studyType: string;
  mainTopic: string;
  title: string;
  summary: string;
  projects: LearningRef[];
  papers: LearningPaper[];
  concepts: LearningRef[];
  relations: LearningRelation[];
  outcome: string;
  difficulty: string;
  nextStep: string;
  sourceText: string;
  saved: boolean;
  createdAt: string;
}

export interface LearningReview {
  id: string;
  userId: string;
  date: string;
  timezone: string;
  title: string;
  summary: string;
  score: number | null;
  scoreReason: string;
  sourceText: string;
  saved: boolean;
  createdAt: string;
}

export interface LearningDataset {
  activities: LearningActivity[];
  reviews: LearningReview[];
  users: string[];
  userNames?: Record<string, string>;
  minDate: string;
  maxDate: string;
  label: string;
  kind: LearningSourceKind;
  loadedAt: string;
}

export interface LearningRangeResponse {
  user: { id: string; name: string };
  activities: LearningActivity[];
  reviews: LearningReview[];
}

export interface LearningActivityInput {
  studyType: string;
  mainTopic: string;
  title: string;
  summary: string;
  outcome: string;
  difficulty: string;
  nextStep: string;
  concepts: string[];
  papers: Array<{ name: string; short?: string; url?: string }>;
  relations: Array<{ source: string; type: string; target: string }>;
}

export interface LearningActivityCreateInput extends LearningActivityInput {
  date: string;
}

export type LearningActivityPatch = LearningActivityInput;

export interface LearningImportResult {
  importedReviews: number;
  skippedReviews: number;
  importedActivities: number;
  skippedActivities: number;
  warnings: string[];
}

export type GraphNodeType = "root" | "hub" | "concept" | "paper";

export interface GraphNode {
  id: string;
  name: string;
  fullName?: string;
  type: GraphNodeType;
  pendingPaperTitle?: boolean;
  learned: boolean;
  records: string[];
  latestActivityDate?: string;
  url?: string;
  degree?: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  name: string;
  evidence?: string;
}

export interface GraphModel {
  nodes: Map<string, GraphNode>;
  papers: Map<string, Set<string>>;
  edges: GraphEdge[];
  positions: Record<string, [number, number]>;
}

export interface GraphSelection {
  node: GraphNode;
  active: Set<string>;
  paths: Set<string>;
  matches: Array<{ id: string; shared: string[] }>;
}

export interface LearningRecord {
  kind: "activity" | "review";
  activity?: LearningActivity;
  review?: LearningReview;
}