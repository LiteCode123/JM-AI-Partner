import { REQUIRED_COLUMNS } from "@/src/lib/learning/constants";
import type {
  LearningActivity,
  LearningDataset,
  LearningPaper,
  LearningRef,
  LearningRelation,
  LearningReview,
  LearningSourceKind,
} from "@/src/lib/learning/types";

type SheetModule = typeof import("xlsx");
type Row = Record<string, unknown>;

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function dateKeyOf(value: unknown, XLSX: SheetModule): string {
  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
    return "";
  }
  if (value instanceof Date) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  }
  return text(value).slice(0, 10);
}

function decodeArray(value: unknown, column: string, id: string): unknown[] {
  if (!text(value)) return [];
  try {
    const parsed = JSON.parse(String(value));
    if (!Array.isArray(parsed)) throw new Error("不是数组");
    return parsed;
  } catch (error) {
    throw new Error(`记录 ${id} 的“${column}”不是有效 JSON 数组：${(error as Error).message}`);
  }
}

function decodeSource(value: unknown, fallback: string): string {
  const raw = text(value);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as { text?: unknown };
    return typeof parsed.text === "string" ? parsed.text : fallback;
  } catch {
    return raw;
  }
}

function refs(value: unknown, column: string, id: string): LearningRef[] {
  return decodeArray(value, column, id).map((item) => {
    const ref = item as { id?: unknown; name?: unknown };
    const refId = text(ref?.id);
    const refName = text(ref?.name);
    if (!refId || !refName) throw new Error(`记录 ${id} 的“${column}”缺少 id 或 name。`);
    return { id: refId, name: refName };
  });
}

function papersOf(value: unknown, id: string): LearningPaper[] {
  return decodeArray(value, "关联论文", id).map((item) => {
    const ref = item as { id?: unknown; name?: unknown; short?: unknown; url?: unknown };
    const refId = text(ref?.id);
    const refName = text(ref?.name);
    if (!refId || !refName) throw new Error(`记录 ${id} 的“关联论文”缺少 id 或 name。`);
    return {
      id: refId,
      name: refName,
      short: text(ref?.short) || undefined,
      url: text(ref?.url) || undefined,
    };
  });
}

function relationsOf(value: unknown, id: string): LearningRelation[] {
  return decodeArray(value, "知识关系", id).map((item) => {
    const relation = item as Record<string, unknown>;
    const source = text(relation.source);
    const target = text(relation.target);
    const type = text(relation.type);
    if (!source || !target || !type) {
      throw new Error(`记录 ${id} 的“知识关系”缺少 source/target/type。`);
    }
    return {
      source,
      sourceName: text(relation.sourceName) || source,
      type,
      target,
      targetName: text(relation.targetName) || target,
    };
  });
}

export async function parseLearningWorkbook(
  buffer: ArrayBuffer,
  label: string,
  kind: LearningSourceKind = "excel",
): Promise<LearningDataset> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
  const sheet = workbook.Sheets["学习记录"];
  if (!sheet) throw new Error("Excel 缺少“学习记录”工作表。");

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: null,
    raw: true,
  });
  const headers = (matrix[0] ?? []).map((value) => text(value));
  const missing = REQUIRED_COLUMNS.filter((column) => !headers.includes(column));
  if (missing.length) throw new Error(`缺少表头：${missing.join("、")}`);

  const rows = XLSX.utils.sheet_to_json<Row>(sheet, { defval: null, raw: true });
  const ids = new Set<string>();
  const reviewDays = new Set<string>();
  const activities: LearningActivity[] = [];
  const reviews: LearningReview[] = [];

  for (const row of rows) {
    const id = text(row["记录ID"]);
    if (!id) continue;
    if (ids.has(id)) throw new Error(`重复记录ID：${id}`);
    ids.add(id);

    const userId = text(row["用户ID"]);
    const date = dateKeyOf(row["日期"], XLSX);
    if (!userId || !DATE_KEY.test(date) || Number.isNaN(Date.parse(date))) {
      throw new Error(`用户或日期无效：${id}`);
    }

    const purpose = text(row["记录用途"]);
    if (purpose !== "活动明细" && purpose !== "每日复盘") {
      throw new Error(`记录用途无效：${id}`);
    }

    const saved = text(row["确认状态"]) === "已保存";
    const timezone = text(row["用户时区"]) || "Asia/Shanghai";
    const createdAt = text(row["创建时间"]);
    const summary = text(row["内容摘要"]);

    if (purpose === "活动明细") {
      activities.push({
        id,
        userId,
        date,
        timezone,
        studyType: text(row["学习类型"]),
        mainTopic: text(row["主主题"]),
        title: text(row["标题"]),
        summary,
        projects: refs(row["关联项目"], "关联项目", id),
        papers: papersOf(row["关联论文"], id),
        concepts: refs(row["本次涉及的知识点"], "本次涉及的知识点", id),
        relations: relationsOf(row["知识关系"], id),
        outcome: text(row["收获或成果"]),
        difficulty: text(row["困难或疑问"]),
        nextStep: text(row["下一步计划"]),
        sourceText: decodeSource(row["来源与原始输入"], "未记录原始输入。"),
        saved,
        createdAt,
      });
      continue;
    }

    const rawScore = row["AI评分"];
    const score =
      rawScore === null || rawScore === "" || rawScore === undefined ? null : Number(rawScore);
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > 10)) {
      throw new Error(`评分须为 0–10 或留空：${id}`);
    }
    if (saved) {
      const dayKey = `${userId}|${date}`;
      if (reviewDays.has(dayKey)) {
        throw new Error(`同一用户同一天存在多条已保存复盘：${dayKey}`);
      }
      reviewDays.add(dayKey);
    }

    reviews.push({
      id,
      userId,
      date,
      timezone,
      title: text(row["标题"]) || `${date} 复盘`,
      summary,
      score,
      scoreReason: text(row["AI评价与评分依据"]),
      sourceText: decodeSource(row["来源与原始输入"], "本条为复盘汇总。"),
      saved,
      createdAt,
    });
  }

  activities.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  reviews.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const savedRows = [
    ...activities.filter((item) => item.saved),
    ...reviews.filter((item) => item.saved),
  ];
  if (!savedRows.length) throw new Error("Excel 没有已保存的记录。");

  const users = [...new Set(savedRows.map((item) => item.userId))].sort();
  const dates = savedRows.map((item) => item.date).sort();

  return {
    activities,
    reviews,
    users,
    userNames: Object.fromEntries(users.map((id) => [id, id])),
    minDate: dates[0],
    maxDate: dates[dates.length - 1],
    label,
    kind,
    loadedAt: new Date().toISOString(),
  };
}