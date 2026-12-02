import {
  ACTIVITY_EXTRACTION_SYSTEM,
  DAILY_REPORT_SYSTEM,
  REVIEW_CHAT_SYSTEM,
} from "./prompts.ts";

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ReportResult {
  raw: string;
  score: number | null;
  grade: string | null;
  review: string;
  summary: string;
  missing: string[];
}

export interface ReviewActivityAnalysis {
  studyType: string;
  mainTopic: string;
  title: string;
  summary: string;
  outcome: string;
  difficulty: string;
  nextStep: string;
  concepts: Array<{ name: string }>;
  papers: Array<{ name: string; short?: string; url?: string }>;
  relations: Array<{ source: string; type: string; target: string }>;
}

const STUDY_TYPES = new Set([
  "知识学习",
  "论文阅读",
  "论文复现",
  "编程实践",
  "实验研究",
  "习题练习",
  "其他",
]);

export class AiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status = 503) {
    super(code);
    this.name = "AiError";
    this.code = code;
    this.status = status;
  }
}

interface AiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  analysisModel?: string;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
}

const CHAT_SYSTEM = `你是「渐明」，一个安静、可靠的个人成长伙伴。
回答关于学习、科研和日常记录的问题。表达简洁、具体、温和，不空泛鼓励，不虚构事实。
如果用户想记录今天，可以邀请对方开启今日复盘。最多 180 个汉字，不使用 Markdown 标题。`;

function assertConfig(config: AiConfig): void {
  if (!config.apiKey || !config.baseUrl || !config.model) {
    throw new AiError("service_not_configured", 503);
  }
  try {
    const url = new URL(config.baseUrl);
    if (url.protocol !== "https:" && url.hostname !== "127.0.0.1") {
      throw new Error("unsafe_base_url");
    }
  } catch {
    throw new AiError("service_not_configured", 503);
  }
}

function cleanMessages(messages: AiMessage[], limit = 20): AiMessage[] {
  return messages
    .filter((message) => message.content.trim())
    .slice(-limit)
    .map((message) => ({
      role: message.role,
      content: message.content.trim().slice(0, 4000),
    }));
}

async function completion(
  config: AiConfig,
  system: string,
  messages: AiMessage[],
  maxTokens: number,
  model = config.model,
  limit = 20,
  temperature = 0.5,
): Promise<string> {
  assertConfig(config);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35_000);

  try {
    const response = await fetch(`${config.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [{ role: "system", content: system }, ...cleanMessages(messages, limit)],
      }),
      signal: controller.signal,
    });

    if (!response.ok) throw new AiError("ai_unavailable", 503);

    const payload = (await response.json()) as ChatCompletionResponse;
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new AiError("ai_unavailable", 503);
    }
    return content.trim();
  } catch (error) {
    if (error instanceof AiError) throw error;
    throw new AiError("ai_unavailable", 503);
  } finally {
    clearTimeout(timer);
  }
}

function extractJson(raw: string): unknown {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new AiError("ai_unavailable", 503);
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new AiError("ai_unavailable", 503);
  }
}

function clipText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function deriveGrade(score: number): string {
  if (score >= 8) return "优秀";
  if (score >= 7) return "良好";
  if (score >= 6) return "正常推进";
  return "低效";
}

export function parseReportText(raw: string): ReportResult {
  const text = String(raw ?? "").replace(/\*\*/g, "").trim();
  const scoreMatch = text.match(
    /(?:^|\n)\s*今日评分\s*[｜|:：]\s*(\d{1,2}(?:\.\d+)?)\s*分(?:\s*[·・•\-—]\s*([^\n]+))?/,
  );

  let score: number | null = null;
  let grade: string | null = null;
  if (scoreMatch) {
    const value = Number(scoreMatch[1]);
    if (Number.isFinite(value) && value >= 0 && value <= 10) {
      score = Number(value.toFixed(1));
      grade = (scoreMatch[2] ?? "").trim() || deriveGrade(score);
    }
  }

  const summaryPattern = /(?:^|\n)\s*今日摘要\s*[｜|:：]\s*/g;
  let summaryMatch: RegExpExecArray | null = null;
  for (let match = summaryPattern.exec(text); match; match = summaryPattern.exec(text)) {
    summaryMatch = match;
  }
  const summaryStart = summaryMatch?.index ?? -1;
  const summary = summaryMatch
    ? text.slice(summaryStart + summaryMatch[0].length).trim()
    : "";

  const bodyStart = scoreMatch
    ? (scoreMatch.index ?? 0) + scoreMatch[0].length
    : 0;
  const bodyEnd = summaryStart >= 0 ? summaryStart : text.length;
  const review = text
    .slice(bodyStart, bodyEnd)
    .replace(/^[\s\-—–·]+|[\s\-—–·]+$/g, "")
    .trim();

  const missing: string[] = [];
  if (score === null) missing.push("今日评分");
  if (!review) missing.push("自然评价");
  if (!summary) missing.push("今日摘要");

  return {
    raw: String(raw ?? "").trim(),
    score,
    grade,
    review,
    summary,
    missing,
  };
}

export function parseConcepts(value: unknown): Array<{ name: string }> {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const concepts: Array<{ name: string }> = [];
  for (const item of value.slice(0, 8)) {
    const name =
      typeof item === "string"
        ? item.trim().slice(0, 120)
        : clipText((item as { name?: unknown })?.name, 120);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    concepts.push({ name });
  }
  return concepts;
}

export function parsePapers(
  value: unknown,
): Array<{ name: string; short?: string; url?: string }> {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const papers: Array<{ name: string; short?: string; url?: string }> = [];
  for (const item of value.slice(0, 4)) {
    const record = (item ?? {}) as { name?: unknown; short?: unknown; url?: unknown };
    const name = clipText(record.name, 300);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const url = clipText(record.url, 500);
    papers.push({
      name,
      short: clipText(record.short, 120) || undefined,
      url: /^https?:\/\//.test(url) ? url : undefined,
    });
  }
  return papers;
}

export function parseRelations(
  value: unknown,
): Array<{ source: string; type: string; target: string }> {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const relations: Array<{ source: string; type: string; target: string }> = [];
  for (const item of value.slice(0, 12)) {
    const record = (item ?? {}) as { source?: unknown; type?: unknown; target?: unknown };
    const source = clipText(record.source, 120);
    const target = clipText(record.target, 120);
    const type = clipText(record.type, 40);
    if (!source || !target || !type || source === target) continue;
    const key = `${source}|${type}|${target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    relations.push({ source, type, target });
  }
  return relations;
}

function parseActivities(value: unknown): ReviewActivityAnalysis[] {
  if (!Array.isArray(value)) return [];
  const activities: ReviewActivityAnalysis[] = [];
  for (const item of value.slice(0, 3)) {
    const record = (item ?? {}) as Record<string, unknown>;
    const summary = clipText(record.summary, 1200);
    const title =
      clipText(record.title, 120) ||
      summary.split(/[。！？；\n]/)[0]?.trim().slice(0, 60) ||
      "";
    if (!title && !summary) continue;
    const studyType = clipText(record.studyType, 40);
    activities.push({
      studyType: STUDY_TYPES.has(studyType) ? studyType : "其他",
      mainTopic: clipText(record.mainTopic, 60),
      title: title || "学习记录",
      summary,
      outcome: clipText(record.outcome, 1000),
      difficulty: clipText(record.difficulty, 1000),
      nextStep: clipText(record.nextStep, 1000),
      concepts: parseConcepts(record.concepts),
      papers: parsePapers(record.papers),
      relations: parseRelations(record.relations),
    });
  }
  return activities;
}

function withMemory(system: string, memory: string[]): string {
  const items = memory.map((item) => item.trim()).filter(Boolean).slice(0, 5);
  if (!items.length) return system;
  return `${system}

用户近期复盘摘要（只作为理解背景，不要照搬原文，也不要编造未提及的事实）：
${items.map((item, index) => `${index + 1}. ${item}`).join("\n")}`;
}

export function createAiService(config: AiConfig) {
  return {
    async reply(messages: AiMessage[], inReview: boolean, memory: string[] = []): Promise<string> {
      return completion(
        config,
        withMemory(inReview ? REVIEW_CHAT_SYSTEM : CHAT_SYSTEM, memory),
        messages,
        500,
      );
    },

    async *streamReply(
      messages: AiMessage[],
      inReview: boolean,
      signal: AbortSignal | undefined,
      memory: string[] = [],
    ): AsyncGenerator<string> {
      assertConfig(config);
      const response = await fetch(`${config.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          temperature: 0.5,
          max_tokens: 500,
          stream: true,
          messages: [
            {
              role: "system",
              content: withMemory(inReview ? REVIEW_CHAT_SYSTEM : CHAT_SYSTEM, memory),
            },
            ...cleanMessages(messages),
          ],
        }),
        signal,
      });
      if (!response.ok || !response.body) throw new AiError("ai_unavailable", 503);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const raw of lines) {
            const line = raw.trim();
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            try {
              const payload = JSON.parse(data) as {
                choices?: Array<{ delta?: { content?: unknown } }>;
              };
              const delta = payload.choices?.[0]?.delta?.content;
              if (typeof delta === "string" && delta) yield delta;
            } catch {
              // Ignore keep-alive or non-JSON chunks.
            }
          }
        }
      } finally {
        reader.releaseLock();
      }
    },

    async generateReport(messages: AiMessage[], context: string): Promise<ReportResult> {
      const raw = await completion(
        config,
        `${DAILY_REPORT_SYSTEM}\n\n${context}`,
        [
          ...messages,
          {
            role: "user",
            content:
              "用户已点击『结束并生成日报』。请综合以上本次复盘的完整聊天内容，按内置规则直接生成复盘结果。",
          },
        ],
        2000,
        config.analysisModel ?? config.model,
        100,
        0.2,
      );
      return parseReportText(raw);
    },

    async extractActivities(
      messages: AiMessage[],
      knownKnowledge: string[] = [],
    ): Promise<ReviewActivityAnalysis[]> {
      const transcript = messages
        .filter((message) => message.role === "user")
        .map((message, index) => `用户 ${index + 1}：${message.content}`)
        .join("\n");
      if (!transcript.trim()) return [];

      const knownBlock = knownKnowledge.length
        ? `\n\n已有知识名称（优先复用；没有合适依据时不要强行关联）：\n${knownKnowledge
            .slice(0, 80)
            .join("、")}`
        : "";

      const raw = await completion(
        config,
        `${ACTIVITY_EXTRACTION_SYSTEM}${knownBlock}`,
        [{ role: "user", content: `今天的对话记录：\n${transcript.slice(0, 12_000)}` }],
        1800,
        config.analysisModel ?? config.model,
        20,
        0.2,
      );
      const value = extractJson(raw) as Record<string, unknown>;
      return parseActivities(value.activities);
    },
  };
}

export type AiService = ReturnType<typeof createAiService>;