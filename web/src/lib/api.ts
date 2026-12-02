import type {
  BootstrapPayload,
  DailyCard,
  FinishResult,
  ReviewReport,
  ReviewSession,
  SaveCardInput,
  UserProfile,
} from "@/src/types";
import { buildWeeklyReport } from "@/src/lib/weekly-report";
import { buildReport } from "@/src/lib/report";
import { parseDateKey } from "@/src/lib/date";
import type {
  LearningActivity,
  LearningActivityCreateInput,
  LearningActivityPatch,
  LearningImportResult,
  LearningRangeResponse,
  LearningReview,
} from "@/src/lib/learning/types";

const BASE = "/functions/v1/app/api";
const GUEST_STORAGE_KEY = "jianming_guest_id";
const GUEST_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function guestHeaders(): Record<string, string> {
  try {
    let id = window.localStorage.getItem(GUEST_STORAGE_KEY) ?? "";
    if (!GUEST_PATTERN.test(id)) {
      id = crypto.randomUUID();
      window.localStorage.setItem(GUEST_STORAGE_KEY, id);
    }
    return { "X-JM-Guest": id };
  } catch {
    return {};
  }
}

interface ApiErrorPayload {
  code?: string;
  message?: string;
  error?: string | { code?: string; message?: string };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 0, code = "request_failed") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

const ERROR_COPY: Record<string, string> = {
  login_required: "登录后才能同步你的复盘数据。",
  invalid_user_context: "登录状态已失效，请重新登录。",
  forbidden: "当前账号没有访问权限。",
  guest_only: "只有演示访客可以重置演示数据。",
  card_already_exists: "今天已经有一张卡片，可以直接查看或编辑。",
  card_required: "这一天还没有复盘卡片，请先创建卡片再添加活动。",
  invalid_input: "提交的内容不完整或格式不正确。",
  payload_too_large: "提交内容过长，请精简后再试。",
  message_too_long: "内容过长，请控制在 2000 字以内。",
  message_limit_reached: "今天的 AI 对话次数已用完，明天再来继续吧。",
  generation_limit_reached: "今天的 AI 生成次数已用完，明天再来继续吧。",
  service_not_configured: "服务端 AI 尚未配置，请先设置环境变量。",
  ai_unavailable: "AI 服务暂时不可用，请稍后再试。",
  database_not_configured: "数据库尚未连接。",
  database_credential_rejected: "数据库凭据不可用，请联系站点管理员。",
  not_found: "没有找到对应的记录。",
};

function friendlyMessage(code: string, fallback?: string): string {
  return ERROR_COPY[code] ?? fallback ?? "请求未完成，请稍后再试。";
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...guestHeaders(),
        ...init.headers,
      },
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    throw new ApiError("无法连接 Server Functions。", 0, "network_unavailable");
  }

  const contentType = response.headers.get("content-type") ?? "";
  let payload: ApiErrorPayload | T | null = null;
  if (contentType.includes("application/json")) {
    try {
      payload = (await response.json()) as ApiErrorPayload | T;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errorPayload = payload as ApiErrorPayload | null;
    const nested = errorPayload?.error;
    const code =
      typeof nested === "string"
        ? nested
        : nested?.code ?? errorPayload?.code ?? `http_${response.status}`;
    const message =
      typeof nested === "object" ? nested?.message : errorPayload?.message;
    throw new ApiError(
      friendlyMessage(code, message),
      response.status,
      code,
    );
  }

  if (!payload || typeof payload !== "object") {
    throw new ApiError("服务返回了无法识别的内容。", response.status, "invalid_response");
  }

  return payload as T;
}

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  return search.size ? `?${search.toString()}` : "";
}

export const api = {
  async bootstrap(from: string, to: string, timezone: string): Promise<BootstrapPayload> {
    return requestJson<BootstrapPayload>(`/state${query({ from, to, timezone })}`);
  },

  async createSession(): Promise<{ session: ReviewSession }> {
    return requestJson<{ session: ReviewSession }>("/sessions", {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  async updateProfile(displayName: string): Promise<{ profile: UserProfile }> {
    return requestJson<{ profile: UserProfile }>("/profile", {
      method: "PATCH",
      body: JSON.stringify({ displayName }),
    });
  },

  async resetDemo(): Promise<BootstrapPayload> {
    return requestJson<BootstrapPayload>("/demo/reset", {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  async startReview(sessionId: string): Promise<{ session: ReviewSession }> {
    return requestJson<{ session: ReviewSession }>(
      `/sessions/${encodeURIComponent(sessionId)}/start`,
      { method: "POST" },
    );
  },

  async sendMessage(
    sessionId: string,
    content: string,
  ): Promise<{ session: ReviewSession }> {
    return requestJson<{ session: ReviewSession }>(
      `/sessions/${encodeURIComponent(sessionId)}/messages`,
      {
        method: "POST",
        body: JSON.stringify({ content }),
      },
    );
  },

  async streamMessage(
    sessionId: string,
    content: string,
    onDelta: (delta: string) => void,
    signal?: AbortSignal,
  ): Promise<{ session?: ReviewSession }> {
    let response: Response;
    try {
      response = await fetch(
        `${BASE}/sessions/${encodeURIComponent(sessionId)}/messages/stream`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          signal,
          headers: {
            Accept: "text/event-stream",
            "Content-Type": "application/json",
            ...guestHeaders(),
          },
          body: JSON.stringify({ content }),
        },
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ApiError("无法连接 Server Functions。", 0, "network_unavailable");
    }

    if (!response.ok) {
      let code = `http_${response.status}`;
      let message = "请求未完成，请稍后再试。";
      try {
        const payload = (await response.json()) as ApiErrorPayload;
        const nested = payload?.error;
        code =
          typeof nested === "string"
            ? nested
            : nested?.code ?? payload?.code ?? code;
        message =
          (typeof nested === "object" ? nested?.message : payload?.message) ?? message;
      } catch {
        // Keep the generic message.
      }
      throw new ApiError(friendlyMessage(code, message), response.status, code);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new ApiError("服务返回了无法识别的内容。", response.status, "invalid_response");
    }
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";
        for (const block of blocks) {
          const line = block
            .split("\n")
            .map((item) => item.trim())
            .find((item) => item.startsWith("data:"));
          if (!line) continue;
          const data = line.slice(5).trim();
          if (!data || data === "[DONE]") continue;
          let payload:
            | {
                delta?: unknown;
                error?: { code?: string; message?: string };
                done?: boolean;
                session?: ReviewSession;
              }
            | null = null;
          try {
            payload = JSON.parse(data);
          } catch {
            continue;
          }
          if (!payload) continue;
          if (typeof payload.delta === "string" && payload.delta) {
            onDelta(payload.delta);
          }
          if (payload.error) {
            throw new ApiError(
              payload.error.message ??
                friendlyMessage(payload.error.code ?? "ai_unavailable"),
              0,
              payload.error.code ?? "ai_unavailable",
            );
          }
          if (payload.done) {
            return { session: payload.session };
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
    return {};
  },

  async finishReview(sessionId: string): Promise<FinishResult> {
    return requestJson<FinishResult>(
      `/sessions/${encodeURIComponent(sessionId)}/finish`,
      { method: "POST" },
    );
  },

  async saveCard(input: SaveCardInput): Promise<{ card: DailyCard }> {
    return requestJson<{ card: DailyCard }>(
      `/cards/${encodeURIComponent(input.date)}`,
      {
        method: "PUT",
        body: JSON.stringify({
          summary: input.summary,
          score: input.score,
        }),
      },
    );
  },

  async cardsForMonth(month: string): Promise<{ cards: DailyCard[] }> {
    return requestJson<{ cards: DailyCard[] }>(`/cards${query({ month })}`);
  },

  async weekReport(start: string): Promise<{ report: ReviewReport; cards: DailyCard[] }> {
    const range = buildWeeklyReport([], start);
    const months = [...new Set([range.rangeStart.slice(0, 7), range.rangeEnd.slice(0, 7)])];
    const results = await Promise.all(
      months.map((month) =>
        requestJson<{ cards: DailyCard[] }>(`/cards${query({ month })}`),
      ),
    );
    const cards = results.flatMap((result) => result.cards);
    return { report: buildWeeklyReport(cards, start), cards };
  },

  async monthReport(month: string): Promise<{ report: ReviewReport; cards: DailyCard[] }> {
    const { cards } = await api.cardsForMonth(month);
    const anchor = parseDateKey(`${month}-01`);
    return {
      report: buildReport(
        Object.fromEntries(cards.map((card) => [card.date, card])),
        { kind: "month", anchor, month: anchor },
      ),
      cards,
    };
  },

  async learningRange(from: string, to: string): Promise<LearningRangeResponse> {
    return requestJson<LearningRangeResponse>(`/learning${query({ from, to })}`);
  },

  async updateLearningActivity(
    id: string,
    input: LearningActivityPatch,
  ): Promise<{ ok: true }> {
    return requestJson<{ ok: true }>(`/learning/activities/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  async createLearningActivity(input: LearningActivityCreateInput): Promise<{ ok: true }> {
    return requestJson<{ ok: true }>("/learning/activities", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async deleteLearningActivity(id: string): Promise<{ ok: true }> {
    return requestJson<{ ok: true }>(`/learning/activities/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  async mergeKnowledgeNodes(sourceId: string, targetId: string): Promise<{ ok: true }> {
    return requestJson<{ ok: true }>("/learning/nodes/merge", {
      method: "POST",
      body: JSON.stringify({ sourceId, targetId }),
    });
  },

  async importLearning(input: {
    reviews: LearningReview[];
    activities: LearningActivity[];
    overwrite: boolean;
  }): Promise<LearningImportResult> {
    return requestJson<LearningImportResult>("/learning/import", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};