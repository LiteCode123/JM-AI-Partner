import type { ReviewActivityAnalysis } from "./ai.ts";

type Kind = "concept" | "paper";

interface NodeInput {
  kind: Kind;
  name: string;
  short?: string;
  url?: string;
}

export interface MemoryNode {
  id: string;
  kind: Kind;
  name: string;
  normalized_name: string;
  short_name?: string | null;
  url?: string | null;
}

const PUNCTUATION = /[\s\u3000，。！？、；：,.!?;:（）()\[\]【】"'“”‘’·—–_/\\]+/g;

export function normalizeKnowledgeName(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(PUNCTUATION, "").trim().slice(0, 300);
}

function nodeKey(kind: Kind, normalized: string): string {
  return `${kind}:${normalized}`;
}

function dataRows(result: any): any[] {
  if (result?.error) {
    const info = result.error;
    const summary = [info.message, info.code, info.status, info.detail]
      .filter((part: unknown) => part !== undefined && part !== null && part !== "")
      .map((part: unknown) => String(part))
      .join(" | ")
      .slice(0, 300);
    throw new Error(summary ? `database_unavailable: ${summary}` : "database_unavailable");
  }
  return Array.isArray(result?.data) ? result.data : [];
}

function nodeFromRow(row: any): MemoryNode {
  return {
    id: String(row.id),
    kind: row.kind === "paper" ? "paper" : "concept",
    name: String(row.name),
    normalized_name: String(row.normalized_name),
    short_name: row.short_name ?? null,
    url: row.url ?? null,
  };
}

export async function resolveKnowledgeNodes(
  db: any,
  ownerId: string,
  inputs: NodeInput[],
): Promise<Map<string, MemoryNode>> {
  const wanted = new Map<string, NodeInput>();
  for (const input of inputs) {
    const normalized = normalizeKnowledgeName(input.name);
    if (!normalized) continue;
    const key = nodeKey(input.kind, normalized);
    const current = wanted.get(key);
    if (!current) {
      wanted.set(key, { ...input, name: input.name.trim() });
      continue;
    }
    if (!current.short && input.short) current.short = input.short;
    if (!current.url && input.url) current.url = input.url;
  }
  if (!wanted.size) return new Map();

  const resolved = new Map<string, MemoryNode>();
  const normalizedNames = [
    ...new Set([...wanted.values()].map((input) => normalizeKnowledgeName(input.name))),
  ];

  const selectNodesByNames = async (names: string[]): Promise<any[]> => {
    if (!names.length) return [];
    const wanted = new Set(names);
    const rows = dataRows(
      await db
        .from("knowledge_nodes")
        .select("id,kind,name,normalized_name,short_name,url")
        .eq("owner_id", ownerId)
        .limit(1000),
    );
    return rows.filter((row: any) => wanted.has(String(row.normalized_name)));
  };

  for (const row of await selectNodesByNames(normalizedNames)) {
    const node = nodeFromRow(row);
    resolved.set(nodeKey(node.kind, node.normalized_name), node);
  }

  const missing = [...wanted.entries()].filter(([key]) => !resolved.has(key));
  if (!missing.length) return resolved;

  const timestamp = new Date().toISOString();
  const inserts = missing.map(([key, input]) => {
    const normalized = normalizeKnowledgeName(input.name);
    return {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      kind: input.kind,
      name: input.name,
      short_name: input.short ?? null,
      normalized_name: normalized,
      url: input.url ?? null,
      external_key: null,
      created_at: timestamp,
      updated_at: timestamp,
      key,
    };
  });

  let insertFailed = false;
  for (let index = 0; index < inserts.length; index += 200) {
    const chunk = inserts.slice(index, index + 200);
    const inserted = await db
      .from("knowledge_nodes")
      .insert(chunk.map(({ key: _key, ...row }) => row));
    if (inserted?.error) {
      insertFailed = true;
      break;
    }
  }

  if (insertFailed) {
    for (const row of await selectNodesByNames(normalizedNames)) {
      const node = nodeFromRow(row);
      resolved.set(nodeKey(node.kind, node.normalized_name), node);
    }
    const stillMissing = [...wanted.keys()].filter((key) => !resolved.has(key));
    if (stillMissing.length) throw new Error("database_unavailable");
    return resolved;
  }

  for (const row of inserts) {
    resolved.set(row.key, {
      id: row.id,
      kind: row.kind,
      name: row.name,
      normalized_name: row.normalized_name,
      short_name: row.short_name,
      url: row.url,
    });
  }
  return resolved;
}

export async function persistLearningActivities({
  db,
  ownerId,
  cardId,
  localDate,
  activities,
  now = new Date().toISOString(),
}: {
  db: any;
  ownerId: string;
  cardId: string;
  localDate: string;
  activities: ReviewActivityAnalysis[];
  now?: string;
}): Promise<number> {
  const usable = activities.filter((activity) => activity.title.trim());
  if (!usable.length) return 0;

  const nodeInputs: NodeInput[] = [];
  for (const activity of usable) {
    for (const concept of activity.concepts) {
      nodeInputs.push({ kind: "concept", name: concept.name });
    }
    for (const paper of activity.papers) {
      nodeInputs.push({
        kind: "paper",
        name: paper.name,
        short: paper.short,
        url: paper.url,
      });
    }
    for (const relation of activity.relations) {
      nodeInputs.push({ kind: "concept", name: relation.source });
      nodeInputs.push({ kind: "concept", name: relation.target });
    }
  }
  const nodes = await resolveKnowledgeNodes(db, ownerId, nodeInputs);

  const activityRows: any[] = [];
  const linkRows: any[] = [];
  const relationRows: any[] = [];

  usable.forEach((activity, index) => {
    const activityId = crypto.randomUUID();
    activityRows.push({
      id: activityId,
      owner_id: ownerId,
      card_id: cardId,
      local_date: localDate,
      study_type: activity.studyType,
      main_topic: activity.mainTopic,
      title: activity.title,
      summary: activity.summary,
      outcome: activity.outcome,
      difficulty: activity.difficulty,
      next_step: activity.nextStep,
      projects: [],
      external_key: null,
      sort_order: index,
      created_at: now,
      updated_at: now,
    });

    const linked = new Set<string>();
    const link = (kind: Kind, name: string) => {
      const node = nodes.get(nodeKey(kind, normalizeKnowledgeName(name)));
      if (!node || linked.has(node.id)) return;
      linked.add(node.id);
      linkRows.push({ owner_id: ownerId, activity_id: activityId, node_id: node.id });
    };

    for (const concept of activity.concepts) link("concept", concept.name);
    for (const paper of activity.papers) link("paper", paper.name);

    for (const relation of activity.relations) {
      const source = nodes.get(nodeKey("concept", normalizeKnowledgeName(relation.source)));
      const target = nodes.get(nodeKey("concept", normalizeKnowledgeName(relation.target)));
      if (!source || !target || source.id === target.id) continue;
      relationRows.push({
        id: crypto.randomUUID(),
        owner_id: ownerId,
        activity_id: activityId,
        source_id: source.id,
        target_id: target.id,
        relation_type: relation.type,
        created_at: now,
      });
    }
  });

  if ((await db.from("learning_activities").insert(activityRows))?.error) {
    throw new Error("database_unavailable");
  }
  if (linkRows.length && (await db.from("activity_knowledge").insert(linkRows))?.error) {
    throw new Error("database_unavailable");
  }
  if (relationRows.length && (await db.from("knowledge_relations").insert(relationRows))?.error) {
    throw new Error("database_unavailable");
  }

  return activityRows.length;
}

export async function replaceActivityKnowledge({
  db,
  ownerId,
  activityId,
  concepts,
  papers,
  relations,
}: {
  db: any;
  ownerId: string;
  activityId: string;
  concepts: Array<{ name: string }>;
  papers: Array<{ name: string; short?: string; url?: string }>;
  relations: Array<{ source: string; type: string; target: string }>;
}): Promise<void> {
  const nodeInputs: NodeInput[] = [
    ...concepts.map((concept) => ({ kind: "concept" as const, name: concept.name })),
    ...papers.map((paper) => ({
      kind: "paper" as const,
      name: paper.name,
      short: paper.short,
      url: paper.url,
    })),
    ...relations.flatMap((relation) => [
      { kind: "concept" as const, name: relation.source },
      { kind: "concept" as const, name: relation.target },
    ]),
  ];
  const nodes = await resolveKnowledgeNodes(db, ownerId, nodeInputs);

  const linkRows: any[] = [];
  const linked = new Set<string>();
  const link = (kind: Kind, name: string) => {
    const node = nodes.get(nodeKey(kind, normalizeKnowledgeName(name)));
    if (!node || linked.has(node.id)) return;
    linked.add(node.id);
    linkRows.push({ owner_id: ownerId, activity_id: activityId, node_id: node.id });
  };
  for (const concept of concepts) link("concept", concept.name);
  for (const paper of papers) link("paper", paper.name);

  const relationRows: any[] = [];
  const relationKeys = new Set<string>();
  const now = new Date().toISOString();
  for (const relation of relations) {
    const source = nodes.get(nodeKey("concept", normalizeKnowledgeName(relation.source)));
    const target = nodes.get(nodeKey("concept", normalizeKnowledgeName(relation.target)));
    if (!source || !target || source.id === target.id) continue;
    const key = `${source.id}|${target.id}|${relation.type}`;
    if (relationKeys.has(key)) continue;
    relationKeys.add(key);
    relationRows.push({
      id: crypto.randomUUID(),
      owner_id: ownerId,
      activity_id: activityId,
      source_id: source.id,
      target_id: target.id,
      relation_type: relation.type,
      created_at: now,
    });
  }

  if (
    (
      await db
        .from("activity_knowledge")
        .delete()
        .eq("activity_id", activityId)
        .eq("owner_id", ownerId)
    )?.error
  ) {
    throw new Error("database_unavailable");
  }
  if (
    (
      await db
        .from("knowledge_relations")
        .delete()
        .eq("activity_id", activityId)
        .eq("owner_id", ownerId)
    )?.error
  ) {
    throw new Error("database_unavailable");
  }
  if (linkRows.length && (await db.from("activity_knowledge").insert(linkRows))?.error) {
    throw new Error("database_unavailable");
  }
  if (relationRows.length && (await db.from("knowledge_relations").insert(relationRows))?.error) {
    throw new Error("database_unavailable");
  }
}