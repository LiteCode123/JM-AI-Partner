import {
  ArrowRight,
  ArrowUp,
  CalendarCheck,
  Check,
  ChevronDown,
  Clock3,
  Leaf,
  MessageCircle,
  Plus,
  Sparkles,
  Square,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useReview } from "@/src/app/ReviewProvider";
import type { FinishReport } from "@/src/types";
import { formatChineseDate, parseDateKey } from "@/src/lib/date";
import { Button, Card, IconButton, TypingDots } from "@/src/components/Primitives";


function EmptyChat({ onStart }: { onStart: () => Promise<void> }) {
  const { busy } = useReview();
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
      <span className="relative flex h-16 w-16 items-center justify-center rounded-[22px] border border-line bg-mint/60 text-sage">
        <span className="absolute inset-2 rounded-[16px] border border-sage/10" />
        <Leaf size={27} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <h1 className="mt-5 font-serif text-[clamp(1.7rem,3vw,2.3rem)] font-semibold tracking-[-0.05em] text-ink">
        今天有什么进展？
      </h1>
      <p className="mt-2 max-w-[360px] text-[12px] leading-6 text-olive">
        聊聊学习、科研和生活，给今天留一条记录。你不用一次说完整，渐明会慢慢追问。
      </p>
      <Button icon={Sparkles} className="mt-5" loading={busy} onClick={() => void onStart()}>
        开启今日复盘
      </Button>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {["今天读了一篇论文", "实验有了新结果", "想记录一件生活小事"].map((example) => (
          <span
            key={example}
            className="rounded-full border border-line bg-canvas/55 px-3 py-1.5 text-[9px] text-olive"
          >
            {example}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ChatView({
  onOpenCard,
}: {
  onOpenCard: (date: string) => void;
}) {
  const {
    activeSession,
    activeSessionId,
    sessions,
    cards,
    selectSession,
    createSession,
    startReview,
    sendMessage,
    finishReview,
    busy,
    finishing,
    chatPending,
    streaming,
    streamingText,
    abortStream,
    today,
  } = useReview();
  const [draft, setDraft] = useState("");
  const [pendingEcho, setPendingEcho] = useState("");
  const [finishReport, setFinishReport] = useState<FinishReport | null>(null);
  const finishRef = useRef(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sessionId = activeSession?.id;

  useEffect(() => {
    setDraft("");
    setPendingEcho("");
    setFinishReport(null);
  }, [sessionId]);

  useEffect(() => {
    const element = threadRef.current;
    if (!element) return;
    const timer = window.setTimeout(() => {
      element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [chatPending, pendingEcho, streamingText, activeSession?.messages.length]);

  const messages = activeSession?.messages ?? [];
  const lastMessage = messages[messages.length - 1];
  const showPendingEcho =
    Boolean(pendingEcho) &&
    !(lastMessage?.role === "user" && lastMessage.content === pendingEcho);
  const reviewUserMessages = messages.filter((message) => message.role === "user");
  const canFinish = Boolean(activeSession?.review && !activeSession.saved && reviewUserMessages.length);
  const inputLocked = finishing || chatPending;
  const currentDate = parseDateKey(today);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || chatPending || finishing) return;
    setDraft("");
    setPendingEcho(content);
    try {
      await sendMessage(content);
    } catch {
      setDraft((current) => current || content);
    } finally {
      setPendingEcho("");
    }
  };

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (inputLocked) return;
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  const finish = async () => {
    if (finishRef.current) return;
    finishRef.current = true;
    try {
      const result = await finishReview();
      if (result.card) {
        setFinishReport(null);
        toast.success("今日复盘已收好。", {
          description: `评分 ${result.card.score.toFixed(1)}${result.report.grade ? ` · ${result.report.grade}` : ""}，卡片已写入月历。`,
        });
        onOpenCard(result.card.date);
      } else {
        setFinishReport(result.report);
        toast.error("日报字段不完整，请检查原始回复后重试。");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "生成日报失败。");
    } finally {
      finishRef.current = false;
    }
  };

  const beginFromThread = async () => {
    if (cards[today]) {
      onOpenCard(today);
      return;
    }
    const result = await startReview();
    if (result === "card_exists") onOpenCard(today);
  };

  return (
    <div className="animate-rise h-full min-h-0">
      <Card className="flex min-h-[640px] flex-col overflow-hidden lg:h-full lg:min-h-0">
        <div className="flex min-h-[64px] shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[13px] bg-mint text-sage">
              <MessageCircle size={17} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-ink">
                {activeSession?.title ?? "对话"}
              </h1>
              <p className="mt-0.5 flex items-center gap-1.5 text-[9px] text-olive">
                {activeSession?.review && !activeSession.saved ? (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-apricot" />
                    今日复盘进行中
                  </>
                ) : activeSession?.saved ? (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-sage" />
                    已归档 · 可继续聊天
                  </>
                ) : (
                  <>
                    <Clock3 size={10} strokeWidth={1.75} aria-hidden="true" />
                    {formatChineseDate(currentDate)} · 渐明在线
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative sm:hidden">
              <select
                aria-label="切换会话"
                value={activeSessionId ?? ""}
                onChange={(event) => selectSession(event.target.value)}
                className="h-9 max-w-[126px] appearance-none rounded-control border border-line bg-paper pl-3 pr-8 text-[10px] text-ink outline-none"
              >
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.title}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={13}
                strokeWidth={1.75}
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-olive"
              />
            </div>
            <IconButton label="新建会话" icon={Plus} size="sm" onClick={() => void createSession()} />
          </div>
        </div>

        <div ref={threadRef} className="scrollbar-thin relative flex min-h-0 flex-1 flex-col overflow-y-auto">
          {!messages.length && !showPendingEcho ? (
            <EmptyChat onStart={async () => {
              const result = await startReview();
              if (result === "card_exists") toast("今天已经有卡片了。");
            }} />
          ) : (
            <div className="mx-auto w-full max-w-[960px] flex-1 px-4 py-6 sm:px-6">
              <div className="mb-5 text-center text-[10px] tracking-wide text-olive/75">
                {activeSession?.review ? "今日复盘 · 只记录你真正说过的事" : "对话会保存在当前会话中"}
              </div>
              <div className="space-y-5">
                {messages.map((message) => {
                  const user = message.role === "user";
                  return (
                    <article
                      key={message.id}
                      className={cn("flex items-start gap-2.5", user && "justify-end")}
                    >
                      {!user ? (
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] bg-mint text-sage">
                          <Leaf size={14} strokeWidth={1.75} aria-hidden="true" />
                        </span>
                      ) : null}
                      <div
                        className={cn(
                          "max-w-[86%] whitespace-pre-wrap text-[15px] leading-[1.85]",
                          user
                            ? "rounded-[16px] rounded-br-[5px] bg-sage px-4 py-2.5 text-on-sage shadow-[0_8px_18px_rgb(91,130,102,0.12)]"
                            : "rounded-[16px] rounded-tl-[5px] bg-canvas/65 px-4 py-3 text-ink sm:bg-transparent sm:px-1 sm:py-1.5",
                        )}
                      >
                        {message.content}
                      </div>
                    </article>
                  );
                })}

                {showPendingEcho ? (
                  <article className="flex justify-end">
                    <div className="max-w-[86%] whitespace-pre-wrap rounded-[16px] rounded-br-[5px] bg-sage px-4 py-3 text-[15px] leading-[1.85] text-on-sage opacity-70">
                      {pendingEcho}
                    </div>
                  </article>
                ) : null}

                {streaming ? (
                  <article className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] bg-mint text-sage">
                      <Leaf size={14} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="max-w-[86%] rounded-[16px] rounded-tl-[5px] border border-line/70 bg-paper px-3.5 py-2.5">
                      {streamingText ? (
                        <p className="whitespace-pre-wrap text-[15px] leading-[1.85] text-ink">
                          {streamingText}
                          <span className="ml-0.5 inline-block animate-pulse text-sage">▍</span>
                        </p>
                      ) : (
                        <TypingDots />
                      )}
                      <button
                        type="button"
                        onClick={abortStream}
                        className="mt-2 flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[9px] text-olive transition hover:border-danger-line hover:bg-danger-soft hover:text-danger-ink"
                      >
                        <Square size={8} strokeWidth={2} fill="currentColor" aria-hidden="true" />
                        停止生成
                      </button>
                    </div>
                  </article>
                ) : chatPending ? (
                  <article className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] bg-mint text-sage">
                      <Leaf size={14} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="rounded-[16px] rounded-tl-[5px] border border-line/70 bg-paper px-3.5 py-2.5">
                      <TypingDots />
                    </div>
                  </article>
                ) : null}
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-line/70 bg-paper px-3 py-3 sm:px-5 sm:py-4">
          {finishReport ? (
            <div className="mb-2.5 rounded-control border border-warm-line bg-oat/25 p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold text-warm-ink">
                    日报需要核对：{finishReport.missing.join("、")}
                  </p>
                  <p className="mt-1 text-[9px] leading-4 text-olive">
                    原始回复已保留，可以补充或修改聊天内容后重试。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFinishReport(null)}
                  className="shrink-0 rounded-full border border-line bg-paper px-2 py-0.5 text-[9px] text-olive transition hover:text-ink"
                >
                  收起
                </button>
              </div>
              <pre className="scrollbar-thin mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-control border border-line bg-paper/75 p-2.5 text-[10px] leading-5 text-ink/85">
                {finishReport.raw}
              </pre>
            </div>
          ) : null}

          {activeSession?.review && !activeSession.saved ? (
            <div className="mb-2.5 flex items-center justify-between gap-3 rounded-control bg-mint/45 px-3 py-2">
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-sage-deep">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-apricot" />
                <span className="truncate">已经记录了 {reviewUserMessages.length} 条线索</span>
              </span>
              <Button
                className="min-h-8 shrink-0 px-3 text-[10px]"
                icon={Check}
                loading={finishing}
                disabled={!canFinish || finishing}
                onClick={() => void finish()}
              >
                {finishing ? "正在生成…" : finishReport ? "重新生成日报" : "结束并生成日报"}
              </Button>
            </div>
          ) : activeSession?.saved ? (
            <div className="mb-2.5 flex items-center justify-between gap-3 rounded-control border border-sage/15 bg-mint/30 px-3 py-2">
              <span className="text-[10px] text-sage-deep">这段对话已经整理成卡片。</span>
              <button
                type="button"
                onClick={() => onOpenCard(today)}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-sage hover:text-sage-hover"
              >
                查看卡片
                <ArrowRight size={12} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          ) : messages.length ? (
            <div className="mb-2.5 flex items-center justify-between gap-3 rounded-control border border-line/80 bg-canvas/48 px-3 py-2">
              <span className="truncate text-[10px] text-olive">
                {cards[today] ? "今天的卡片已经收好。" : "想把现在的线索整理成今天的卡片？"}
              </span>
              <Button
                variant="secondary"
                className="min-h-8 shrink-0 border-sage/20 px-3 text-[10px] text-sage"
                icon={cards[today] ? CalendarCheck : Sparkles}
                loading={busy && !cards[today]}
                onClick={() => void beginFromThread()}
              >
                {cards[today] ? "查看今日卡片" : "开启今日复盘"}
              </Button>
            </div>
          ) : null}

          <form
            onSubmit={(event) => void submit(event)}
            className="flex items-end gap-2 rounded-[18px] border border-line bg-canvas/58 p-2 transition focus-within:border-sage/35 focus-within:bg-canvas/78"
          >
            <textarea
              ref={textareaRef}
              value={draft}
              rows={2}
              maxLength={2000}
              aria-label="输入聊天消息"
              disabled={inputLocked}
              placeholder={
                finishing
                  ? "正在生成日报…"
                  : activeSession?.review
                    ? "说说今天做了什么…"
                    : "输入消息，也可以点上方开启今日复盘…"
              }
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onComposerKeyDown}
              className="max-h-36 min-h-[48px] flex-1 resize-none bg-transparent px-2.5 py-2 text-[15px] leading-7 text-ink outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
            {streaming ? (
              <button
                type="button"
                aria-label="停止生成"
                onClick={abortStream}
                className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-danger-line bg-danger-soft text-danger-ink transition hover:brightness-[0.98]"
              >
                <Square size={13} strokeWidth={2} fill="currentColor" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                aria-label="发送消息"
                disabled={!draft.trim() || inputLocked}
                className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage text-on-sage transition hover:bg-sage-hover disabled:cursor-not-allowed disabled:opacity-35"
              >
                {inputLocked ? (
                  <Sparkles size={16} strokeWidth={1.75} className="animate-pulse" aria-hidden="true" />
                ) : (
                  <ArrowUp size={17} strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            )}
          </form>
          <div className="mt-2 flex items-center justify-between px-1.5 text-[8px] text-olive/75">
            <span>Enter 发送 · Shift + Enter 换行</span>
            <span>AI 可能会犯错，请核对重要内容</span>
          </div>
        </div>
      </Card>
    </div>
  );
}