import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const XLSX = require("xlsx");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const workbookPath = resolve(root, "public/demo/学习记录_模拟数据.xlsx");
const outputPath = resolve(root, "functions/demo-seed.ts");

function text(value) {
  return String(value ?? "").trim();
}

function parseArray(value, column, id) {
  if (!text(value)) return [];
  try {
    const parsed = JSON.parse(String(value));
    if (!Array.isArray(parsed)) throw new Error("不是数组");
    return parsed;
  } catch (error) {
    throw new Error(`记录 ${id} 的“${column}”不是有效 JSON 数组：${error.message}`);
  }
}

const workbook = XLSX.readFile(workbookPath);
const sheet = workbook.Sheets["学习记录"];
if (!sheet) throw new Error("missing 学习记录 sheet");
const rows = XLSX.utils.sheet_to_json(sheet, { defval: null, raw: true });

const reviews = [];
const activities = [];

for (const row of rows) {
  const id = text(row["记录ID"]);
  if (!id || text(row["确认状态"]) !== "已保存") continue;
  const date = text(row["日期"]).slice(0, 10);
  const purpose = text(row["记录用途"]);

  if (purpose === "每日复盘") {
    const rawScore = row["AI评分"];
    const score =
      rawScore === null || rawScore === "" || rawScore === undefined ? null : Number(rawScore);
    reviews.push({
      id,
      date,
      title: text(row["标题"]) || `${date} 复盘`,
      summary: text(row["内容摘要"]),
      score: score === null ? null : Number(score.toFixed(1)),
      scoreReason: text(row["AI评价与评分依据"]),
      saved: true,
    });
    continue;
  }

  if (purpose !== "活动明细") continue;

  const concepts = parseArray(row["本次涉及的知识点"], "本次涉及的知识点", id).map((item) => ({
    name: text(item?.name),
  }));
  const papers = parseArray(row["关联论文"], "关联论文", id).map((item) => ({
    id: text(item?.id),
    name: text(item?.name),
    short: text(item?.short) || undefined,
    url: text(item?.url) || undefined,
  }));
  const projects = parseArray(row["关联项目"], "关联项目", id).map((item) => ({
    id: text(item?.id),
    name: text(item?.name),
  }));
  const relations = parseArray(row["知识关系"], "知识关系", id).map((item) => ({
    source: text(item?.source),
    sourceName: text(item?.sourceName) || text(item?.source),
    type: text(item?.type),
    target: text(item?.target),
    targetName: text(item?.targetName) || text(item?.target),
  }));

  activities.push({
    id,
    date,
    studyType: text(row["学习类型"]),
    mainTopic: text(row["主主题"]),
    title: text(row["标题"]),
    summary: text(row["内容摘要"]),
    projects,
    papers,
    concepts,
    relations,
    outcome: text(row["收获或成果"]),
    difficulty: text(row["困难或疑问"]),
    nextStep: text(row["下一步计划"]),
    saved: true,
  });
}

reviews.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
activities.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

const demoToday = "2026-11-28";
const keptReviews = reviews.filter((review) => review.date <= demoToday);
const keptActivities = activities.filter((activity) => activity.date <= demoToday);

if (keptReviews.length !== 28) throw new Error(`expected 28 reviews, got ${keptReviews.length}`);
if (keptActivities.length !== 36) throw new Error(`expected 36 activities, got ${keptActivities.length}`);

const average =
  keptReviews.reduce((sum, review) => sum + (review.score ?? 0), 0) /
  keptReviews.filter((review) => review.score !== null).length;

const body = `// Generated from public/demo/学习记录_模拟数据.xlsx by scripts/generate-demo-seed.mjs.
// Do not edit by hand.

export const DEMO_TODAY = "${demoToday}";

export const DEMO_REVIEWS = ${JSON.stringify(keptReviews, null, 2)} as const;

export const DEMO_ACTIVITIES = ${JSON.stringify(keptActivities, null, 2)} as const;

export const DEMO_SUMMARY = {
  reviews: ${keptReviews.length},
  activities: ${keptActivities.length},
  average: ${average.toFixed(3)},
  firstDate: "${keptReviews[0].date}",
  lastDate: "${keptReviews[keptReviews.length - 1].date}",
} as const;
`;

writeFileSync(outputPath, body, "utf8");
console.log("wrote", outputPath);
console.log("reviews", keptReviews.length, "activities", keptActivities.length, "average", average.toFixed(3));