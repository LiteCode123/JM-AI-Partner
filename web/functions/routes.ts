import {
  AiError,
  type AiService,
  type AiMessage,
  parseConcepts,
  parsePapers,
  parseRelations,
  parseReportText,
} from "./ai.ts";
import {
  persistLearningActivities,
  replaceActivityKnowledge,
} from "./memory.ts";
import { importLearningData } from "./import.ts";
import {
  DEMO_TIMEZONE,
  DEMO_TODAY,
  GUEST_COOKIE,
  GUEST_COOKIE_MAX_AGE,
  ensureDemoSeeded,
  resetDemoData,
} from "./demo.ts";

export interface DemoLimits {
  messagesPerDay: number;
  generationsPerDay: number;
  maxInputChars: number;
}

const DEFAULT_LIMITS: DemoLimits = {
  messagesPerDay: 20,
  generationsPerDay: 5,
  maxInputChars: 2000,
};

interface AppOptions {
  db: any;
  requireUser: (ctx: any) => { id: string; name?: string } | null;
  BackendError: new (code: string, status?: number) => Error;
  ai: AiService;
  now?: () => Date;
  limits?: Partial<DemoLimits>;
}

interface ProfileRow {
  owner_id: string;
  display_name: string;
  timezone: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY = /^\d{4}-\d{2}$/;
const ENTRY_METHODS = new Set(["ai", "manual"]);

interface Identity {
  user: { id: string; name?: string };
  guest: boolean;
  setCookie: string | null;
}

function jsonResponse(
  value: unknown,
  status = 200,
  extra: Record<string, string> = {},
): Response {
  return Response.json(value, {
    status,
    headers: { "cache-control": "private, no-store", ...extra },
  });
}

function guestHeaderValue(request: Request): string | null {
  const value = request.headers.get("x-jm-guest")?.trim() ?? "";
  return UUID.test(value) ? value.toLowerCase() : null;
}

function guestCookieValue(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== GUEST_COOKIE) continue;
    const value = decodeURIComponent(rest.join("=").trim());
    return UUID.test(value) ? value : null;
  }
  return null;
}

function guestCookieHeader(request: Request, id: string): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${GUEST_COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${GUEST_COOKIE_MAX_AGE}${secure}`;
}

function resolveIdentity(
  ctx: any,
  request: Request,
  requireUser: AppOptions["requireUser"],
): Identity {
  let user: { id: string; name?: string } | null = null;
  try {
    user = requireUser(ctx);
  } catch (error: any) {
    const status = Number(error?.status ?? 0);
    const code = String(error?.code ?? "");
    if (code !== "login_required" && status !== 401) throw error;
  }

  if (user && typeof user.id === "string" && user.id) {
    return { user, guest: false, setCookie: null };
  }

  const existing = guestHeaderValue(request) ?? guestCookieValue(request);
  if (existing) {
    return {
      user: { id: `guest:${existing}`, name: "演示访客" },
      guest: true,
      setCookie: guestCookieHeader(request, existing),
    };
  }
  const id = crypto.randomUUID();
  return {
    user: { id: `guest:${id}`, name: "演示访客" },
    guest: true,
    setCookie: guestCookieHeader(request, id),
  };
}

function isValidTimezone(value: string): boolean {
  if (!value || value.length > 80) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function parseDateKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDaysKey(key: string, amount: number): string {
  const date = parseDateKey(key);
  date.setUTCDate(date.getUTCDate() + amount);
  return toDateKey(date);
}

function startOfWeekKey(key: string): string {
  const day = parseDateKey(key).getUTCDay();
  return addDaysKey(key, -((day + 6) % 7));
}

function endOfMonthKey(month: string): string {
  const [year, value] = month.split("-").map(Number);
  return toDateKey(new Date(Date.UTC(year, value, 0, 12)));
}

function daysInRange(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let cursor = from; cursor <= to; cursor = addDaysKey(cursor, 1)) {
    dates.push(cursor);
  }
  return dates;
}

function localToday(timezone: string, now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function chineseDateLabel(key: string): string {
  const date = parseDateKey(key);
  return `${date.getUTCMonth() + 1} 月 ${date.getUTCDate()} 日`;
}

function numericLabel(key: string): string {
  return key.slice(5).replace("-", ".");
}

function weekdayLabel(key: string): string {
  return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][parseDateKey(key).getUTCDay()];
}

function gradeFor(score: number): "low" | "normal" | "good" | "excellent" {
  if (score >= 8) return "excellent";
  if (score >= 7) return "good";
  if (score >= 6) return "normal";
  return "low";
}

function gradeLabel(score: number): string {
  return { low: "低效", normal: "正常推进", good: "良好", excellent: "优秀" }[gradeFor(score)];
}

function clipTitle(summary: string): string {
  const firstLine = summary.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "每日记录";
  return firstLine.slice(0, 60);
}

function clipReportTitle(summary: string): string {
  const firstLine = summary.split(/[。！？；\n]/)[0]?.trim() || summary.trim();
  return (firstLine || "每日复盘").slice(0, 28);
}

function reportContext(date: string): string {
  const weekday = weekdayLabel(date);
  const day = parseDateKey(date).getUTCDay();
  const kind = day === 0 || day === 6 ? "休息日" : "工作日";
  return `本次复盘日期：${date}（${weekday}）。按默认安排，这一天是${kind}。如果用户在对话中提到考试、值班、请假或其他特殊安排，以用户的说明为准。`;
}

function mapCard(row: any): Record<string, unknown> {
  const rawComment = row.ai_comment ? String(row.ai_comment) : "";
  const report = rawComment ? parseReportText(rawComment) : null;
  return {
    id: String(row.id),
    date: String(row.local_date),
    title: String(row.title),
    summary: String(row.summary),
    score: Number(row.score),
    aiComment: report && report.score !== null ? report.review || rawComment : rawComment,
    entryMethod: ENTRY_METHODS.has(row.entry_method) ? row.entry_method : "manual",
    sourceSessionId: row.source_session_id ? String(row.source_session_id) : null,
    edited: Boolean(row.edited),
    updatedAt: String(row.updated_at),
  };
}

function mapMessage(row: any) {
  return {
    id: String(row.id),
    role: row.role === "user" ? "user" : "assistant",
    content: String(row.content),
    createdAt: String(row.created_at),
  };
}

function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapProjects(value: unknown): Array<{ id: string; name: string }> {
  return parseJsonArray(value)
    .map((item) => item as { id?: unknown; name?: unknown })
    .map((item) => ({ id: String(item?.id ?? ""), name: String(item?.name ?? "") }))
    .filter((item) => item.id && item.name);
}

function readKnowledge(input: Record<string, unknown>) {
  return {
    concepts: parseConcepts(input.concepts),
    papers: parsePapers(input.papers),
    relations: parseRelations(input.relations),
  };
}

function mapSession(row: any, messages: unknown[] = []) {
  return {
    id: String(row.id),
    title: String(row.title),
    review: Boolean(row.review_started),
    saved: Boolean(row.saved),
    messages,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function buildReport(kind: "week" | "month", from: string, to: string, cards: any[]) {
  const periodDates = daysInRange(from, to);
  const byDate = new Map(cards.map((card) => [String(card.local_date), card]));
  const recorded = periodDates.map((date) => byDate.get(date)).filter(Boolean) as any[];
  const scores = recorded.map((card) => Number(card.score));
  const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  const gradeCounts = { low: 0, normal: 0, good: 0, excellent: 0 };
  for (const score of scores) gradeCounts[gradeFor(score)] += 1;
  const highlights = [...recorded]
    .sort((a, b) => Number(b.score) - Number(a.score) || String(b.updated_at).localeCompare(String(a.updated_at)))
    .slice(0, 3)
    .map(mapCard);
  const sources = periodDates.map((date) => {
    const card = byDate.get(date);
    return card
      ? {
          date,
          title: String(card.title),
          score: Number(card.score),
          grade: gradeFor(Number(card.score)),
        }
      : { date, title: "未复盘", score: null, grade: null };
  });

  return {
    kind,
    label:
      kind === "week"
        ? `${numericLabel(from)} – ${numericLabel(to)}`
        : `${from.slice(0, 4)} 年 ${Number(from.slice(5, 7))} 月`,
    rangeStart: from,
    rangeEnd: to,
    dayCount: periodDates.length,
    recordedCount: recorded.length,
    average: average === null ? null : Number(average.toFixed(1)),
    gradeCounts,
    sources,
    highlights,
  };
}

export function createApplication({
  db,
  requireUser,
  BackendError,
  ai,
  now = () => new Date(),
  limits: limitOverrides,
}: AppOptions) {
  const limits: DemoLimits = { ...DEFAULT_LIMITS, ...limitOverrides };
  const fail: (code: string, status: number) => never = (code, status) => {
    throw new BackendError(code, status);
  };

  function rowsOf(result: any): any[] {
    if (result?.error) {
      const status = Number.isInteger(result.error.status) ? result.error.status : 503;
      throw new BackendError("database_unavailable", status >= 500 ? 503 : status);
    }
    return Array.isArray(result?.data) ? result.data : [];
  }
  const rows = rowsOf;

  async function recentSessionMemory(userId: string): Promise<string[]> {
    const memoryRows = rows(
      await db
        .from("review_sessions")
        .select("title,summary")
        .eq("owner_id", userId)
        .order("updated_at", { ascending: false })
        .limit(8),
    );
    return memoryRows
      .filter((row: any) => String(row.summary ?? "").trim())
      .slice(0, 5)
      .map((row: any) => `${String(row.title)}：${String(row.summary).slice(0, 600)}`);
  }

  async function body(request: Request, maxBytes = 12_288): Promise<Record<string, unknown>> {
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      return fail("invalid_input", 415);
    }
    const reader = request.body?.getReader();
    if (!reader) return fail("invalid_input", 400);
    let size = 0;
    const chunks: Uint8Array[] = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxBytes) {
          await reader.cancel();
          return fail("payload_too_large", 413);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    try {
      const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (!value || typeof value !== "object" || Array.isArray(value)) return fail("invalid_input", 400);
      return value as Record<string, unknown>;
    } catch {
      return fail("invalid_input", 400);
    }
  }

  async function ensureProfile(
    user: { id: string; name?: string },
    requestedTimezone: string | null,
    guest: boolean,
  ): Promise<ProfileRow> {
    const found = rows(
      await db
        .from("profiles")
        .select("owner_id,display_name,timezone")
        .eq("owner_id", user.id)
        .limit(1),
    );

    const timezone = guest
      ? DEMO_TIMEZONE
      : requestedTimezone && isValidTimezone(requestedTimezone)
        ? requestedTimezone
        : found[0]?.timezone && isValidTimezone(String(found[0].timezone))
          ? String(found[0].timezone)
          : "Asia/Shanghai";

    if (!found.length) {
      const displayName = guest
        ? "演示访客"
        : (user.name ?? "").replace(/[\u0000\r\n]/g, "").trim().slice(0, 128) || "我";
      const inserted = await db.from("profiles").insert({
        owner_id: user.id,
        display_name: displayName,
        timezone,
        created_at: now().toISOString(),
        updated_at: now().toISOString(),
      });
      if (inserted?.error) {
        const retry = rows(
          await db
            .from("profiles")
            .select("owner_id,display_name,timezone")
            .eq("owner_id", user.id)
            .limit(1),
        );
        if (!retry.length) fail("database_unavailable", 503);
        return retry[0] as ProfileRow;
      }
      return { owner_id: user.id, display_name: displayName, timezone };
    }

    const profile = found[0] as ProfileRow;
    const displayName = guest ? "演示访客" : profile.display_name;
    if (profile.timezone !== timezone || profile.display_name !== displayName) {
      const updated = rows(
        await db
          .from("profiles")
          .update({ timezone, display_name: displayName, updated_at: now().toISOString() })
          .eq("owner_id", user.id)
          .select("owner_id,display_name,timezone"),
      );
      return (updated[0] ?? { ...profile, timezone, display_name: displayName }) as ProfileRow;
    }

    return profile;
  }

  async function loadSession(userId: string, sessionId: string) {
    const found = rows(
      await db
        .from("review_sessions")
        .select("id,title,review_started,saved,created_at,updated_at")
        .eq("id", sessionId)
        .eq("owner_id", userId)
        .limit(1),
    );
    if (!found.length) fail("not_found", 404);

    const messages = rows(
      await db
        .from("session_messages")
        .select("id,role,content,created_at")
        .eq("session_id", sessionId)
        .eq("owner_id", userId)
        .order("created_at", { ascending: true })
        .limit(500),
    ).map(mapMessage);

    return { row: found[0], session: mapSession(found[0], messages) };
  }

  async function insertMessage(
    userId: string,
    sessionId: string,
    role: "user" | "assistant",
    content: string,
    createdAt: string,
  ) {
    rows(
      await db.from("session_messages").insert({
        id: crypto.randomUUID(),
        owner_id: userId,
        session_id: sessionId,
        role,
        content,
        created_at: createdAt,
      }),
    );
  }

  async function findCard(userId: string, date: string) {
    const found = rows(
      await db
        .from("daily_cards")
        .select("id,source_session_id,entry_method")
        .eq("owner_id", userId)
        .eq("local_date", date)
        .limit(1),
    );
    return found[0] ?? null;
  }

  async function deleteActivitiesForCard(userId: string, cardId: string): Promise<void> {
    const ids = rows(
      await db
        .from("learning_activities")
        .select("id")
        .eq("card_id", cardId)
        .eq("owner_id", userId)
        .limit(100),
    ).map((row: any) => String(row.id));
    if (!ids.length) return;
    for (const id of ids) {
      await db
        .from("activity_knowledge")
        .delete()
        .eq("owner_id", userId)
        .eq("activity_id", id);
      await db
        .from("knowledge_relations")
        .delete()
        .eq("owner_id", userId)
        .eq("activity_id", id);
      await db.from("learning_activities").delete().eq("owner_id", userId).eq("id", id);
    }
  }

  function mapAiError(error: unknown): never {
    if (error instanceof AiError) throw new BackendError(error.code, error.status);
    throw error;
  }

  async function consumeQuota(
    userId: string,
    kind: "message" | "generation",
    max: number,
    code: string,
  ): Promise<void> {
    const dayKey = localToday(DEMO_TIMEZONE, now());
    const used = rows(
      await db
        .from("usage_events")
        .select("id")
        .eq("owner_id", userId)
        .eq("kind", kind)
        .eq("day_key", dayKey)
        .limit(max),
    );
    if (used.length >= max) fail(code, 429);
    const inserted = await db.from("usage_events").insert({
      id: crypto.randomUUID(),
      owner_id: userId,
      kind,
      day_key: dayKey,
      created_at: now().toISOString(),
    });
    if (inserted?.error) fail("database_unavailable", 503);
  }

  async function loadState(
    userId: string,
    profile: ProfileRow,
    today: string,
    from: string,
    to: string,
  ) {
    const cards = rows(
      await db
        .from("daily_cards")
        .select("id,local_date,title,summary,score,ai_comment,entry_method,source_session_id,edited,updated_at")
        .eq("owner_id", userId)
        .gte("local_date", from)
        .lte("local_date", to)
        .order("local_date", { ascending: true })
        .limit(200),
    ).map(mapCard);

    const sessionRows = rows(
      await db
        .from("review_sessions")
        .select("id,title,review_started,saved,created_at,updated_at")
        .eq("owner_id", userId)
        .order("updated_at", { ascending: false })
        .limit(20),
    );

    const sessionIds = sessionRows.map((row: any) => String(row.id));
    const sessionIdSet = new Set(sessionIds);
    const messageRows = sessionIds.length
      ? rows(
          await db
            .from("session_messages")
            .select("id,session_id,role,content,created_at")
            .eq("owner_id", userId)
            .order("created_at", { ascending: true })
            .limit(600),
        ).filter((row: any) => sessionIdSet.has(String(row.session_id)))
      : [];
    const messagesBySession = new Map<string, unknown[]>();
    for (const message of messageRows) {
      const key = String(message.session_id);
      const list = messagesBySession.get(key) ?? [];
      list.push(mapMessage(message));
      messagesBySession.set(key, list);
    }

    const sessions = sessionRows.map((row: any) =>
      mapSession(row, messagesBySession.get(String(row.id)) ?? []),
    );

    return {
      today,
      timezone: profile.timezone,
      profile: {
        id: profile.owner_id,
        name: profile.display_name,
        timezone: profile.timezone,
      },
      cards,
      sessions,
    };
  }

  return async (ctx: any): Promise<Response> => {
    const request = ctx.request as Request;
    const pathname = new URL(request.url).pathname;
    const pathMatch = pathname.match(/^\/(?:functions\/v1\/)?(?:app|app-d[0-9a-f]{32})(\/.*)?$/);
    if (!pathMatch) fail("not_found", 404);
    const path = pathMatch[1] || "/";

    if (path === "/api/health" && request.method === "GET") {
      return jsonResponse({ ok: true });
    }

    const identity = resolveIdentity(ctx, request, requireUser);
    const setCookieHeader = identity.setCookie;
    const json = (value: unknown, status = 200, extra: Record<string, string> = {}) =>
      jsonResponse(value, status, {
        ...(setCookieHeader ? { "set-cookie": setCookieHeader } : {}),
        ...extra,
      });
    const user = identity.user;
    const profile = await ensureProfile(
      user,
      new URL(request.url).searchParams.get("timezone"),
      identity.guest,
    );
    const today = identity.guest ? DEMO_TODAY : localToday(profile.timezone, now());

    if (path === "/api/state" && request.method === "GET") {
      const url = new URL(request.url);
      let from = url.searchParams.get("from") ?? addDaysKey(today, -45);
      let to = url.searchParams.get("to") ?? addDaysKey(today, 31);
      if (identity.guest) {
        from = addDaysKey(today, -45);
        to = addDaysKey(today, 31);
      }
      if (!DATE_KEY.test(from) || !DATE_KEY.test(to) || from > to) fail("invalid_input", 400);
      const span = Math.round((parseDateKey(to).getTime() - parseDateKey(from).getTime()) / 86_400_000);
      if (span > 186) fail("invalid_input", 400);

      if (identity.guest) {
        try {
          await ensureDemoSeeded({
            db,
            ownerId: user.id,
            now: now().toISOString(),
          });
        } catch {
          fail("database_unavailable", 503);
        }
      }

      return json({
        ...(await loadState(user.id, profile, today, from, to)),
        guest: identity.guest,
      });
    }

    if (path === "/api/demo/reset" && request.method === "POST") {
      if (!identity.guest) fail("guest_only", 403);
      try {
        await resetDemoData({
          db,
          ownerId: user.id,
          now: now().toISOString(),
        });
      } catch {
        fail("database_unavailable", 503);
      }
      const from = addDaysKey(today, -45);
      const to = addDaysKey(today, 31);
      return json({
        ...(await loadState(user.id, profile, today, from, to)),
        guest: true,
      });
    }

    if (path === "/api/sessions" && request.method === "POST") {
      const id = crypto.randomUUID();
      const timestamp = now().toISOString();
      rows(
        await db.from("review_sessions").insert({
          id,
          owner_id: user.id,
          title: "新会话",
          review_started: false,
          saved: false,
          summary: "",
          created_at: timestamp,
          updated_at: timestamp,
        }),
      );
      return json({
        session: mapSession({
          id,
          title: "新会话",
          review_started: false,
          saved: false,
          created_at: timestamp,
          updated_at: timestamp,
        }),
      }, 201);
    }

    const streamRoute = path.match(
      /^\/api\/sessions\/([0-9a-f-]{36})\/messages\/stream$/i,
    );
    if (streamRoute && UUID.test(streamRoute[1]) && request.method === "POST") {
      const sessionId = streamRoute[1];
      const input = await body(request);
      const content = typeof input.content === "string" ? input.content.trim() : "";
      if (!content) fail("invalid_input", 400);
      if (content.length > limits.maxInputChars) fail("message_too_long", 400);

      const current = await loadSession(user.id, sessionId);
      await consumeQuota(user.id, "message", limits.messagesPerDay, "message_limit_reached");
      const timestamp = now().toISOString();
      await insertMessage(user.id, sessionId, "user", content, timestamp);

      const nextTitle =
        current.row.title === "新会话"
          ? content.split(/[。！？\n]/)[0].slice(0, 60) || "新会话"
          : String(current.row.title);
      rows(
        await db
          .from("review_sessions")
          .update({ title: nextTitle, updated_at: timestamp })
          .eq("id", sessionId)
          .eq("owner_id", user.id)
          .select("id"),
      );

      const memory = await recentSessionMemory(user.id);
      const messages: AiMessage[] = [
        ...(current.session.messages as AiMessage[]),
        { role: "user", content },
      ];
      const inReview = Boolean(current.row.review_started && !current.row.saved);
      const encoder = new TextEncoder();

      const stream = new ReadableStream({
        async start(controller) {
          let full = "";
          const send = (payload: unknown) => {
            try {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify(payload)}\n\n`),
              );
            } catch {
              // Client already disconnected.
            }
          };

          try {
            for await (const delta of ai.streamReply(
              messages,
              inReview,
              request.signal,
              memory,
            )) {
              full += delta;
              send({ delta });
            }
          } catch (error) {
            if (!request.signal.aborted) {
              const code = error instanceof AiError ? error.code : "ai_unavailable";
              send({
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

          const aborted = request.signal.aborted;
          const savedContent = (
            full.trim() + (aborted && full.trim() ? "\n\n（回复已中止）" : "")
          ).slice(0, 4000);
          if (savedContent) {
            try {
              await insertMessage(
                user.id,
                sessionId,
                "assistant",
                savedContent,
                now().toISOString(),
              );
            } catch {
              // Keep the client response usable even if persistence fails.
            }
          }
          try {
            rows(
              await db
                .from("review_sessions")
                .update({ updated_at: now().toISOString() })
                .eq("id", sessionId)
                .eq("owner_id", user.id)
                .select("id"),
            );
            const next = await loadSession(user.id, sessionId);
            send({ done: true, session: next.session });
          } catch {
            send({ done: true });
          }
          try {
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
          } catch {
            // Client already closed the stream.
          }
        },
      });

      return new Response(stream, {
        headers: {
          ...(setCookieHeader ? { "set-cookie": setCookieHeader } : {}),
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-store",
          connection: "keep-alive",
          "x-accel-buffering": "no",
        },
      });
    }

    const sessionRoute = path.match(/^\/api\/sessions\/([0-9a-f-]{36})\/(start|messages|finish)$/i);
    if (sessionRoute && UUID.test(sessionRoute[1])) {
      const sessionId = sessionRoute[1];
      const action = sessionRoute[2];

      if (action === "start" && request.method === "POST") {
        const current = await loadSession(user.id, sessionId);
        if (current.row.saved) fail("session_archived", 409);
        if (current.row.review_started) return json({ session: current.session });

        const timestamp = now().toISOString();
        rows(
          await db
            .from("review_sessions")
            .update({
              review_started: true,
              title: `${chineseDateLabel(today)}复盘`,
              updated_at: timestamp,
            })
            .eq("id", sessionId)
            .eq("owner_id", user.id)
            .select("id"),
        );
        await insertMessage(
          user.id,
          sessionId,
          "assistant",
          "开始今天的复盘吧。今天学习、科研或生活上做了什么？挑一两件最想记录的说就好，如果有笔记、实验结果或卡点，也可以一起告诉我。",
          timestamp,
        );
        const next = await loadSession(user.id, sessionId);
        return json({ session: next.session });
      }

      if (action === "messages" && request.method === "POST") {
        const input = await body(request);
        const content = typeof input.content === "string" ? input.content.trim() : "";
        if (!content) fail("invalid_input", 400);
        if (content.length > limits.maxInputChars) fail("message_too_long", 400);

        const current = await loadSession(user.id, sessionId);
        await consumeQuota(user.id, "message", limits.messagesPerDay, "message_limit_reached");
        const existingMessages = current.session.messages as AiMessage[];
        const nextMessage: AiMessage = { role: "user", content };

        let reply: string;
        try {
          const memory = await recentSessionMemory(user.id);
          reply = await ai.reply(
            [...existingMessages, nextMessage],
            Boolean(current.row.review_started && !current.row.saved),
            memory,
          );
        } catch (error) {
          return mapAiError(error);
        }

        const timestamp = now().toISOString();
        await insertMessage(user.id, sessionId, "user", content, timestamp);
        await insertMessage(user.id, sessionId, "assistant", reply, now().toISOString());

        const nextTitle =
          current.row.title === "新会话" ? content.split(/[。！？\n]/)[0].slice(0, 60) || "新会话" : current.row.title;
        rows(
          await db
            .from("review_sessions")
            .update({ title: nextTitle, updated_at: now().toISOString() })
            .eq("id", sessionId)
            .eq("owner_id", user.id)
            .select("id"),
        );

        const next = await loadSession(user.id, sessionId);
        return json({ session: next.session });
      }

      if (action === "finish" && request.method === "POST") {
        const current = await loadSession(user.id, sessionId);
        if (current.row.saved) fail("session_archived", 409);
        if (!current.row.review_started) fail("invalid_input", 409);

        const messages = current.session.messages as AiMessage[];
        if (!messages.some((message) => message.role === "user")) {
          fail("invalid_input", 409);
        }

        const existingCard = await findCard(user.id, today);
        if (existingCard && (!identity.guest || existingCard.source_session_id)) {
          fail("card_already_exists", 409);
        }
        await consumeQuota(
          user.id,
          "generation",
          limits.generationsPerDay,
          "generation_limit_reached",
        );

        const knownRows = rows(
          await db
            .from("knowledge_nodes")
            .select("kind,name")
            .eq("owner_id", user.id)
            .order("updated_at", { ascending: false })
            .limit(120),
        );
        const knownKnowledge = knownRows.map((row: any) =>
          row.kind === "paper" ? `论文《${String(row.name)}》` : String(row.name),
        );

        const [reportOutcome, activityOutcome] = await Promise.allSettled([
          ai.generateReport(messages, reportContext(today)),
          ai.extractActivities(messages, knownKnowledge),
        ]);
        if (reportOutcome.status === "rejected") mapAiError(reportOutcome.reason);
        const report = reportOutcome.value;
        const activities =
          activityOutcome.status === "fulfilled" ? activityOutcome.value : [];

        if (report.score === null || !report.review || !report.summary) {
          return json({ session: current.session, card: null, report }, 200);
        }

        const cardSummary = report.summary.slice(0, 5000);
        const timestamp = now().toISOString();
        const cardId = existingCard ? String(existingCard.id) : crypto.randomUUID();
        if (existingCard) {
          await deleteActivitiesForCard(user.id, cardId);
          const updated = rows(
            await db
              .from("daily_cards")
              .update({
                title: clipReportTitle(cardSummary),
                summary: cardSummary,
                score: report.score.toFixed(1),
                ai_comment: report.raw,
                entry_method: "ai",
                source_session_id: sessionId,
                edited: false,
                updated_at: timestamp,
              })
              .eq("id", cardId)
              .eq("owner_id", user.id)
              .select("id"),
          );
          if (!updated.length) fail("database_unavailable", 503);
        } else {
          const insert = await db.from("daily_cards").insert({
            id: cardId,
            owner_id: user.id,
            local_date: today,
            title: clipReportTitle(cardSummary),
            summary: cardSummary,
            score: report.score.toFixed(1),
            ai_comment: report.raw,
            entry_method: "ai",
            source_session_id: sessionId,
            edited: false,
            created_at: timestamp,
            updated_at: timestamp,
          });
          if (insert?.error) {
            if ([409, 422].includes(insert.error.status)) fail("card_already_exists", 409);
            fail("database_unavailable", 503);
          }
        }

        try {
          await persistLearningActivities({
            db,
            ownerId: user.id,
            cardId,
            localDate: today,
            activities,
          });
        } catch {
          await deleteActivitiesForCard(user.id, cardId);
          await db.from("daily_cards").delete().eq("id", cardId).eq("owner_id", user.id);
          fail("database_unavailable", 503);
        }

        rows(
          await db
            .from("review_sessions")
            .update({
              saved: true,
              review_started: false,
              summary: cardSummary.slice(0, 2000),
              updated_at: now().toISOString(),
            })
            .eq("id", sessionId)
            .eq("owner_id", user.id)
            .select("id"),
        );
        await insertMessage(
          user.id,
          sessionId,
          "assistant",
          `今日复盘已整理到 ${chineseDateLabel(today)} 的卡片。你可以在月历里继续查看或编辑。`,
          now().toISOString(),
        );

        const next = await loadSession(user.id, sessionId);
        const card = rows(
          await db
            .from("daily_cards")
            .select("id,local_date,title,summary,score,ai_comment,entry_method,source_session_id,edited,updated_at")
            .eq("id", cardId)
            .eq("owner_id", user.id)
            .limit(1),
        );
        if (!card.length) fail("database_unavailable", 503);
        return json({ session: next.session, card: mapCard(card[0]), report }, 201);
      }
    }

    const cardRoute = path.match(/^\/api\/cards\/(\d{4}-\d{2}-\d{2})$/);
    if (cardRoute && request.method === "PUT") {
      const date = cardRoute[1];
      const input = await body(request);
      const summary = typeof input.summary === "string" ? input.summary.trim() : "";
      const score = typeof input.score === "number" ? input.score : Number(input.score);
      if (!DATE_KEY.test(date) || !summary || !Number.isFinite(score) || score < 0 || score > 10) {
        fail("invalid_input", 400);
      }
      if (summary.length > limits.maxInputChars) fail("message_too_long", 400);

      const existing = rows(
        await db
          .from("daily_cards")
          .select("id,ai_comment,entry_method,source_session_id,edited,created_at")
          .eq("owner_id", user.id)
          .eq("local_date", date)
          .limit(1),
      );

      await consumeQuota(
        user.id,
        "generation",
        limits.generationsPerDay,
        "generation_limit_reached",
      );

      const context = reportContext(date);
      let report;
      try {
        report = await ai.generateReport(
          [{ role: "user", content: `当天记录：\n${summary}` }],
          context,
        );
      } catch (error) {
        return mapAiError(error);
      }
      if (!report.summary || !report.review) fail("ai_unavailable", 503);
      const cardSummary = report.summary;
      const aiComment = report.review;

      let cardRow;
      if (existing.length) {
        const updated = rows(
          await db
            .from("daily_cards")
            .update({
              title: clipTitle(cardSummary),
              summary: cardSummary,
              score: score.toFixed(1),
              ai_comment: aiComment,
              edited: true,
              updated_at: now().toISOString(),
            })
            .eq("id", existing[0].id)
            .eq("owner_id", user.id)
            .select("id,local_date,title,summary,score,ai_comment,entry_method,source_session_id,edited,updated_at"),
        );
        if (!updated.length) fail("write_conflict", 409);
        cardRow = updated[0];
      } else {
        const inserted = rows(
          await db
            .from("daily_cards")
            .insert({
              id: crypto.randomUUID(),
              owner_id: user.id,
              local_date: date,
              title: clipTitle(cardSummary),
              summary: cardSummary,
              score: score.toFixed(1),
              ai_comment: aiComment,
              entry_method: "manual",
              source_session_id: null,
              edited: false,
              created_at: now().toISOString(),
              updated_at: now().toISOString(),
            })
            .select("id,local_date,title,summary,score,ai_comment,entry_method,source_session_id,edited,updated_at"),
        );
        if (!inserted.length) fail("write_conflict", 409);
        cardRow = inserted[0];
      }

      return json({ card: mapCard(cardRow) });
    }

    if (path === "/api/cards" && request.method === "GET") {
      const month = new URL(request.url).searchParams.get("month") ?? "";
      if (!MONTH_KEY.test(month)) fail("invalid_input", 400);
      const from = `${month}-01`;
      const to = endOfMonthKey(month);
      const cards = rows(
        await db
          .from("daily_cards")
          .select("id,local_date,title,summary,score,ai_comment,entry_method,source_session_id,edited,updated_at")
          .eq("owner_id", user.id)
          .gte("local_date", from)
          .lte("local_date", to)
          .order("local_date", { ascending: true })
          .limit(40),
      ).map(mapCard);
      return json({ cards });
    }

    if (path === "/api/profile" && request.method === "PATCH") {
      const input = await body(request);
      const displayName =
        typeof input.displayName === "string"
          ? input.displayName.replace(/[\u0000\r\n]/g, "").trim().slice(0, 128)
          : "";
      if (!displayName) fail("invalid_input", 400);
      const updated = rows(
        await db
          .from("profiles")
          .update({ display_name: displayName, updated_at: now().toISOString() })
          .eq("owner_id", user.id)
          .select("owner_id,display_name,timezone"),
      );
      const row = updated[0] ?? {
        owner_id: user.id,
        display_name: displayName,
        timezone: profile.timezone,
      };
      return json({
        profile: {
          id: String(row.owner_id),
          name: String(row.display_name),
          timezone: String(row.timezone),
        },
      });
    }

    if (path === "/api/learning" && request.method === "GET") {
      const url = new URL(request.url);
      const from = url.searchParams.get("from") ?? addDaysKey(today, -365);
      const to = url.searchParams.get("to") ?? addDaysKey(today, 31);
      if (!DATE_KEY.test(from) || !DATE_KEY.test(to) || from > to) fail("invalid_input", 400);
      const span = Math.round(
        (parseDateKey(to).getTime() - parseDateKey(from).getTime()) / 86_400_000,
      );
      if (span > 400) fail("invalid_input", 400);

      const dateText = (value: unknown): string =>
        value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);

      const activityRows = rows(
        await db
          .from("learning_activities")
          .select(
            "id,owner_id,local_date,study_type,main_topic,title,summary,outcome,difficulty,next_step,projects,created_at",
          )
          .eq("owner_id", user.id)
          .gte("local_date", from)
          .lte("local_date", to)
          .order("local_date", { ascending: true })
          .limit(1000),
      );

      const activityIdSet = new Set(activityRows.map((row: any) => String(row.id)));
      const collectLinks = async (table: string, columns: string, ids: Set<string>) => {
        if (!ids.size) return [];
        return rows(
          await db.from(table).select(columns).eq("owner_id", user.id).limit(1000),
        ).filter((row: any) => ids.has(String(row.activity_id)));
      };

      const linkRows = await collectLinks(
        "activity_knowledge",
        "activity_id,node_id",
        activityIdSet,
      );
      const relationRows = await collectLinks(
        "knowledge_relations",
        "activity_id,source_id,target_id,relation_type",
        activityIdSet,
      );

      const nodeIds = [
        ...new Set<string>([
          ...linkRows.map((row: any) => String(row.node_id)),
          ...relationRows.flatMap((row: any) => [String(row.source_id), String(row.target_id)]),
        ]),
      ];
      const nodeRows = nodeIds.length
        ? rows(
            await db
              .from("knowledge_nodes")
              .select("id,kind,name,short_name,url")
              .eq("owner_id", user.id)
              .limit(1000),
          ).filter((row: any) => nodeIds.includes(String(row.id)))
        : [];
      const nodeById = new Map<string, any>(
        nodeRows.map((row: any) => [String(row.id), row]),
      );

      const linksByActivity = new Map<
        string,
        { concepts: any[]; papers: any[] }
      >();
      for (const row of linkRows) {
        const node = nodeById.get(String(row.node_id));
        if (!node) continue;
        const activityId = String(row.activity_id);
        const bucket = linksByActivity.get(activityId) ?? { concepts: [], papers: [] };
        (node.kind === "paper" ? bucket.papers : bucket.concepts).push(node);
        linksByActivity.set(activityId, bucket);
      }

      const relationsByActivity = new Map<string, any[]>();
      for (const row of relationRows) {
        const activityId = String(row.activity_id);
        const bucket = relationsByActivity.get(activityId) ?? [];
        bucket.push(row);
        relationsByActivity.set(activityId, bucket);
      }

      const activities = activityRows.map((row: any) => {
        const id = String(row.id);
        const links = linksByActivity.get(id) ?? { concepts: [], papers: [] };
        return {
          id,
          userId: String(row.owner_id),
          date: dateText(row.local_date),
          timezone: profile.timezone,
          studyType: String(row.study_type ?? ""),
          mainTopic: String(row.main_topic ?? ""),
          title: String(row.title ?? ""),
          summary: String(row.summary ?? ""),
          projects: mapProjects(row.projects),
          papers: links.papers.map((node: any) => ({
            id: String(node.id),
            name: String(node.name),
            short: node.short_name ? String(node.short_name) : undefined,
            url: node.url ? String(node.url) : undefined,
          })),
          concepts: links.concepts.map((node: any) => ({
            id: String(node.id),
            name: String(node.name),
          })),
          relations: (relationsByActivity.get(id) ?? []).map((relation: any) => {
            const source = nodeById.get(String(relation.source_id));
            const target = nodeById.get(String(relation.target_id));
            return {
              source: String(relation.source_id),
              sourceName: source ? String(source.name) : "",
              type: String(relation.relation_type),
              target: String(relation.target_id),
              targetName: target ? String(target.name) : "",
            };
          }),
          outcome: String(row.outcome ?? ""),
          difficulty: String(row.difficulty ?? ""),
          nextStep: String(row.next_step ?? ""),
          sourceText: "",
          saved: true,
          createdAt: String(row.created_at ?? ""),
        };
      });

      const reviewRows = rows(
        await db
          .from("daily_cards")
          .select("id,owner_id,local_date,title,summary,score,ai_comment,created_at")
          .eq("owner_id", user.id)
          .gte("local_date", from)
          .lte("local_date", to)
          .order("local_date", { ascending: true })
          .limit(400),
      );

      const reviews = reviewRows.map((row: any) => ({
        id: String(row.id),
        userId: String(row.owner_id),
        date: dateText(row.local_date),
        timezone: profile.timezone,
        title: String(row.title ?? ""),
        summary: String(row.summary ?? ""),
        score: Number.isFinite(Number(row.score)) ? Number(row.score) : null,
        scoreReason: String(row.ai_comment ?? ""),
        sourceText: "",
        saved: true,
        createdAt: String(row.created_at ?? ""),
      }));

      return json({
        user: { id: profile.owner_id, name: profile.display_name },
        activities,
        reviews,
      });
    }

    if (path === "/api/learning/import" && request.method === "POST") {
      const input = await body(request, 512_000);
      const reviewList = Array.isArray(input.reviews) ? input.reviews : [];
      const activityList = Array.isArray(input.activities) ? input.activities : [];
      if (reviewList.length > 1000 || activityList.length > 3000) {
        fail("payload_too_large", 413);
      }
      try {
        const result = await importLearningData({
          db,
          ownerId: user.id,
          reviews: reviewList as any[],
          activities: activityList as any[],
          overwrite: input.overwrite === true,
        });
        return json(result);
      } catch {
        fail("database_unavailable", 503);
      }
    }

    if (path === "/api/learning/activities" && request.method === "POST") {
      const input = await body(request, 32_000);
      const date = typeof input.date === "string" ? input.date.trim() : "";
      if (!DATE_KEY.test(date)) fail("invalid_input", 400);
      const normalize = (value: unknown, max: number): string =>
        typeof value === "string" ? value.trim().slice(0, max) : "";
      const studyType = normalize(input.studyType, 60);
      const mainTopic = normalize(input.mainTopic, 120);
      const title = normalize(input.title, 200);
      const summary = normalize(input.summary, 5000);
      const outcome = normalize(input.outcome, 3000);
      const difficulty = normalize(input.difficulty, 3000);
      const nextStep = normalize(input.nextStep, 3000);
      if (!title) fail("invalid_input", 400);

      const cards = rows(
        await db
          .from("daily_cards")
          .select("id")
          .eq("owner_id", user.id)
          .eq("local_date", date)
          .limit(1),
      );
      if (!cards.length) fail("card_required", 409);

      try {
        await persistLearningActivities({
          db,
          ownerId: user.id,
          cardId: String(cards[0].id),
          localDate: date,
          activities: [
            {
              studyType,
              mainTopic,
              title,
              summary,
              outcome,
              difficulty,
              nextStep,
              ...readKnowledge(input),
            },
          ],
        });
      } catch {
        fail("database_unavailable", 503);
      }
      return json({ ok: true }, 201);
    }

    const activityRoute = path.match(/^\/api\/learning\/activities\/([0-9a-f-]{36})$/i);
    if (activityRoute && UUID.test(activityRoute[1]) && request.method === "PUT") {
      const activityId = activityRoute[1];
      const input = await body(request, 32_000);
      const normalize = (value: unknown, max: number): string =>
        typeof value === "string" ? value.trim().slice(0, max) : "";
      const studyType = normalize(input.studyType, 60);
      const mainTopic = normalize(input.mainTopic, 120);
      const title = normalize(input.title, 200);
      const summary = normalize(input.summary, 5000);
      const outcome = normalize(input.outcome, 3000);
      const difficulty = normalize(input.difficulty, 3000);
      const nextStep = normalize(input.nextStep, 3000);
      if (!title) fail("invalid_input", 400);

      const updated = rows(
        await db
          .from("learning_activities")
          .update({
            study_type: studyType,
            main_topic: mainTopic,
            title,
            summary,
            outcome,
            difficulty,
            next_step: nextStep,
            updated_at: now().toISOString(),
          })
          .eq("id", activityId)
          .eq("owner_id", user.id)
          .select("id"),
      );
      if (!updated.length) fail("not_found", 404);

      const hasKnowledge =
        Array.isArray(input.concepts) ||
        Array.isArray(input.papers) ||
        Array.isArray(input.relations);
      if (hasKnowledge) {
        try {
          await replaceActivityKnowledge({
            db,
            ownerId: user.id,
            activityId,
            ...readKnowledge(input),
          });
        } catch {
          fail("database_unavailable", 503);
        }
      }
      return json({ ok: true });
    }

    if (activityRoute && UUID.test(activityRoute[1]) && request.method === "DELETE") {
      const activityId = activityRoute[1];
      const existing = rows(
        await db
          .from("learning_activities")
          .select("id")
          .eq("id", activityId)
          .eq("owner_id", user.id)
          .limit(1),
      );
      if (!existing.length) fail("not_found", 404);
      await db
        .from("learning_activities")
        .delete()
        .eq("id", activityId)
        .eq("owner_id", user.id);
      await db
        .from("activity_knowledge")
        .delete()
        .eq("activity_id", activityId)
        .eq("owner_id", user.id);
      await db
        .from("knowledge_relations")
        .delete()
        .eq("activity_id", activityId)
        .eq("owner_id", user.id);
      return json({ ok: true });
    }

    if (path === "/api/learning/nodes/merge" && request.method === "POST") {
      const input = await body(request, 8_192);
      const sourceId = typeof input.sourceId === "string" ? input.sourceId.trim() : "";
      const targetId = typeof input.targetId === "string" ? input.targetId.trim() : "";
      if (!UUID.test(sourceId) || !UUID.test(targetId) || sourceId === targetId) {
        fail("invalid_input", 400);
      }

      const nodeRows = rows(
        await db
          .from("knowledge_nodes")
          .select("id,kind")
          .eq("owner_id", user.id)
          .limit(1000),
      );
      const sourceNode = nodeRows.find((row: any) => String(row.id) === sourceId);
      const targetNode = nodeRows.find((row: any) => String(row.id) === targetId);
      if (!sourceNode || !targetNode) fail("not_found", 404);
      if (sourceNode.kind !== targetNode.kind) fail("invalid_input", 400);

      const sourceLinks = rows(
        await db
          .from("activity_knowledge")
          .select("activity_id")
          .eq("owner_id", user.id)
          .eq("node_id", sourceId)
          .limit(1000),
      );
      const targetLinks = rows(
        await db
          .from("activity_knowledge")
          .select("activity_id")
          .eq("owner_id", user.id)
          .eq("node_id", targetId)
          .limit(1000),
      );
      const targetActivities = new Set(targetLinks.map((row: any) => String(row.activity_id)));
      const linksToMove = sourceLinks
        .map((row: any) => String(row.activity_id))
        .filter((activityId: string) => !targetActivities.has(activityId));

      if (
        (
          await db
            .from("activity_knowledge")
            .delete()
            .eq("owner_id", user.id)
            .eq("node_id", sourceId)
        )?.error
      ) {
        fail("database_unavailable", 503);
      }
      if (linksToMove.length) {
        const inserted = await db.from("activity_knowledge").insert(
          linksToMove.map((activityId: string) => ({
            owner_id: user.id,
            activity_id: activityId,
            node_id: targetId,
          })),
        );
        if (inserted?.error) fail("database_unavailable", 503);
      }

      const allRelations = rows(
        await db
          .from("knowledge_relations")
          .select("id,activity_id,source_id,target_id,relation_type")
          .eq("owner_id", user.id)
          .limit(1000),
      );
      const existingKeys = new Set(
        allRelations.map(
          (row: any) =>
            `${row.activity_id}|${row.source_id}|${row.target_id}|${row.relation_type}`,
        ),
      );
      const affected = allRelations.filter(
        (row: any) => String(row.source_id) === sourceId || String(row.target_id) === sourceId,
      );
      const remapped: any[] = [];
      const seenKeys = new Set<string>();
      const timestamp = now().toISOString();
      for (const row of affected) {
        const source = String(row.source_id) === sourceId ? targetId : String(row.source_id);
        const target = String(row.target_id) === sourceId ? targetId : String(row.target_id);
        if (source === target) continue;
        const key = `${row.activity_id}|${source}|${target}|${row.relation_type}`;
        if (existingKeys.has(key) || seenKeys.has(key)) continue;
        seenKeys.add(key);
        remapped.push({
          id: crypto.randomUUID(),
          owner_id: user.id,
          activity_id: String(row.activity_id),
          source_id: source,
          target_id: target,
          relation_type: String(row.relation_type),
          created_at: timestamp,
        });
      }

      if (
        (
          await db
            .from("knowledge_relations")
            .delete()
            .eq("owner_id", user.id)
            .eq("source_id", sourceId)
        )?.error
      ) {
        fail("database_unavailable", 503);
      }
      if (
        (
          await db
            .from("knowledge_relations")
            .delete()
            .eq("owner_id", user.id)
            .eq("target_id", sourceId)
        )?.error
      ) {
        fail("database_unavailable", 503);
      }
      if (remapped.length) {
        const inserted = await db.from("knowledge_relations").insert(remapped);
        if (inserted?.error) fail("database_unavailable", 503);
      }

      const existing = rows(
        await db
          .from("knowledge_nodes")
          .select("id")
          .eq("id", sourceId)
          .eq("owner_id", user.id)
          .limit(1),
      );
      if (!existing.length) fail("not_found", 404);
      await db
        .from("knowledge_nodes")
        .delete()
        .eq("id", sourceId)
        .eq("owner_id", user.id);
      return json({ ok: true });
    }

    if (path === "/api/reports" && request.method === "GET") {
      const url = new URL(request.url);
      const kind = url.searchParams.get("kind");
      if (kind !== "week" && kind !== "month") fail("invalid_input", 400);

      let from: string;
      let to: string;
      if (kind === "week") {
        const start = url.searchParams.get("start") ?? today;
        if (!DATE_KEY.test(start)) fail("invalid_input", 400);
        from = startOfWeekKey(start);
        to = addDaysKey(from, 6);
      } else {
        const month = url.searchParams.get("month") ?? today.slice(0, 7);
        if (!MONTH_KEY.test(month)) fail("invalid_input", 400);
        from = `${month}-01`;
        to = endOfMonthKey(month);
      }

      const cards = rows(
        await db
          .from("daily_cards")
          .select("id,local_date,title,summary,score,ai_comment,entry_method,source_session_id,edited,updated_at")
          .eq("owner_id", user.id)
          .gte("local_date", from)
          .lte("local_date", to)
          .order("local_date", { ascending: true })
          .limit(40),
      );

      return json({ report: buildReport(kind as "week" | "month", from, to, cards) });
    }

    fail("not_found", 404);
  };
}