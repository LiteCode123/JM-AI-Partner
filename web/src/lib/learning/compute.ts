import { datesBetween } from "@/src/lib/date";
import type {
  GraphEdge,
  GraphModel,
  GraphNode,
  GraphSelection,
  LearningActivity,
  LearningDataset,
  LearningPaper,
  LearningRelation,
  LearningReview,
} from "@/src/lib/learning/types";

export interface LearningSlice {
  activities: LearningActivity[];
  reviews: LearningReview[];
}

export function sliceDataset(
  dataset: LearningDataset,
  userId: string,
  from: string,
  to: string,
): LearningSlice {
  const inRange = (date: string) => date >= from && date <= to;
  return {
    activities: dataset.activities.filter(
      (item) => item.saved && item.userId === userId && inRange(item.date),
    ),
    reviews: dataset.reviews.filter(
      (item) => item.saved && item.userId === userId && inRange(item.date),
    ),
  };
}

export function monthSlice(dataset: LearningDataset, userId: string, month: string): LearningSlice {
  const inMonth = (date: string) => date.startsWith(`${month}-`);
  return {
    activities: dataset.activities.filter(
      (item) => item.saved && item.userId === userId && inMonth(item.date),
    ),
    reviews: dataset.reviews.filter(
      (item) => item.saved && item.userId === userId && inMonth(item.date),
    ),
  };
}

export function rangeDayKeys(from: string, to: string): string[] {
  return datesBetween(from, to).map((date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  });
}

export function groupActivitiesByType(activities: LearningActivity[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const activity of activities) {
    const key = activity.studyType.trim() || "未分类";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export function countConcepts(activities: LearningActivity[]): number {
  return new Set(activities.flatMap((activity) => activity.concepts.map((concept) => concept.id)))
    .size;
}

export function averageReviewScore(reviews: LearningReview[]): number | null {
  const scores = reviews
    .map((review) => review.score)
    .filter((score): score is number => score !== null);
  if (!scores.length) return null;
  return scores.reduce((total, score) => total + score, 0) / scores.length;
}

export function dailyActivityCounts(
  activities: LearningActivity[],
  days: string[],
): Array<{ date: string; count: number }> {
  const counts = new Map<string, number>();
  for (const activity of activities) {
    counts.set(activity.date, (counts.get(activity.date) ?? 0) + 1);
  }
  return days.map((date) => ({ date, count: counts.get(date) ?? 0 }));
}

export function reviewScoreForDate(reviews: LearningReview[], date: string): number | null {
  return reviews.find((review) => review.date === date)?.score ?? null;
}

export function reviewForDate(reviews: LearningReview[], date: string): LearningReview | null {
  return reviews.find((review) => review.date === date) ?? null;
}

export function activitiesForDate(
  activities: LearningActivity[],
  date: string,
): LearningActivity[] {
  return activities.filter((activity) => activity.date === date);
}

export function findActivityById(
  activities: LearningActivity[],
  id: string,
): LearningActivity | null {
  return activities.find((activity) => activity.id === id) ?? null;
}

export function findReviewById(reviews: LearningReview[], id: string): LearningReview | null {
  return reviews.find((review) => review.id === id) ?? null;
}

const ROOT_ID = "ROOT";
const CONCEPT_HUB = "H-K";
const PAPER_HUB = "H-P";
const PRACTICE_HUB = "H-X";

function relatedPaperLabel(activity: LearningActivity): string {
  const titleTopic = activity.title.match(
    /(?:关于|有关|围绕|一篇)\s*(?:关于|有关|围绕)?\s*([^，。；！？\r\n]{1,32}?)\s*(?:相关)?\s*的?\s*(?:论文|文章)/u,
  )?.[1]?.trim();
  const mainTopic = activity.mainTopic.replace(/\s*(?:相关)?的?(?:论文|文章)\s*$/u, "").trim();
  const topic = titleTopic || mainTopic || activity.concepts[0]?.name?.trim();
  return topic ? `${topic}相关论文` : "未命名论文";
}

export function buildGraph(activities: LearningActivity[]): GraphModel {
  const nodes = new Map<string, GraphNode>();
  const papers = new Map<string, Set<string>>();
  const edges = new Map<string, GraphEdge>();

  const addEdge = (source: string, target: string, name: string, evidence = "") => {
    if (source === target) return;
    const key = `${source}|${name}|${target}`;
    if (edges.has(key)) return;
    edges.set(key, { source, target, name, evidence });
  };

  const upsert = (
    id: string,
    name: string,
    type: GraphNode["type"],
    learned = false,
  ): GraphNode => {
    const existing = nodes.get(id);
    if (existing) {
      if (learned) existing.learned = true;
      return existing;
    }
    const node: GraphNode = { id, name, type, learned, records: [] };
    nodes.set(id, node);
    return node;
  };

  const recordActivity = (node: GraphNode, activity: LearningActivity) => {
    if (!node.records.includes(activity.id)) node.records.push(activity.id);
    if (!node.latestActivityDate || activity.date > node.latestActivityDate) {
      node.latestActivityDate = activity.date;
    }
  };

  upsert(ROOT_ID, "学习", "root");
  upsert(CONCEPT_HUB, "知识学习", "hub");
  upsert(PAPER_HUB, "论文阅读与复现", "hub");
  upsert(PRACTICE_HUB, "实践与实验", "hub");
  addEdge(ROOT_ID, CONCEPT_HUB, "分类");
  addEdge(ROOT_ID, PAPER_HUB, "分类");
  addEdge(ROOT_ID, PRACTICE_HUB, "分类");

  for (const activity of activities) {
    for (const concept of activity.concepts) {
      const node = upsert(concept.id, concept.name, "concept", true);
      recordActivity(node, activity);
    }

    for (const relation of activity.relations) {
      upsert(relation.source, relation.sourceName || relation.source, "concept");
      upsert(relation.target, relation.targetName || relation.target, "concept");
      addEdge(relation.source, relation.target, relation.type);
    }

    const pendingPaperTitle =
      activity.papers.length === 0 &&
      (activity.studyType === "论文阅读" || activity.studyType === "论文复现");
    // An unnamed reading belongs to this activity until the actual paper is identified.
    const paperRefs: LearningPaper[] = pendingPaperTitle
      ? [{ id: `pending-paper:${activity.id}`, name: relatedPaperLabel(activity) }]
      : activity.papers;
    for (const paper of paperRefs) {
      const node = upsert(paper.id, paper.short || paper.name, "paper", true);
      node.fullName = paper.name;
      node.url = paper.url;
      if (pendingPaperTitle) node.pendingPaperTitle = true;
      recordActivity(node, activity);
      if (!papers.has(paper.id)) papers.set(paper.id, new Set());
      for (const concept of activity.concepts) {
        papers.get(paper.id)!.add(concept.id);
        addEdge(paper.id, concept.id, "涉及");
      }
      addEdge(PAPER_HUB, paper.id, "归档");
    }

    if (!paperRefs.length) {
      const hub =
        activity.studyType === "知识学习" || activity.studyType === "习题练习"
          ? CONCEPT_HUB
          : PRACTICE_HUB;
      for (const concept of activity.concepts.slice(0, 2)) {
        addEdge(hub, concept.id, "记录涉及");
      }
    }
  }

  return {
    nodes,
    papers,
    edges: [...edges.values()],
    positions: layoutGraph(nodes, [...edges.values()]),
  };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function layoutGraph(
  nodes: Map<string, GraphNode>,
  edges: GraphEdge[],
): Record<string, [number, number]> {
  const width = 980;
  const height = 640;
  const centerX = width / 2;
  const centerY = height / 2;
  const list = [...nodes.values()];

  const degrees = new Map<string, number>();
  for (const edge of edges) {
    degrees.set(edge.source, (degrees.get(edge.source) ?? 0) + 1);
    degrees.set(edge.target, (degrees.get(edge.target) ?? 0) + 1);
  }
  for (const node of list) node.degree = degrees.get(node.id) ?? 0;

  const anchors: Record<string, { x: number; y: number; strength: number }> = {
    ROOT: { x: centerX, y: centerY, strength: 0.05 },
    "H-K": { x: centerX - 205, y: centerY - 55, strength: 0.022 },
    "H-P": { x: centerX + 205, y: centerY - 55, strength: 0.022 },
    "H-X": { x: centerX, y: centerY + 195, strength: 0.022 },
  };

  const state = list.map((node, index) => {
    const hash = hashString(node.id);
    const angle = ((hash % 360) / 180) * Math.PI + index * 0.41;
    const radius = 80 + ((hash >>> 9) % 210);
    return {
      node,
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius * 0.74,
      vx: 0,
      vy: 0,
    };
  });
  const byId = new Map(state.map((item) => [item.node.id, item]));

  const linkLength = (name: string): number => {
    if (name === "分类") return 235;
    if (name === "归档") return 175;
    if (name === "记录涉及") return 145;
    if (name === "涉及") return 118;
    return 102;
  };

  const minDistance = (a: GraphNode, b: GraphNode): number => {
    if (a.type === "root" || b.type === "root") return 200;
    if (a.type === "hub" || b.type === "hub") return 132;
    if (a.type === "paper" || b.type === "paper") return 104;
    return 76;
  };

  for (let iteration = 0; iteration < 340; iteration += 1) {
    const cooling = Math.max(0.14, 1 - iteration / 340);

    for (let i = 0; i < state.length; i += 1) {
      for (let j = i + 1; j < state.length; j += 1) {
        const a = state[i];
        const b = state[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        if (distance < 0.01) {
          dx = ((hashString(a.node.id + b.node.id) % 13) - 6) || 3;
          dy = ((hashString(b.node.id + a.node.id) % 13) - 6) || -3;
          distance = Math.hypot(dx, dy);
        }
        const repulsion = 7600 / (distance * distance);
        const fx = (dx / distance) * repulsion;
        const fy = (dy / distance) * repulsion;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;

        const minimum = minDistance(a.node, b.node);
        if (distance < minimum) {
          const push = (minimum - distance) * 0.055;
          a.vx -= (dx / distance) * push;
          a.vy -= (dy / distance) * push;
          b.vx += (dx / distance) * push;
          b.vy += (dy / distance) * push;
        }
      }
    }

    for (const edge of edges) {
      const a = byId.get(edge.source);
      const b = byId.get(edge.target);
      if (!a || !b) continue;
      const desired = linkLength(edge.name);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy) || 0.01;
      const force = (distance - desired) * (edge.name === "分类" ? 0.012 : 0.02);
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }

    for (const item of state) {
      const anchor = anchors[item.node.id];
      const targetX = anchor?.x ?? centerX;
      const targetY = anchor?.y ?? centerY;
      const strength = anchor?.strength ?? 0.0016;
      item.vx += (targetX - item.x) * strength;
      item.vy += (targetY - item.y) * strength;

      item.vx *= 0.85;
      item.vy *= 0.85;
      const maxVelocity = 13 * cooling;
      item.vx = Math.max(-maxVelocity, Math.min(maxVelocity, item.vx));
      item.vy = Math.max(-maxVelocity, Math.min(maxVelocity, item.vy));
      item.x = Math.max(64, Math.min(width - 64, item.x + item.vx));
      item.y = Math.max(52, Math.min(height - 52, item.y + item.vy));
    }
  }

  const positions: Record<string, [number, number]> = {};
  const xs = state.map((item) => item.x);
  const ys = state.map((item) => item.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const safe = { left: 80, right: width - 190, top: 62, bottom: height - 60 };
  const scale = Math.min(
    1,
    (safe.right - safe.left) / spanX,
    (safe.bottom - safe.top) / spanY,
  );
  const offsetX = safe.left + ((safe.right - safe.left) - spanX * scale) / 2;
  const offsetY = safe.top + ((safe.bottom - safe.top) - spanY * scale) / 2;

  for (const item of state) {
    positions[item.node.id] = [
      Math.round(offsetX + (item.x - minX) * scale),
      Math.round(offsetY + (item.y - minY) * scale),
    ];
  }
  return positions;
}

export function selectGraphNode(model: GraphModel, selectedId: string): GraphSelection {
  const node = model.nodes.get(selectedId) ?? model.nodes.get(ROOT_ID)!;
  const active = new Set<string>([node.id]);
  const paths = new Set<string>();
  const matches: Array<{ id: string; shared: string[] }> = [];

  if (node.type === "paper") {
    const tags = model.papers.get(node.id) ?? new Set<string>();
    for (const tag of tags) {
      active.add(tag);
      paths.add(`${node.id}|涉及|${tag}`);
    }
    for (const [paperId, concepts] of model.papers) {
      if (node.pendingPaperTitle || paperId === node.id || model.nodes.get(paperId)?.pendingPaperTitle) {
        continue;
      }
      const shared = [...concepts].filter((concept) => tags.has(concept));
      if (!shared.length) continue;
      active.add(paperId);
      matches.push({ id: paperId, shared });
      for (const concept of shared) paths.add(`${paperId}|涉及|${concept}`);
    }
  } else if (node.type === "concept") {
    const queue = [node.id];
    while (queue.length) {
      const current = queue.pop()!;
      for (const edge of model.edges) {
        if (edge.source !== current || edge.name === "涉及") continue;
        if (model.nodes.get(edge.target)?.type !== "concept") continue;
        paths.add(`${edge.source}|${edge.name}|${edge.target}`);
        if (!active.has(edge.target)) {
          active.add(edge.target);
          queue.push(edge.target);
        }
      }
    }
  } else if (node.type === "root") {
    for (const id of model.nodes.keys()) active.add(id);
  } else {
    for (const edge of model.edges) {
      if (edge.source === node.id) active.add(edge.target);
    }
  }

  return { node, active, paths, matches };
}

export function findGraphMatches(model: GraphModel, query: string): GraphNode[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [];
  return [...model.nodes.values()].filter((node) =>
    [node.id, node.name, node.fullName ?? ""].some((value) =>
      value.toLocaleLowerCase().includes(normalized),
    ),
  );
}

export function relationLabel(relation: LearningRelation): string {
  return `${relation.sourceName} ${relation.type} ${relation.targetName}`;
}