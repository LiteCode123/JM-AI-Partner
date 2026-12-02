import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AiError, createAiService } from "../functions/ai.ts";

const require = createRequire(import.meta.url);
const XLSX = require("xlsx");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function loadLocalEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(match[1] in process.env)) process.env[match[1]] = value;
  }
}

loadLocalEnv(resolve(root, ".env.local"));

const AI_CONFIG = {
  apiKey: (process.env.AI_API_KEY ?? "").trim(),
  baseUrl: (process.env.AI_API_BASE ?? "").trim(),
  model: (process.env.AI_MODEL ?? "").trim(),
  analysisModel: (process.env.AI_MODEL_ANALYSIS ?? "").trim() || undefined,
};
const ai =
  AI_CONFIG.apiKey && AI_CONFIG.baseUrl && AI_CONFIG.model
    ? createAiService(AI_CONFIG)
    : null;
const workbook = XLSX.readFile(resolve(root, "public/demo/学习记录_模拟数据.xlsx"));
const sheet = workbook.Sheets["学习记录"];
const rows = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: true });

const OWNER = "mock-user";
const TIMEZONE = "Asia/Shanghai";

function todayKey(timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

let TODAY = todayKey(TIMEZONE);
const PROFILE = { id: OWNER, name: "本地模拟用户", timezone: TIMEZONE };

function chineseDateLabel(date) {
  const [, month, day] = date.split("-").map(Number);
  return `${month} 月 ${day} 日`;
}

function clipReportTitle(summary) {
  const firstLine = summary.split(/[。！？；\n]/)[0]?.trim() || summary.trim();
  return (firstLine || "每日复盘").slice(0, 28);
}

function gradeId(score) {
  return score >= 8 ? "excellent" : score >= 7 ? "good" : score >= 6 ? "normal" : "low";
}

function reportContext(date) {
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const [year, month, day] = date.split("-").map(Number);
  const weekday = weekdays[new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay()];
  const kind = weekday === "周日" || weekday === "周六" ? "休息日" : "工作日";
  return `本次复盘日期：${date}（${weekday}）。按默认安排，这一天是${kind}。如果用户在对话中提到考试、值班、请假或其他特殊安排，以用户的说明为准。`;
}

function recentMemory() {
  return reviews
    .slice(-5)
    .map((review) => review.summary)
    .filter(Boolean);
}

function text(value) {
  return String(value ?? "").trim();
}

function jsonArray(value) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalize(name) {
  return text(name)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\u3000，。！？、；：,.!?;:（）()[\]【】"'“”‘’·—–_/\\]+/g, "")
    .slice(0, 300);
}

let nodeSeq = 0;
let activitySeq = 0;
const nodes = new Map();
const nodesByKey = new Map();

function ensureNode(kind, name, short, url) {
  const normalized = normalize(name);
  if (!normalized) return null;
  const key = `${kind}:${normalized}`;
  if (nodesByKey.has(key)) {
    const existing = nodesByKey.get(key);
    if (short && !existing.short) existing.short = short;
    if (url && !existing.url) existing.url = url;
    return existing;
  }
  const node = {
    id: `node-${++nodeSeq}`,
    kind,
    name: text(name),
    short: text(short) || "",
    url: text(url) || "",
    normalized,
  };
  nodes.set(node.id, node);
  nodesByKey.set(key, node);
  return node;
}

const excelConceptMap = new Map();
const excelPaperMap = new Map();
const activities = [];
const reviews = [];
const cards = [];
const sessions = [
  {
    id: "mock-session",
    title: "本地流式对话",
    review: false,
    saved: false,
    messages: [
      {
        id: "mock-msg-welcome",
        role: "assistant",
        content: "你好，我是本地模拟的渐明。发送一条消息可以测试流式输出和停止生成。",
        createdAt: `${TODAY}T09:00:00Z`,
      },
    ],
    createdAt: `${TODAY}T09:00:00Z`,
    updatedAt: `${TODAY}T09:00:00Z`,
  },
];

for (const row of rows) {
  const purpose = text(row["记录用途"]);
  const date = text(row["日期"]).slice(0, 10);
  const title = text(row["标题"]);
  const summary = text(row["内容摘要"]);

  if (purpose === "每日复盘") {
    const score = row["AI评分"] === "" ? null : Number(row["AI评分"]);
    reviews.push({
      id: text(row["记录ID"]),
      userId: OWNER,
      date,
      timezone: TIMEZONE,
      title,
      summary,
      score: Number.isFinite(score) ? score : null,
      scoreReason: text(row["AI评价与评分依据"]),
      sourceText: "",
      saved: true,
      createdAt: text(row["创建时间"]) || `${date}T22:00:00Z`,
    });
    cards.push({
      id: `card-${date}`,
      date,
      title,
      summary,
      score: Number.isFinite(score) ? score : 0,
      aiComment: text(row["AI评价与评分依据"]),
      entryMethod: "manual",
      sourceSessionId: null,
      edited: false,
      updatedAt: `${date}T22:00:00Z`,
    });
    continue;
  }

  const concepts = jsonArray(row["本次涉及的知识点"]);
  const papers = jsonArray(row["关联论文"]);
  const relations = jsonArray(row["知识关系"]);
  const conceptIds = [];
  for (const concept of concepts) {
    const node = ensureNode("concept", concept.name);
    if (!node) continue;
    conceptIds.push(node.id);
    if (concept.id) excelConceptMap.set(concept.id, node);
  }
  const paperIds = [];
  for (const paper of papers) {
    const node = ensureNode("paper", paper.name, paper.short, paper.url);
    if (!node) continue;
    paperIds.push(node.id);
    if (paper.id) excelPaperMap.set(paper.id, node);
  }
  const storedRelations = [];
  for (const relation of relations) {
    let source = excelConceptMap.get(relation.source);
    let target = excelConceptMap.get(relation.target);
    if (!source) source = ensureNode("concept", relation.sourceName || relation.source);
    if (!target) target = ensureNode("concept", relation.targetName || relation.target);
    if (!source || !target || source.id === target.id) continue;
    storedRelations.push({ source: source.id, target: target.id, type: text(relation.type) });
  }

  activities.push({
    id: `act-${++activitySeq}`,
    externalKey: text(row["记录ID"]) || null,
    userId: OWNER,
    date,
    timezone: TIMEZONE,
    studyType: text(row["学习类型"]),
    mainTopic: text(row["主主题"]),
    title,
    summary,
    outcome: text(row["收获或成果"]),
    difficulty: text(row["困难或疑问"]),
    nextStep: text(row["下一步计划"]),
    conceptIds,
    paperIds,
    relations: storedRelations,
    saved: true,
    createdAt: text(row["创建时间"]) || `${date}T21:30:00Z`,
  });
}

activities.sort((a, b) => a.date.localeCompare(b.date));
reviews.sort((a, b) => a.date.localeCompare(b.date));

function publicActivity(activity) {
  const conceptNodes = activity.conceptIds.map((id) => nodes.get(id)).filter(Boolean);
  const paperNodes = activity.paperIds.map((id) => nodes.get(id)).filter(Boolean);
  return {
    id: activity.id,
    userId: activity.userId,
    date: activity.date,
    timezone: activity.timezone,
    studyType: activity.studyType,
    mainTopic: activity.mainTopic,
    title: activity.title,
    summary: activity.summary,
    projects: [],
    concepts: conceptNodes.map((node) => ({ id: node.id, name: node.name })),
    papers: paperNodes.map((node) => ({
      id: node.id,
      name: node.name,
      short: node.short || undefined,
      url: node.url || undefined,
    })),
    relations: activity.relations
      .map((relation) => {
        const source = nodes.get(relation.source);
        const target = nodes.get(relation.target);
        if (!source || !target) return null;
        return {
          source: source.id,
          sourceName: source.name,
          type: relation.type,
          target: target.id,
          targetName: target.name,
        };
      })
      .filter(Boolean),
    outcome: activity.outcome,
    difficulty: activity.difficulty,
    nextStep: activity.nextStep,
    sourceText: "",
    saved: true,
    createdAt: activity.createdAt,
  };
}

function knowledgeFromBody(body) {
  const concepts = Array.isArray(body.concepts)
    ? body.concepts
        .map((item) => (typeof item === "string" ? item : item?.name))
        .map(text)
        .filter(Boolean)
    : [];
  const papers = Array.isArray(body.papers)
    ? body.papers
        .map((item) => ({
          name: text(item?.name),
          short: text(item?.short),
          url: text(item?.url),
        }))
        .filter((item) => item.name)
    : [];
  const relations = Array.isArray(body.relations)
    ? body.relations
        .map((item) => ({
          source: text(item?.source),
          type: text(item?.type),
          target: text(item?.target),
        }))
        .filter((item) => item.source && item.type && item.target)
    : [];

  const conceptNodes = concepts.map((name) => ensureNode("concept", name)).filter(Boolean);
  const paperNodes = papers
    .map((paper) => ensureNode("paper", paper.name, paper.short, paper.url))
    .filter(Boolean);
  const storedRelations = [];
  const seen = new Set();
  for (const relation of relations) {
    const source = ensureNode("concept", relation.source);
    const target = ensureNode("concept", relation.target);
    if (!source || !target || source.id === target.id) continue;
    const key = `${source.id}|${target.id}|${relation.type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    storedRelations.push({ source: source.id, target: target.id, type: relation.type });
  }
  return {
    conceptIds: [...new Set(conceptNodes.map((node) => node.id))],
    paperIds: [...new Set(paperNodes.map((node) => node.id))],
    relations: storedRelations,
  };
}

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

function sse(res, payload) {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

function finishSse(res, session) {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`data: ${JSON.stringify({ done: true, session })}\n\n`);
    res.write("data: [DONE]\n\n");
    res.end();
  } catch {
    // The client already closed the connection.
  }
}

function readBody(req) {
  return new Promise((resolveBody) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolveBody({});
      try {
        resolveBody(JSON.parse(raw));
      } catch {
        resolveBody({});
      }
    });
  });
}

const server = createServer(async (req, res) => {
  TODAY = todayKey(TIMEZONE);
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const path = url.pathname.replace(/^\/functions\/v1\/app/, "");
  const method = req.method ?? "GET";

  if (path === "/api/state" && method === "GET") {
    return send(res, 200, {
      today: TODAY,
      timezone: TIMEZONE,
      profile: PROFILE,
      cards,
      sessions,
    });
  }

  if (path === "/api/profile" && method === "PATCH") {
    const body = await readBody(req);
    const displayName = text(body.displayName).slice(0, 128);
    if (!displayName) return send(res, 400, { error: { code: "invalid_input" } });
    PROFILE.name = displayName;
    return send(res, 200, { profile: { ...PROFILE } });
  }

  if (path === "/api/learning" && method === "GET") {
    const from = url.searchParams.get("from") ?? "0000-01-01";
    const to = url.searchParams.get("to") ?? "9999-12-31";
    return send(res, 200, {
      user: PROFILE,
      activities: activities
        .filter((activity) => activity.date >= from && activity.date <= to)
        .map(publicActivity),
      reviews: reviews.filter((review) => review.date >= from && review.date <= to),
    });
  }

  if (path === "/api/learning/import" && method === "POST") {
    const body = await readBody(req);
    const overwrite = body.overwrite === true;
    const warnings = [];
    let importedReviews = 0;
    let skippedReviews = 0;
    let importedActivities = 0;
    let skippedActivities = 0;
    let scoreless = 0;

    for (const review of Array.isArray(body.reviews) ? body.reviews : []) {
      const date = text(review?.date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const rawScore = Number(review?.score);
      const hasScore = Number.isFinite(rawScore) && rawScore >= 0 && rawScore <= 10;
      if (!hasScore) scoreless += 1;
      const score = hasScore ? rawScore : 0;
      const title = text(review?.title) || `${date} 复盘`;
      const summary = text(review?.summary) || title;
      const card = cards.find((item) => item.date === date);
      const existingReview = reviews.find((item) => item.date === date);
      if (card && !overwrite) {
        skippedReviews += 1;
        continue;
      }
      if (card) {
        card.title = title;
        card.summary = summary;
        card.score = score;
        card.aiComment = text(review?.scoreReason);
      } else {
        cards.push({
          id: `card-${date}`,
          date,
          title,
          summary,
          score,
          aiComment: text(review?.scoreReason),
          entryMethod: "manual",
          sourceSessionId: null,
          edited: false,
          updatedAt: new Date().toISOString(),
        });
      }
      if (existingReview) {
        existingReview.title = title;
        existingReview.summary = summary;
        existingReview.score = score;
        existingReview.scoreReason = text(review?.scoreReason);
      } else {
        reviews.push({
          id: text(review?.id) || `review-${date}`,
          userId: OWNER,
          date,
          timezone: TIMEZONE,
          title,
          summary,
          score,
          scoreReason: text(review?.scoreReason),
          sourceText: "",
          saved: true,
          createdAt: new Date().toISOString(),
        });
      }
      importedReviews += 1;
    }

    for (const activity of Array.isArray(body.activities) ? body.activities : []) {
      const date = text(activity?.date);
      const title = text(activity?.title);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !title) continue;
      const externalKey = text(activity?.id) || null;
      if (externalKey) {
        const existing = activities.find((item) => item.externalKey === externalKey);
        if (existing) {
          if (!overwrite) {
            skippedActivities += 1;
            continue;
          }
          activities.splice(activities.indexOf(existing), 1);
        }
      }
      const normalizedRelations = (activity?.relations ?? []).map((relation) => ({
        source: text(relation?.sourceName) || text(relation?.source),
        type: text(relation?.type),
        target: text(relation?.targetName) || text(relation?.target),
      }));
      const knowledge = knowledgeFromBody({ ...activity, relations: normalizedRelations });
      activities.push({
        id: `act-${++activitySeq}`,
        externalKey,
        userId: OWNER,
        date,
        timezone: TIMEZONE,
        studyType: text(activity?.studyType),
        mainTopic: text(activity?.mainTopic),
        title,
        summary: text(activity?.summary),
        outcome: text(activity?.outcome),
        difficulty: text(activity?.difficulty),
        nextStep: text(activity?.nextStep),
        ...knowledge,
        saved: true,
        createdAt: new Date().toISOString(),
      });
      importedActivities += 1;
    }
    activities.sort((a, b) => a.date.localeCompare(b.date));
    reviews.sort((a, b) => a.date.localeCompare(b.date));
    if (scoreless) {
      warnings.push(`${scoreless} 条复盘没有评分，已按 0 分导入。`);
    }
    return send(res, 200, {
      importedReviews,
      skippedReviews,
      importedActivities,
      skippedActivities,
      warnings,
    });
  }

  if (path === "/api/learning/activities" && method === "POST") {
    const body = await readBody(req);
    const date = text(body.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !cards.some((card) => card.date === date)) {
      return send(res, 409, { error: { code: "card_required", message: "缺少当日卡片" } });
    }
    const title = text(body.title);
    if (!title) return send(res, 400, { error: { code: "invalid_input" } });
    const knowledge = knowledgeFromBody(body);
    activities.push({
      id: `act-${++activitySeq}`,
      userId: OWNER,
      date,
      timezone: TIMEZONE,
      studyType: text(body.studyType),
      mainTopic: text(body.mainTopic),
      title,
      summary: text(body.summary),
      outcome: text(body.outcome),
      difficulty: text(body.difficulty),
      nextStep: text(body.nextStep),
      ...knowledge,
      saved: true,
      createdAt: new Date().toISOString(),
    });
    activities.sort((a, b) => a.date.localeCompare(b.date));
    return send(res, 201, { ok: true });
  }

  const activityMatch = path.match(/^\/api\/learning\/activities\/([^/]+)$/);
  if (activityMatch && method === "PUT") {
    const activity = activities.find((item) => item.id === activityMatch[1]);
    if (!activity) return send(res, 404, { error: { code: "not_found" } });
    const body = await readBody(req);
    const title = text(body.title);
    if (!title) return send(res, 400, { error: { code: "invalid_input" } });
    activity.studyType = text(body.studyType);
    activity.mainTopic = text(body.mainTopic);
    activity.title = title;
    activity.summary = text(body.summary);
    activity.outcome = text(body.outcome);
    activity.difficulty = text(body.difficulty);
    activity.nextStep = text(body.nextStep);
    if (
      Array.isArray(body.concepts) ||
      Array.isArray(body.papers) ||
      Array.isArray(body.relations)
    ) {
      Object.assign(activity, knowledgeFromBody(body));
    }
    return send(res, 200, { ok: true });
  }

  if (activityMatch && method === "DELETE") {
    const index = activities.findIndex((item) => item.id === activityMatch[1]);
    if (index < 0) return send(res, 404, { error: { code: "not_found" } });
    activities.splice(index, 1);
    return send(res, 200, { ok: true });
  }

  if (path === "/api/learning/nodes/merge" && method === "POST") {
    const body = await readBody(req);
    const source = nodes.get(text(body.sourceId));
    const target = nodes.get(text(body.targetId));
    if (!source || !target) return send(res, 404, { error: { code: "not_found" } });
    if (source.kind !== target.kind) return send(res, 400, { error: { code: "invalid_input" } });
    for (const activity of activities) {
      activity.conceptIds = [
        ...new Set(activity.conceptIds.map((id) => (id === source.id ? target.id : id))),
      ];
      activity.paperIds = [
        ...new Set(activity.paperIds.map((id) => (id === source.id ? target.id : id))),
      ];
      const nextRelations = [];
      const seen = new Set();
      for (const relation of activity.relations) {
        const relationSource = relation.source === source.id ? target.id : relation.source;
        const relationTarget = relation.target === source.id ? target.id : relation.target;
        if (relationSource === relationTarget) continue;
        const key = `${relationSource}|${relationTarget}|${relation.type}`;
        if (seen.has(key)) continue;
        seen.add(key);
        nextRelations.push({
          source: relationSource,
          target: relationTarget,
          type: relation.type,
        });
      }
      activity.relations = nextRelations;
    }
    nodes.delete(source.id);
    nodesByKey.delete(`${source.kind}:${source.normalized}`);
    return send(res, 200, { ok: true });
  }

  if (path === "/api/reports" && method === "GET") {
    const kind = url.searchParams.get("kind");
    const month = url.searchParams.get("month") ?? "";
    if (kind !== "month" || !/^\d{4}-\d{2}$/.test(month)) {
      return send(res, 400, { error: { code: "invalid_input" } });
    }
    const [year, monthNumber] = month.split("-").map(Number);
    const dayCount = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const dates = Array.from(
      { length: dayCount },
      (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`,
    );
    const byDate = new Map(cards.map((card) => [card.date, card]));
    const recorded = dates.map((date) => byDate.get(date)).filter(Boolean);
    const gradeCounts = { low: 0, normal: 0, good: 0, excellent: 0 };
    for (const card of recorded) gradeCounts[gradeId(card.score)] += 1;
    const average = recorded.length
      ? Number((recorded.reduce((sum, card) => sum + card.score, 0) / recorded.length).toFixed(1))
      : null;
    return send(res, 200, {
      report: {
        kind: "month",
        label: `${year} 年 ${monthNumber} 月`,
        rangeStart: dates[0],
        rangeEnd: dates[dates.length - 1],
        dayCount,
        recordedCount: recorded.length,
        average,
        gradeCounts,
        sources: dates.map((date) => {
          const card = byDate.get(date);
          return card
            ? {
                date,
                title: card.title,
                summary: card.summary,
                score: card.score,
                grade: gradeId(card.score),
              }
            : { date, title: "未复盘", score: null, grade: null };
        }),
        highlights: [...recorded]
          .sort(
            (a, b) =>
              b.score - a.score || String(b.updatedAt).localeCompare(String(a.updatedAt)),
          )
          .slice(0, 3),
      },
    });
  }

  const cardMatch = path.match(/^\/api\/cards\/(\d{4}-\d{2}-\d{2})$/);
  if (cardMatch && method === "PUT") {
    const date = cardMatch[1];
    const body = await readBody(req);
    const summary = text(body.summary);
    const score = Number(body.score);
    if (!summary || !Number.isFinite(score) || score < 0 || score > 10) {
      return send(res, 400, { error: { code: "invalid_input" } });
    }

    const context = reportContext(date);
    let cardSummary = summary;
    let aiComment = "";
    if (ai) {
      let report;
      try {
        report = await ai.generateReport(
          [{ role: "user", content: `当天记录：\n${summary}` }],
          context,
        );
      } catch {
        return send(res, 503, {
          error: { code: "ai_unavailable", message: "AI 服务暂时不可用。" },
        });
      }
      if (!report.summary || !report.review) {
        return send(res, 503, {
          error: { code: "ai_unavailable", message: "AI 服务暂时不可用。" },
        });
      }
      cardSummary = report.summary;
      aiComment = report.review;
    } else {
      const label = score >= 8 ? "优秀" : score >= 7 ? "良好" : score >= 6 ? "正常推进" : "低效";
      aiComment = `这段记录落在「${label}」这一档。${
        summary.length > 60
          ? "记录里有具体的事和下一步，回看时能顺着找到当时的节奏。"
          : "如果再补一点具体证据，回看时会更容易找到当天的线索。"
      }`;
    }

    const timestamp = new Date().toISOString();
    const cardTitle =
      cardSummary.split(/[。！？\n]/)[0]?.trim().slice(0, 60) || `${date} 复盘`;
    let card = cards.find((item) => item.date === date);
    if (card) {
      card.title = cardTitle;
      card.summary = cardSummary.slice(0, 5000);
      card.score = score;
      card.aiComment = aiComment;
      card.edited = true;
      card.updatedAt = timestamp;
    } else {
      card = {
        id: `card-${date}`,
        date,
        title: cardTitle,
        summary: cardSummary.slice(0, 5000),
        score,
        aiComment,
        entryMethod: "manual",
        sourceSessionId: null,
        edited: false,
        updatedAt: timestamp,
      };
      cards.push(card);
    }
    return send(res, 200, { card });
  }

  if (path === "/api/cards" && method === "GET") {
    const month = url.searchParams.get("month") ?? "";
    return send(res, 200, {
      cards: cards.filter((card) => card.date.startsWith(month)),
    });
  }

  if (path === "/api/sessions" && method === "POST") {
    const session = {
      id: `mock-session-${Date.now()}`,
      title: "新会话",
      review: false,
      saved: false,
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    sessions.unshift(session);
    return send(res, 201, { session });
  }

  const actionMatch = path.match(/^\/api\/sessions\/([^/]+)\/(start|finish)$/);
  if (actionMatch && method === "POST") {
    const session = sessions.find((item) => item.id === actionMatch[1]);
    if (!session) return send(res, 404, { error: { code: "not_found" } });

    if (actionMatch[2] === "start") {
      if (session.saved) return send(res, 409, { error: { code: "session_archived" } });
      if (!session.review) {
        const timestamp = new Date().toISOString();
        session.review = true;
        session.title = `${chineseDateLabel(TODAY)}复盘`;
        session.updatedAt = timestamp;
        session.messages.push({
          id: `msg-${Date.now()}-assistant`,
          role: "assistant",
          content:
            "开始今天的复盘吧。今天学习、科研或生活上做了什么？挑一两件最想记录的说就好，如果有笔记、实验结果或卡点，也可以一起告诉我。",
          createdAt: timestamp,
        });
      }
      return send(res, 200, { session });
    }

    if (session.saved) return send(res, 409, { error: { code: "session_archived" } });
    if (!session.review) return send(res, 409, { error: { code: "invalid_input" } });
    if (!session.messages.some((message) => message.role === "user")) {
      return send(res, 409, { error: { code: "invalid_input" } });
    }
    if (cards.some((card) => card.date === TODAY)) {
      return send(res, 409, { error: { code: "card_already_exists" } });
    }
    if (!ai) {
      return send(res, 503, {
        error: {
          code: "service_not_configured",
          message: "AI 服务尚未配置，请设置 AI_API_KEY、AI_API_BASE 和 AI_MODEL。",
        },
      });
    }

    const knownKnowledge = [...nodes.values()]
      .map((node) => (node.kind === "paper" ? `论文《${node.name}》` : node.name))
      .slice(0, 120);
    const messages = session.messages.map(({ role, content }) => ({ role, content }));

    let report;
    let extracted = [];
    try {
      [report, extracted] = await Promise.all([
        ai.generateReport(messages, reportContext(TODAY)),
        ai.extractActivities(messages, knownKnowledge).catch(() => []),
      ]);
    } catch (error) {
      const code = error instanceof AiError ? error.code : "ai_unavailable";
      return send(res, 503, {
        error: {
          code,
          message: code === "service_not_configured" ? "AI 服务尚未配置。" : "AI 服务暂时不可用。",
        },
      });
    }

    if (report.score === null || !report.review || !report.summary) {
      return send(res, 200, { session, card: null, report });
    }

    const timestamp = new Date().toISOString();
    const card = {
      id: `card-${TODAY}`,
      date: TODAY,
      title: clipReportTitle(report.summary),
      summary: report.summary,
      score: report.score,
      aiComment: report.review,
      entryMethod: "ai",
      sourceSessionId: session.id,
      edited: false,
      updatedAt: timestamp,
    };
    cards.push(card);

    for (const activity of extracted) {
      const knowledge = knowledgeFromBody(activity);
      activities.push({
        id: `act-${++activitySeq}`,
        userId: OWNER,
        date: TODAY,
        timezone: TIMEZONE,
        studyType: activity.studyType,
        mainTopic: activity.mainTopic,
        title: activity.title,
        summary: activity.summary,
        outcome: activity.outcome,
        difficulty: activity.difficulty,
        nextStep: activity.nextStep,
        ...knowledge,
        saved: true,
        createdAt: timestamp,
      });
    }
    reviews.push({
      id: `review-${TODAY}`,
      userId: OWNER,
      date: TODAY,
      timezone: TIMEZONE,
      title: clipReportTitle(report.summary),
      summary: report.summary,
      score: report.score,
      scoreReason: report.review,
      sourceText: "",
      saved: true,
      createdAt: timestamp,
    });
    activities.sort((a, b) => a.date.localeCompare(b.date));
    reviews.sort((a, b) => a.date.localeCompare(b.date));

    session.saved = true;
    session.review = false;
    session.summary = report.summary.slice(0, 2000);
    session.updatedAt = timestamp;
    session.messages.push({
      id: `msg-${Date.now()}-assistant`,
      role: "assistant",
      content: `今日复盘已整理到 ${chineseDateLabel(TODAY)} 的卡片。你可以在月历里继续查看或编辑。`,
      createdAt: timestamp,
    });
    return send(res, 201, { session, card, report });
  }

  const streamMatch = path.match(/^\/api\/sessions\/([^/]+)\/messages\/stream$/);
  if (streamMatch && method === "POST") {
    const session = sessions.find((item) => item.id === streamMatch[1]);
    if (!session) return send(res, 404, { error: { code: "not_found" } });
    const body = await readBody(req);
    const content = text(body.content);
    if (!content || content.length > 4000) {
      return send(res, 400, { error: { code: "invalid_input" } });
    }
    if (session.saved) return send(res, 409, { error: { code: "session_archived" } });

    const now = new Date().toISOString();
    session.messages.push({
      id: `msg-${Date.now()}-user`,
      role: "user",
      content,
      createdAt: now,
    });
    if (session.title === "新会话") {
      session.title = content.split(/[。！？\n]/)[0].slice(0, 60) || "新会话";
    }
    session.updatedAt = now;

    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-store",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });

    if (ai) {
      const controller = new AbortController();
      let finished = false;
      req.on("close", () => {
        if (!finished) controller.abort();
      });

      let full = "";
      try {
        for await (const delta of ai.streamReply(
          session.messages.map(({ role, content: text }) => ({ role, content: text })),
          Boolean(session.review && !session.saved),
          controller.signal,
          recentMemory(),
        )) {
          full += delta;
          sse(res, { delta });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const code = error instanceof AiError ? error.code : "ai_unavailable";
          sse(res, {
            error: {
              code,
              message:
                code === "service_not_configured"
                  ? "AI 服务尚未配置。"
                  : "AI 服务暂时不可用。",
            },
          });
        }
      }

      const aborted = controller.signal.aborted;
      const savedContent = (
        full.trim() + (aborted && full.trim() ? "\n\n（回复已中止）" : "")
      ).slice(0, 4000);
      if (savedContent) {
        session.messages.push({
          id: `msg-${Date.now()}-assistant`,
          role: "assistant",
          content: savedContent,
          createdAt: new Date().toISOString(),
        });
      }
      session.updatedAt = new Date().toISOString();
      finished = true;
      finishSse(res, session);
      return;
    }

    const reply = `我听到你说：「${content}」。这是本地 mock 的流式回复，用来验证逐字显示和“停止生成”。在 web/.env.local 配置 AI_API_KEY 后，这里会换成真实模型回复。`;

    let index = 0;
    let full = "";
    let finished = false;
    let aborted = false;
    const timer = setInterval(() => {
      if (aborted) return;
      const chunk = reply.slice(index, index + 4);
      if (!chunk) {
        clearInterval(timer);
        finished = true;
        session.messages.push({
          id: `msg-${Date.now()}-assistant`,
          role: "assistant",
          content: full,
          createdAt: new Date().toISOString(),
        });
        session.updatedAt = new Date().toISOString();
        finishSse(res, session);
        return;
      }
      index += 4;
      full += chunk;
      sse(res, { delta: chunk });
    }, 160);

    req.on("close", () => {
      if (finished) return;
      aborted = true;
      clearInterval(timer);
      if (full.trim()) {
        session.messages.push({
          id: `msg-${Date.now()}-partial`,
          role: "assistant",
          content: `${full}\n\n（回复已中止）`,
          createdAt: new Date().toISOString(),
        });
      }
    });
    return;
  }

  return send(res, 404, { error: { code: "not_found" } });
});

server.listen(8000, "127.0.0.1", () => {
  console.log("mock api listening on http://127.0.0.1:8000");
  console.log(
    ai
      ? `ai=real model=${AI_CONFIG.model}${AI_CONFIG.analysisModel ? ` analysis=${AI_CONFIG.analysisModel}` : ""}`
      : "ai=mock (web/.env.local 未配置 AI_API_KEY / AI_API_BASE / AI_MODEL)",
  );
  console.log(`activities=${activities.length} reviews=${reviews.length} nodes=${nodes.size}`);
});