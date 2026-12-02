import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import type {
  BootstrapPayload,
  DailyCard,
  DataMode,
  FinishReport,
  FinishResult,
  ReviewReport,
  ReviewSession,
  SaveCardInput,
  UserProfile,
  View,
} from "@/src/types";
import {
  addDays,
  atNoon,
  dateKey,
  endOfMonth,
  monthKey,
  parseDateKey,
  resolveTimezone,
  startOfMonth,
  startOfWeekMonday,
  todayNoon,
} from "@/src/lib/date";
import { ApiError, api } from "@/src/lib/api";
import { buildReport } from "@/src/lib/report";
import { gradeDefinition } from "@/src/lib/grades";
import { createDemoState, demoBuildCard, demoFinishMessage, demoReply, demoReviewPrompt } from "@/src/data/demo";

interface ReviewContextValue {
  view: View;
  navigate: (view: View) => void;
  today: string;
  timezone: string;
  month: Date;
  changeMonth: (next: Date) => Promise<void>;
  cards: Record<string, DailyCard>;
  lastGeneratedDate: string | null;
  sessions: ReviewSession[];
  activeSessionId: string | null;
  activeSession: ReviewSession | null;
  mode: DataMode;
  guest: boolean;
  connectionMessage: string;
  profile: UserProfile | null;
  updateProfile: (displayName: string) => Promise<void>;
  resetDemo: () => Promise<void>;
  retryConnection: () => Promise<void>;
  busy: boolean;
  finishing: boolean;
  chatPending: boolean;
  streaming: boolean;
  streamingText: string;
  abortStream: () => void;
  selectSession: (id: string) => void;
  createSession: () => Promise<void>;
  startReview: () => Promise<"started" | "card_exists">;
  sendMessage: (content: string) => Promise<void>;
  finishReview: () => Promise<FinishResult>;
  saveCard: (input: SaveCardInput) => Promise<DailyCard>;
  loadReport: (kind: "week" | "month", anchor: Date) => Promise<ReviewReport>;
}

const ReviewContext = createContext<ReviewContextValue | null>(null);

function viewFromLocation(): View {
  if (window.location.pathname === "/chat") return "chat";
  if (window.location.pathname === "/calendar") return "calendar";
  if (window.location.pathname === "/graph") return "graph";
  if (window.location.pathname === "/stats") return "stats";
  return "today";
}

function pathForView(view: View): string {
  if (view === "chat") return "/chat";
  if (view === "calendar") return "/calendar";
  if (view === "graph") return "/graph";
  if (view === "stats") return "/stats";
  return "/";
}

function sessionsWith(updated: ReviewSession, sessions: ReviewSession[]): ReviewSession[] {
  return sessions.some((session) => session.id === updated.id)
    ? sessions.map((session) => (session.id === updated.id ? updated : session))
    : [updated, ...sessions];
}

function cardsWith(cards: Record<string, DailyCard>, values: DailyCard[]): Record<string, DailyCard> {
  const next = { ...cards };
  for (const card of values) next[card.date] = card;
  return next;
}

function clipTitle(value: string): string {
  const title = value
    .replace(/^[，。！？、\s]+/, "")
    .split(/[，。！？；\n]/)[0]
    .trim();
  return (title || "新的对话").slice(0, 20);
}

function modeFromError(error: unknown): { mode: DataMode; message: string } {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return { mode: "login", message: "登录后才能读取和保存你的真实复盘数据。" };
    }
    if (error.status === 403) {
      return { mode: "login", message: "当前账号没有访问这个站点的权限。" };
    }
    if (error.code === "network_unavailable" || error.status >= 500) {
      return {
        mode: "demo",
        message: "Server Functions 尚未连接或数据库尚未配置。当前展示本地演示数据，更改不会持久保存。",
      };
    }
    return { mode: "demo", message: `${error.message} 当前使用本地演示数据。` };
  }
  return { mode: "demo", message: "数据服务暂时不可用，当前使用本地演示数据。" };
}

export function ReviewProvider({ children }: { children: ReactNode }) {
  const demo = useMemo(() => createDemoState(), []);
  const [view, setView] = useState<View>(viewFromLocation);
  const [today, setToday] = useState(demo.today);
  const [timezone, setTimezone] = useState(demo.timezone);
  const [month, setMonth] = useState(() => startOfMonth(parseDateKey(demo.today)));
  const [cards, setCards] = useState<Record<string, DailyCard>>(() =>
    Object.fromEntries(demo.cards.map((card) => [card.date, card])),
  );
  const [lastGeneratedDate, setLastGeneratedDate] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ReviewSession[]>(demo.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    demo.sessions[0]?.id ?? null,
  );
  const [mode, setMode] = useState<DataMode>("checking");
  const [guest, setGuest] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState("正在连接数据服务…");
  const [profile, setProfile] = useState<UserProfile | null>(demo.profile);
  const [busy, setBusy] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [chatPending, setChatPending] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const streamingRef = useRef("");
  const streamController = useRef<AbortController | null>(null);
  const finishingRef = useRef(false);
  const booted = useRef(false);
  const modeRef = useRef<DataMode>("checking");

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const applyServerPayload = useCallback((payload: BootstrapPayload) => {
    setToday(payload.today);
    setTimezone(payload.timezone);
    setCards(Object.fromEntries(payload.cards.map((card) => [card.date, card])));
    setSessions(payload.sessions);
    setMonth((current) => startOfMonth(parseDateKey(payload.today)));
    const nextActive =
      payload.sessions.find((session) => session.review && !session.saved) ??
      payload.sessions.find((session) => !session.saved) ??
      payload.sessions[0] ??
      null;
    setActiveSessionId(nextActive?.id ?? null);
    setMode("connected");
    setGuest(Boolean(payload.guest));
    setConnectionMessage("已连接 Qoder Sites 数据服务。");
    setProfile(payload.profile);
  }, []);

  const checkConnection = useCallback(async (): Promise<DataMode> => {
    setMode("checking");
    setConnectionMessage("正在连接数据服务…");
    const localToday = atNoon();
    try {
      const payload = await api.bootstrap(
        dateKey(addDays(localToday, -45)),
        dateKey(endOfMonth(localToday)),
        resolveTimezone(),
      );
      applyServerPayload(payload);
      return "connected";
    } catch (error) {
      const state = modeFromError(error);
      setMode(state.mode);
      setGuest(false);
      setConnectionMessage(state.message);
      return state.mode;
    }
  }, [applyServerPayload]);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void checkConnection();
  }, [checkConnection]);

  useEffect(() => {
    const onPopState = () => setView(viewFromLocation());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((next: View) => {
    setView(next);
    const path = pathForView(next);
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const loadMonth = useCallback(async (nextMonth: Date) => {
    const normalized = startOfMonth(nextMonth);
    setMonth(normalized);
    if (modeRef.current !== "connected") return;
    try {
      const payload = await api.cardsForMonth(monthKey(normalized));
      setCards((current) => cardsWith(current, payload.cards));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "读取该月卡片失败。");
    }
  }, []);

  const selectSession = useCallback(
    (id: string) => {
      setActiveSessionId(id);
      navigate("chat");
    },
    [navigate],
  );

  const activeSession =
    sessions.find((session) => session.id === activeSessionId) ?? sessions[0] ?? null;

  const createSession = useCallback(async () => {
    setBusy(true);
    try {
      if (modeRef.current === "connected") {
        const { session } = await api.createSession();
        setSessions((current) => sessionsWith(session, current));
        setActiveSessionId(session.id);
      } else {
        const now = new Date().toISOString();
        const session: ReviewSession = {
          id: crypto.randomUUID(),
          title: "新会话",
          review: false,
          saved: false,
          messages: [],
          createdAt: now,
          updatedAt: now,
        };
        setSessions((current) => [session, ...current]);
        setActiveSessionId(session.id);
      }
      navigate("chat");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "新建会话失败。");
    } finally {
      setBusy(false);
    }
  }, [navigate]);

  const startReview = useCallback(async (): Promise<"started" | "card_exists"> => {
    if (cards[today] && !guest) {
      return "card_exists";
    }

    setBusy(true);
    try {
      if (modeRef.current === "connected") {
        let target = activeSession;
        if (!target || target.saved) {
          const created = await api.createSession();
          target = created.session;
          setSessions((current) => sessionsWith(created.session, current));
          setActiveSessionId(created.session.id);
        }
        const { session } = await api.startReview(target.id);
        setSessions((current) => sessionsWith(session, current));
        setActiveSessionId(session.id);
      } else {
        const ongoing = sessions.find((session) => session.review && !session.saved);
        if (ongoing) {
          setActiveSessionId(ongoing.id);
          navigate("chat");
          return "started";
        }

        let target = activeSession;
        if (!target || target.saved) {
          const now = new Date().toISOString();
          target = {
            id: crypto.randomUUID(),
            title: `${parseDateKey(today).getMonth() + 1} 月 ${parseDateKey(today).getDate()} 日复盘`,
            review: true,
            saved: false,
            messages: [],
            createdAt: now,
            updatedAt: now,
          };
          setSessions((current) => [target!, ...current]);
        }

        const updated: ReviewSession = {
          ...target,
          title: `${parseDateKey(today).getMonth() + 1} 月 ${parseDateKey(today).getDate()} 日复盘`,
          review: true,
          saved: false,
          updatedAt: new Date().toISOString(),
          messages: [...target.messages, demoReviewPrompt(today)],
        };
        setSessions((current) => sessionsWith(updated, current));
        setActiveSessionId(updated.id);
      }
      navigate("chat");
      return "started";
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "开启复盘失败。");
      throw error;
    } finally {
      setBusy(false);
    }
  }, [activeSession, cards, guest, navigate, sessions, today]);

  const sendMessage = useCallback(
    async (content: string) => {
      const trimmed = content.trim();
      if (!trimmed) return;
      if (finishingRef.current) {
        toast.error("正在生成日报，请稍候再发送。");
        return;
      }
      if (trimmed.length > 2000) {
        toast.error("单条消息请控制在 2000 字以内。");
        return;
      }

      setChatPending(true);
      const now = new Date().toISOString();
      let target = activeSession;
      if (!target) {
        try {
          if (modeRef.current === "connected") {
            const created = await api.createSession();
            target = (await api.startReview(created.session.id)).session;
          } else {
            target = {
              id: crypto.randomUUID(),
              title: `${parseDateKey(today).getMonth() + 1} 月 ${parseDateKey(today).getDate()} 日复盘`,
              review: true,
              saved: false,
              messages: [demoReviewPrompt(today)],
              createdAt: now,
              updatedAt: now,
            };
          }
          setSessions((current) => sessionsWith(target!, current));
          setActiveSessionId(target.id);
        } catch (error) {
          setChatPending(false);
          toast.error(error instanceof Error ? error.message : "开启复盘失败。");
          throw error;
        }
      }
      const userMessage = {
        id: crypto.randomUUID(),
        role: "user" as const,
        content: trimmed,
        createdAt: now,
      };
      const withUser: ReviewSession = {
        ...target,
        title:
          target.title === "新会话" ? clipTitle(trimmed) : target.title,
        messages: [...target.messages, userMessage],
        updatedAt: now,
      };

      try {
        if (modeRef.current === "connected") {
          setSessions((current) => sessionsWith(withUser, current));
          setStreaming(true);
          setStreamingText("");
          streamingRef.current = "";
          const controller = new AbortController();
          streamController.current = controller;

          const appendAssistant = (text: string) => {
            if (!text.trim()) return;
            setSessions((current) => {
              const base = current.find((session) => session.id === withUser.id) ?? withUser;
              return sessionsWith(
                {
                  ...base,
                  updatedAt: new Date().toISOString(),
                  messages: [
                    ...base.messages,
                    {
                      id: crypto.randomUUID(),
                      role: "assistant",
                      content: text,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                },
                current,
              );
            });
          };

          try {
            const { session } = await api.streamMessage(
              target.id,
              trimmed,
              (delta) => {
                streamingRef.current += delta;
                setStreamingText(streamingRef.current);
              },
              controller.signal,
            );
            if (session) {
              setSessions((current) => sessionsWith(session, current));
            } else {
              appendAssistant(streamingRef.current);
            }
          } catch (error) {
            if (controller.signal.aborted) {
              appendAssistant(`${streamingRef.current.trim()}\n\n（回复已中止）`);
              toast("已停止生成。");
            } else {
              toast.error(error instanceof Error ? error.message : "消息发送失败。");
            }
          }
          return;
        }

        setSessions((current) => sessionsWith(withUser, current));
        const reviewUserCount = withUser.messages.filter(
          (message) => message.role === "user",
        ).length;
        await new Promise((resolve) => window.setTimeout(resolve, 620));
        const reply = demoReply(trimmed, withUser.review, reviewUserCount);
        const withReply: ReviewSession = {
          ...withUser,
          updatedAt: new Date().toISOString(),
          messages: [
            ...withUser.messages,
            {
              id: crypto.randomUUID(),
              role: "assistant",
              content: reply,
              createdAt: new Date().toISOString(),
            },
          ],
        };
        setSessions((current) => sessionsWith(withReply, current));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "消息发送失败。");
        throw error;
      } finally {
        setChatPending(false);
        setStreaming(false);
        setStreamingText("");
        streamingRef.current = "";
        streamController.current = null;
      }
    },
    [activeSession, today],
  );

  const abortStream = useCallback(() => {
    streamController.current?.abort();
  }, []);

  const updateProfile = useCallback(async (displayName: string) => {
    const name = displayName.trim();
    if (!name) throw new Error("显示名称不能为空。");
    if (modeRef.current === "connected") {
      const { profile: next } = await api.updateProfile(name);
      setProfile(next);
      return;
    }
    setProfile((current) => ({
      id: current?.id ?? "local-demo-user",
      name,
      timezone: current?.timezone ?? resolveTimezone(),
    }));
  }, []);

  const resetDemo = useCallback(async () => {
    if (modeRef.current !== "connected" || !guest) {
      throw new Error("当前没有连接演示数据服务。");
    }
    streamController.current?.abort();
    const payload = await api.resetDemo();
    applyServerPayload(payload);
    setLastGeneratedDate(null);
    setStreaming(false);
    setStreamingText("");
    setChatPending(false);
    toast.success("演示数据已重置。");
  }, [applyServerPayload, guest]);

  const finishReview = useCallback(async (): Promise<FinishResult> => {
    if (!activeSession) throw new Error("没有正在进行的复盘。");
    if (finishingRef.current) throw new Error("正在生成日报，请稍候。");
    finishingRef.current = true;
    setFinishing(true);
    setBusy(true);
    try {
      if (modeRef.current === "connected") {
        const result = await api.finishReview(activeSession.id);
        setSessions((current) => sessionsWith(result.session, current));
        const savedCard = result.card;
        if (savedCard) {
          setCards((current) => cardsWith(current, [savedCard]));
          setLastGeneratedDate(savedCard.date);
        }
        return result;
      }

      const card = demoBuildCard(activeSession, today);
      const grade = gradeDefinition(card.score);
      const report: FinishReport = {
        raw: `今日评分｜${card.score.toFixed(1)} 分 · ${grade.label}\n\n${card.aiComment}\n\n今日摘要｜${card.summary}`,
        score: card.score,
        grade: grade.label,
        review: card.aiComment,
        summary: card.summary,
        missing: [],
      };
      const savedSession: ReviewSession = {
        ...activeSession,
        review: false,
        saved: true,
        updatedAt: new Date().toISOString(),
        messages: [
          ...activeSession.messages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: demoFinishMessage(card),
            createdAt: new Date().toISOString(),
          },
        ],
      };
      setCards((current) => cardsWith(current, [card]));
      setLastGeneratedDate(card.date);
      setSessions((current) => sessionsWith(savedSession, current));
      return { session: savedSession, card, report };
    } finally {
      finishingRef.current = false;
      setFinishing(false);
      setBusy(false);
    }
  }, [activeSession, today]);

  const saveCard = useCallback(async (input: SaveCardInput): Promise<DailyCard> => {
    const summary = input.summary.trim();
    if (!summary) throw new Error("请填写当天的进展。");
    if (!Number.isFinite(input.score) || input.score < 0 || input.score > 10) {
      throw new Error("评分需要在 0 到 10 之间。");
    }

    if (modeRef.current === "connected") {
      const { card } = await api.saveCard({ ...input, summary });
      setCards((current) => cardsWith(current, [card]));
      setLastGeneratedDate(card.date);
      return card;
    }

    const existing = cards[input.date];
    const lines = summary.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const score = Number(input.score.toFixed(1));
    const grade = gradeDefinition(score);
    const aiComment =
      summary.length > 60
        ? `这段记录落在「${grade.label}」这一档。你写到了具体做了什么，也留下了下一步，回看时能顺着找到当天的节奏。`
        : `这段记录落在「${grade.label}」这一档。如果再补一点具体证据，回看时会更容易找到当天的线索。`;
    const card: DailyCard = {
      id: existing?.id ?? crypto.randomUUID(),
      date: input.date,
      title: (lines[0] ?? "手动记录").slice(0, 28),
      summary,
      score,
      aiComment,
      entryMethod: existing?.entryMethod ?? "manual",
      sourceSessionId: existing?.sourceSessionId ?? null,
      edited: Boolean(existing),
      updatedAt: new Date().toISOString(),
    };
    setCards((current) => cardsWith(current, [card]));
    setLastGeneratedDate(card.date);
    return card;
  }, [cards]);

  const loadReport = useCallback(
    async (kind: "week" | "month", anchor: Date): Promise<ReviewReport> => {
      if (modeRef.current === "connected") {
        if (kind === "week") {
          const result = await api.weekReport(dateKey(startOfWeekMonday(anchor)));
          setCards((current) => {
            const changed = result.cards.filter(
              (card) => JSON.stringify(current[card.date]) !== JSON.stringify(card),
            );
            return changed.length ? cardsWith(current, changed) : current;
          });
          return result.report;
        }
        const result = await api.monthReport(monthKey(anchor));
        setCards((current) => {
          const changed = result.cards.filter(
            (card) => JSON.stringify(current[card.date]) !== JSON.stringify(card),
          );
          return changed.length ? cardsWith(current, changed) : current;
        });
        return result.report;
      }

      return buildReport(cards, {
        kind,
        anchor,
        month: kind === "month" ? anchor : startOfMonth(anchor),
      });
    },
    [cards],
  );

  const retryConnection = useCallback(async () => {
    const next = await checkConnection();
    if (next === "connected") toast.success("已连接数据服务。");
  }, [checkConnection]);

  const value = useMemo<ReviewContextValue>(
    () => ({
      view,
      navigate,
      today,
      timezone: timezone || resolveTimezone(),
      month,
      changeMonth: loadMonth,
      cards,
      lastGeneratedDate,
      sessions,
      activeSessionId,
      activeSession,
      mode,
      guest,
      connectionMessage,
      profile,
      updateProfile,
      resetDemo,
      retryConnection,
      busy,
      finishing,
      chatPending,
      streaming,
      streamingText,
      abortStream,
      selectSession,
      createSession,
      startReview,
      sendMessage,
      finishReview,
      saveCard,
      loadReport,
    }),
    [
      activeSession,
      activeSessionId,
      busy,
      cards,
      chatPending,
      abortStream,
      connectionMessage,
      createSession,
      finishReview,
      finishing,
      guest,
      lastGeneratedDate,
      loadMonth,
      loadReport,
      mode,
      month,
      navigate,
      profile,
      resetDemo,
      updateProfile,
      retryConnection,
      saveCard,
      selectSession,
      sendMessage,
      sessions,
      startReview,
      streaming,
      streamingText,
      timezone,
      today,
      view,
    ],
  );

  return <ReviewContext.Provider value={value}>{children}</ReviewContext.Provider>;
}

export function useReview(): ReviewContextValue {
  const context = useContext(ReviewContext);
  if (!context) throw new Error("useReview must be used inside ReviewProvider.");
  return context;
}