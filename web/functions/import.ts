import { normalizeKnowledgeName, resolveKnowledgeNodes } from "./memory.ts";

interface ImportReview {
  id?: string;
  date?: string;
  title?: string;
  summary?: string;
  score?: number | string | null;
  scoreReason?: string;
  saved?: boolean;
}

interface ImportConcept {
  name?: string;
}

interface ImportPaper {
  name?: string;
  short?: string;
  url?: string;
}

interface ImportRelation {
  source?: string;
  sourceName?: string;
  type?: string;
  target?: string;
  targetName?: string;
}

interface ImportProject {
  id?: string;
  name?: string;
}

interface ImportActivity {
  id?: string;
  date?: string;
  studyType?: string;
  mainTopic?: string;
  title?: string;
  summary?: string;
  outcome?: string;
  difficulty?: string;
  nextStep?: string;
  projects?: ImportProject[];
  concepts?: Array<ImportConcept | string>;
  papers?: ImportPaper[];
  relations?: ImportRelation[];
  saved?: boolean;
}

export interface ImportResult {
  importedReviews: number;
  skippedReviews: number;
  importedActivities: number;
  skippedActivities: number;
  warnings: string[];
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function chunks<T>(list: T[], size: number): T[][] {
  const output: T[][] = [];
  for (let index = 0; index < list.length; index += size) {
    output.push(list.slice(index, index + size));
  }
  return output;
}

function dbFailure(result: any): never {
  const info = result?.error;
  const summary = info
    ? [info.message, info.code, info.status, info.detail]
        .filter((part: unknown) => part !== undefined && part !== null && part !== "")
        .map((part: unknown) => String(part))
        .join(" | ")
        .slice(0, 300)
    : "";
  throw new Error(summary ? `database_unavailable: ${summary}` : "database_unavailable");
}

function dataRows(result: any): any[] {
  if (result?.error) dbFailure(result);
  return Array.isArray(result?.data) ? result.data : [];
}

function conceptName(value: ImportConcept | string): string {
  return typeof value === "string" ? value : clip(value?.name, 200);
}

function relationName(value: string | undefined, fallback: string | undefined): string {
  return clip(value, 200) || clip(fallback, 200);
}

export async function importLearningData({
  db,
  ownerId,
  reviews,
  activities,
  overwrite,
  now = new Date().toISOString(),
}: {
  db: any;
  ownerId: string;
  reviews: ImportReview[];
  activities: ImportActivity[];
  overwrite: boolean;
  now?: string;
}): Promise<ImportResult> {
  const warnings: string[] = [];
  const reviewByDate = new Map<string, ImportReview>();
  for (const review of reviews) {
    if (review?.saved === false) continue;
    const date = clip(review?.date, 10);
    if (!DATE_KEY.test(date)) {
      warnings.push("跳过一条日期无效的复盘记录。");
      continue;
    }
    if (reviewByDate.has(date)) {
      warnings.push(`同一天存在多条复盘，保留最后一条：${date}。`);
    }
    reviewByDate.set(date, review);
  }

  const validActivities: ImportActivity[] = [];
  const seenKeys = new Set<string>();
  for (const activity of activities) {
    if (activity?.saved === false) continue;
    const date = clip(activity?.date, 10);
    if (!DATE_KEY.test(date)) {
      warnings.push("跳过一条日期无效的学习活动。");
      continue;
    }
    const title =
      clip(activity?.title, 200) ||
      clip(activity?.summary, 200).split(/[。！？；\n]/)[0]?.trim().slice(0, 60) ||
      "";
    if (!title) {
      warnings.push("跳过一条缺少标题和摘要的学习活动。");
      continue;
    }
    const externalKey = clip(activity?.id, 120) || null;
    if (externalKey) {
      if (seenKeys.has(externalKey)) {
        warnings.push(`文件内存在重复记录 ID：${externalKey}，只保留第一条。`);
        continue;
      }
      seenKeys.add(externalKey);
    }
    validActivities.push(activity);
  }

  const cardsByDate = new Map<string, any>();
  for (const row of dataRows(
    await db
      .from("daily_cards")
      .select("id,local_date,title,summary,score,ai_comment")
      .eq("owner_id", ownerId)
      .limit(1000),
  )) {
    cardsByDate.set(String(row.local_date), row);
  }

  let importedReviews = 0;
  let skippedReviews = 0;
  let scorelessReviews = 0;

  for (const [date, review] of reviewByDate) {
    const summary =
      clip(review.summary, 5000) || clip(review.title, 5000) || `${date} 导入复盘`;
    const title = clip(review.title, 200) || summary.split(/[。！？；\n]/)[0]?.slice(0, 60) || `${date} 复盘`;
    const rawScore = typeof review.score === "number" ? review.score : Number(review.score);
    const hasScore = Number.isFinite(rawScore) && rawScore >= 0 && rawScore <= 10;
    if (!hasScore) scorelessReviews += 1;
    const score = hasScore ? Number(rawScore.toFixed(1)) : 0;
    const storedScore = score.toFixed(1);
    const existing = cardsByDate.get(date);

    if (existing) {
      if (!overwrite) {
        skippedReviews += 1;
        continue;
      }
      const updated = dataRows(
        await db
          .from("daily_cards")
          .update({
            title: title.slice(0, 60),
            summary,
            score: storedScore,
            ai_comment: clip(review.scoreReason, 2000),
            entry_method: "manual",
            edited: false,
            updated_at: now,
          })
          .eq("id", existing.id)
          .eq("owner_id", ownerId)
          .select("id"),
      );
      if (!updated.length) throw new Error("database_unavailable");
      cardsByDate.set(date, { ...existing, score });
      importedReviews += 1;
      continue;
    }

    const id = crypto.randomUUID();
    const inserted = dataRows(
      await db
        .from("daily_cards")
        .insert({
          id,
          owner_id: ownerId,
          local_date: date,
          title: title.slice(0, 60),
          summary,
          score: storedScore,
          ai_comment: clip(review.scoreReason, 2000),
          entry_method: "manual",
          source_session_id: null,
          edited: false,
          created_at: now,
          updated_at: now,
        })
        .select("id"),
    );
    if (!inserted.length) throw new Error("database_unavailable");
    cardsByDate.set(date, { id, local_date: date, score });
    importedReviews += 1;
  }

  if (scorelessReviews) {
    warnings.push(
      `${scorelessReviews} 条复盘没有有效评分，已按 0 分导入，可在月历中手动调整。`,
    );
  }

  let importedActivities = 0;
  let skippedActivities = 0;

  const keys = validActivities
    .map((activity) => clip(activity.id, 120))
    .filter(Boolean);
  const fileKeys = new Set(keys);
  const existingKeys = new Set<string>();
  if (fileKeys.size) {
    for (const row of dataRows(
      await db
        .from("learning_activities")
        .select("id,external_key")
        .eq("owner_id", ownerId)
        .limit(1000),
    )) {
      const key = row.external_key ? String(row.external_key) : "";
      if (key && fileKeys.has(key)) existingKeys.add(key);
    }
  }

  let toImport = validActivities;
  if (existingKeys.size) {
    if (overwrite) {
      for (const key of existingKeys) {
        const deleted = await db
          .from("learning_activities")
          .delete()
          .eq("owner_id", ownerId)
          .eq("external_key", key);
        if (deleted?.error) dbFailure(deleted);
      }
    } else {
      toImport = validActivities.filter((activity) => {
        const key = clip(activity.id, 120);
        if (key && existingKeys.has(key)) {
          skippedActivities += 1;
          return false;
        }
        return true;
      });
    }
  }

  if (toImport.length) {
    const nodeInputs: Array<{ kind: "concept" | "paper"; name: string; short?: string; url?: string }> = [];
    for (const activity of toImport) {
      for (const concept of activity.concepts ?? []) {
        const name = conceptName(concept);
        if (name) nodeInputs.push({ kind: "concept", name });
      }
      for (const paper of activity.papers ?? []) {
        const name = clip(paper?.name, 300);
        if (name) {
          nodeInputs.push({
            kind: "paper",
            name,
            short: clip(paper?.short, 120) || undefined,
            url: clip(paper?.url, 500) || undefined,
          });
        }
      }
      for (const relation of activity.relations ?? []) {
        const source = relationName(relation?.sourceName, relation?.source);
        const target = relationName(relation?.targetName, relation?.target);
        if (source) nodeInputs.push({ kind: "concept", name: source });
        if (target) nodeInputs.push({ kind: "concept", name: target });
      }
    }
    const nodes = await resolveKnowledgeNodes(db, ownerId, nodeInputs);

    const activityRows: any[] = [];
    const linkRows: any[] = [];
    const relationRows: any[] = [];
    const seenRelations = new Set<string>();

    toImport.forEach((activity, index) => {
      const date = clip(activity.date, 10);
      const activityId = crypto.randomUUID();
      const externalKey = clip(activity.id, 120) || null;
      const projects = Array.isArray(activity.projects)
        ? activity.projects
            .map((project) => ({
              id: clip(project?.id, 80),
              name: clip(project?.name, 160),
            }))
            .filter((project) => project.id && project.name)
        : [];
      activityRows.push({
        id: activityId,
        owner_id: ownerId,
        card_id: cardsByDate.get(date)?.id ?? null,
        local_date: date,
        study_type: clip(activity.studyType, 60),
        main_topic: clip(activity.mainTopic, 120),
        title:
          clip(activity.title, 200) ||
          clip(activity.summary, 200).split(/[。！？；\n]/)[0]?.trim().slice(0, 60) ||
          "导入活动",
        summary: clip(activity.summary, 5000),
        outcome: clip(activity.outcome, 3000),
        difficulty: clip(activity.difficulty, 3000),
        next_step: clip(activity.nextStep, 3000),
        projects,
        external_key: externalKey,
        sort_order: index,
        created_at: now,
        updated_at: now,
      });

      const linked = new Set<string>();
      const link = (kind: "concept" | "paper", name: string) => {
        const normalized = normalizeKnowledgeName(name);
        if (!normalized) return;
        const node = nodes.get(`${kind}:${normalized}`);
        if (!node || linked.has(node.id)) return;
        linked.add(node.id);
        linkRows.push({ owner_id: ownerId, activity_id: activityId, node_id: node.id });
      };

      for (const concept of activity.concepts ?? []) {
        const name = conceptName(concept);
        if (name) link("concept", name);
      }
      for (const paper of activity.papers ?? []) {
        const name = clip(paper?.name, 300);
        if (name) link("paper", name);
      }
      for (const relation of activity.relations ?? []) {
        const sourceName = relationName(relation?.sourceName, relation?.source);
        const targetName = relationName(relation?.targetName, relation?.target);
        const type = clip(relation?.type, 60);
        if (!sourceName || !targetName || !type) continue;
        const source = nodes.get(`concept:${normalizeKnowledgeName(sourceName)}`);
        const target = nodes.get(`concept:${normalizeKnowledgeName(targetName)}`);
        if (!source || !target || source.id === target.id) continue;
        const key = `${activityId}|${source.id}|${target.id}|${type}`;
        if (seenRelations.has(key)) continue;
        seenRelations.add(key);
        relationRows.push({
          id: crypto.randomUUID(),
          owner_id: ownerId,
          activity_id: activityId,
          source_id: source.id,
          target_id: target.id,
          relation_type: type,
          created_at: now,
        });
      }
    });

    for (const part of chunks(activityRows, 100)) {
      const inserted = await db.from("learning_activities").insert(part);
      if (inserted?.error) dbFailure(inserted);
    }
    for (const part of chunks(linkRows, 500)) {
      const inserted = await db.from("activity_knowledge").insert(part);
      if (inserted?.error) dbFailure(inserted);
    }
    for (const part of chunks(relationRows, 500)) {
      const inserted = await db.from("knowledge_relations").insert(part);
      if (inserted?.error) dbFailure(inserted);
    }
    importedActivities = activityRows.length;
  }

  if (warnings.length > 20) warnings.length = 20;
  return {
    importedReviews,
    skippedReviews,
    importedActivities,
    skippedActivities,
    warnings,
  };
}