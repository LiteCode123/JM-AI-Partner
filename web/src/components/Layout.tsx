import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChartColumn,
  Check,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Copy,
  Database,
  Download,
  Flame,
  LoaderCircle,
  Menu,
  MessageCircle,
  Monitor,
  Moon,
  Network,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useReview } from "@/src/app/ReviewProvider";
import { useTheme, type ThemePreference } from "@/src/app/ThemeProvider";
import {
  addDays,
  dateKey,
  formatChineseDate,
  monthDates,
  parseDateKey,
  resolveTimezone,
} from "@/src/lib/date";
import { formatScore, streakFor } from "@/src/lib/grades";
import { api } from "@/src/lib/api";
import type { LearningActivity } from "@/src/lib/learning/types";
import { Button, Card, Icon, IconButton, LogoMark, Modal } from "@/src/components/Primitives";
import type { View } from "@/src/types";

const navItems: Array<{ view: View; label: string; icon: typeof Sun }> = [
  { view: "today", label: "今日", icon: Sun },
  { view: "chat", label: "对话", icon: MessageCircle },
  { view: "calendar", label: "月历", icon: CalendarDays },
  { view: "graph", label: "知识图谱", icon: Network },
  { view: "stats", label: "学习统计", icon: ChartColumn },
];

const viewTitles: Record<View, string> = {
  today: "今日",
  chat: "对话",
  calendar: "月历",
  graph: "知识图谱",
  stats: "学习统计",
};

const themeOptions: Array<{
  value: ThemePreference;
  label: string;
  note: string;
  icon: typeof Sun;
}> = [
  { value: "light", label: "明", note: "浅色模式", icon: Sun },
  { value: "dark", label: "暗", note: "深色模式", icon: Moon },
  { value: "system", label: "跟随系统", note: "随设备外观切换", icon: Monitor },
];

function modeLabel(mode: string): string {
  if (mode === "connected") return "已连接数据服务";
  if (mode === "checking") return "正在连接";
  if (mode === "login") return "需要登录";
  return "本地演示模式";
}

function downloadJson(fileName: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function SidebarContent({
  mobile = false,
  onClose,
}: {
  mobile?: boolean;
  onClose?: () => void;
}) {
  const {
    cards,
    sessions,
    today,
    activeSessionId,
    view,
    navigate,
    startReview,
    busy,
    selectSession,
    createSession,
    mode,
    guest,
    profile,
    connectionMessage,
    retryConnection,
    updateProfile,
    resetDemo,
  } = useReview();
  const [nameDraft, setNameDraft] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [resetting, setResetting] = useState(false);
  const { preference, resolved, setPreference } = useTheme();
  const avatarText = resolved === "dark" ? "暗" : "明";
  const [sessionQuery, setSessionQuery] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [dialog, setDialog] = useState<"account" | "data" | "help" | "reset" | null>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const todayCard = cards[today];
  const currentMonth = parseDateKey(today);
  const monthCount = monthDates(currentMonth).filter((date) => cards[dateKey(date)]).length;
  const streak = streakFor(cards, today);
  const normalizedQuery = sessionQuery.trim().toLocaleLowerCase();
  const visibleSessions = normalizedQuery
    ? sessions
        .filter((session) => session.title.toLocaleLowerCase().includes(normalizedQuery))
        .slice(0, 20)
    : sessions.slice(0, 6);

  useEffect(() => {
    if (!profileOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!profileRef.current?.contains(event.target as Node)) setProfileOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProfileOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [profileOpen]);

  const go = (target: View) => {
    navigate(target);
    onClose?.();
  };

  const begin = async () => {
    if (todayCard) {
      navigate("today");
      toast("今天已经有卡片了。", { description: "可以直接在今日页或月历中查看与编辑。" });
      onClose?.();
      return;
    }
    try {
      const result = await startReview();
      if (result === "card_exists") {
        navigate("today");
        toast("今天已经有卡片了。");
      }
      onClose?.();
    } catch {
      // The provider already reports the actionable error.
    }
  };

  const openSession = (id: string) => {
    selectSession(id);
    onClose?.();
  };

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      await updateProfile(nameDraft);
      toast.success("显示名称已更新。");
      setDialog(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败。");
    } finally {
      setSavingProfile(false);
    }
  };

  const confirmReset = async () => {
    setResetting(true);
    try {
      await resetDemo();
      setDialog(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重置失败，请稍后再试。");
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-[calc(var(--site-radius)*1.15)] border border-line bg-[linear-gradient(165deg,var(--site-surface)_0%,color-mix(in_srgb,var(--mint)_48%,var(--site-surface))_100%)] shadow-soft">
      <div className="pointer-events-none absolute -left-16 top-24 h-44 w-44 rounded-full bg-mint/55 blur-3xl" />
      <div className="relative flex items-center justify-between gap-3 px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={() => go("today")}
          className="flex min-w-0 items-center gap-3 rounded-control text-left"
          aria-label="返回今日"
        >
          <LogoMark />
          <span className="min-w-0">
            <span className="flex items-baseline gap-2">
              <span className="font-serif text-[1.45rem] font-semibold tracking-[-0.05em] text-ink">渐明</span>
              <span className="text-[8px] font-bold tracking-[0.2em] text-sage">AI PARTNER</span>
            </span>
            <span className="mt-0.5 block truncate text-[10px] tracking-[0.05em] text-olive">把每一天的微光收好</span>
          </span>
        </button>
        {mobile ? (
          <IconButton label="关闭导航" icon={X} size="sm" onClick={onClose} />
        ) : null}
      </div>

      <div className="relative px-4 pb-4 pt-2">
        <Button
          className="h-11 w-full justify-between px-4"
          icon={todayCard ? CircleCheck : Sparkles}
          loading={busy && !todayCard}
          onClick={() => void begin()}
        >
          <span>{todayCard ? "查看今日卡片" : "开启今日复盘"}</span>
          <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </div>

      <nav aria-label="主要导航" className="relative space-y-1 px-3">
        {navItems.map((item) => {
          const active = view === item.view;
          return (
            <button
              key={item.view}
              type="button"
              onClick={() => go(item.view)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-sm transition",
                active
                  ? "bg-paper text-ink shadow-[0_5px_18px_rgb(44,62,53,0.05)]"
                  : "text-olive hover:bg-paper/55 hover:text-ink",
              )}
            >
              <Icon icon={item.icon} size={17} className={active ? "text-sage" : "text-olive group-hover:text-sage"} />
              <span className="flex-1">{item.label}</span>
              {active ? <span className="h-1.5 w-1.5 rounded-full bg-sage" /> : null}
            </button>
          );
        })}
      </nav>

      <div className="relative mt-7 flex min-h-0 flex-1 flex-col px-4">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-[10px] font-semibold tracking-[0.14em] text-olive">最近的对话</span>
          <button
            type="button"
            aria-label="新建会话"
            onClick={() => {
              void createSession();
              onClose?.();
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full text-olive transition hover:bg-paper hover:text-sage"
          >
            <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="relative mb-2">
          <Search
            size={12}
            strokeWidth={1.75}
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-olive"
          />
          <input
            type="text"
            inputMode="search"
            value={sessionQuery}
            onChange={(event) => setSessionQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSessionQuery("");
            }}
            placeholder="搜索会话标题"
            aria-label="搜索最近的对话"
            className="h-8 w-full rounded-control border border-line bg-paper pl-7 pr-7 text-[11px] text-ink outline-none placeholder:text-olive/65 focus-visible:border-sage"
          />
          {sessionQuery ? (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => setSessionQuery("")}
              className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-olive transition hover:bg-mint hover:text-ink"
            >
              <X size={11} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <div className="scrollbar-none min-h-0 flex-1 space-y-0.5 overflow-y-auto pb-3">
          {visibleSessions.map((session) => {
            const active = view === "chat" && session.id === activeSessionId;
            return (
              <button
                key={session.id}
                type="button"
                onClick={() => openSession(session.id)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] transition",
                  active ? "bg-paper/85 text-ink" : "text-olive hover:bg-paper/45 hover:text-ink",
                )}
              >
                <MessageCircle
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className={active ? "text-sage" : "text-olive/65"}
                />
                <span className="min-w-0 flex-1 truncate">{session.title}</span>
                {session.review && !session.saved ? (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-apricot" />
                ) : null}
              </button>
            );
          })}
          {normalizedQuery && !visibleSessions.length ? (
            <p className="px-2.5 py-3 text-[10px] leading-5 text-olive">没有匹配的会话。</p>
          ) : null}
        </div>
      </div>

      <div className="relative space-y-3 px-4 pb-4">
        <div className="warm-panel rounded-[calc(var(--site-radius)*0.75)] border p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-sage-deep">
                <Flame size={15} strokeWidth={1.75} aria-hidden="true" />
                <span className="text-xs font-semibold">连续记录 {streak} 天</span>
              </div>
              <p className="mt-1 text-[10px] leading-4 text-olive">本月已收集 {monthCount} 张卡片</p>
            </div>
            <span className="rounded-full border border-warm-line bg-paper/60 px-2 py-0.5 text-[9px] font-semibold text-warm-ink">
              本月 {monthCount}
            </span>
          </div>
          <div className="mt-3 flex gap-1" aria-hidden="true">
            {Array.from({ length: 7 }, (_, index) => (
              <span
                key={index}
                className={cn(
                  "h-1 flex-1 rounded-full",
                  index < Math.min(7, streak) ? "bg-sage/80" : "bg-oat/60",
                )}
              />
            ))}
          </div>
        </div>

        <div className="relative" ref={profileRef}>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen((current) => !current)}
            className="flex w-full items-center gap-2.5 rounded-control border border-line bg-paper/72 px-3 py-2.5 text-left transition hover:border-sage/30 hover:bg-paper"
          >
            <span className="avatar-warm flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-serif text-sm">
              {avatarText}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11px] font-semibold text-ink">
                我的成长空间
              </span>
              <span className="mt-0.5 block truncate text-[9px] text-olive">
                {guest ? "演示模式 · 访客" : `${modeLabel(mode)} · ${resolveTimezone()}`}
              </span>
            </span>
            <ChevronRight
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn("text-olive/60 transition", profileOpen && "rotate-90")}
            />
          </button>

          {profileOpen ? (
            <div
              role="dialog"
              aria-label="账户与设置"
              className="absolute bottom-full left-0 z-50 mb-2 w-full rounded-[calc(var(--site-radius)*0.85)] border border-line bg-paper p-2 shadow-float"
            >
              <div className="flex items-center gap-2.5 rounded-control bg-canvas/55 px-2.5 py-2">
                <span className="avatar-warm flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-serif text-sm">
                  {avatarText}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[11px] font-semibold text-ink">
                    {profile?.name || "我的成长空间"}
                  </span>
                  <span className="mt-0.5 block truncate text-[9px] text-olive">
                    {profile?.id || "local-demo-user"}
                  </span>
                </span>
              </div>

              <div className="mt-1.5 rounded-control border border-line bg-canvas/40 p-1.5">
                <p className="px-1.5 pt-0.5 text-[9px] text-olive">外观</p>
                <div className="mt-1 grid grid-cols-3 gap-1">
                  {themeOptions.map((option) => {
                    const OptionIcon = option.icon;
                    const active = preference === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        title={option.note}
                        aria-pressed={active}
                        onClick={() => setPreference(option.value)}
                        className={cn(
                          "flex flex-col items-center gap-1 rounded-[10px] px-1 py-1.5 text-[9px] transition",
                          active
                            ? "bg-mint text-sage-deep"
                            : "text-olive hover:bg-mint/50 hover:text-ink",
                        )}
                      >
                        <OptionIcon size={13} strokeWidth={1.75} aria-hidden="true" />
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-1.5 space-y-0.5">
                <ProfileMenuItem
                  icon={UserRound}
                  label="账户资料"
                  onClick={() => {
                    setProfileOpen(false);
                    setNameDraft(profile?.name ?? "我的成长空间");
                    setDialog("account");
                  }}
                />
                <ProfileMenuItem
                  icon={Database}
                  label="数据与同步"
                  onClick={() => {
                    setProfileOpen(false);
                    setDialog("data");
                  }}
                />
                {guest ? (
                  <ProfileMenuItem
                    icon={RotateCcw}
                    label="重置演示数据"
                    onClick={() => {
                      setProfileOpen(false);
                      setDialog("reset");
                    }}
                  />
                ) : null}
                <ProfileMenuItem
                  icon={CircleHelp}
                  label="帮助与反馈"
                  onClick={() => {
                    setProfileOpen(false);
                    setDialog("help");
                  }}
                />
              </div>

              <p className="mt-1.5 flex items-center justify-between px-2 pb-0.5 text-[8px] text-olive/75">
                <span>渐明 · AI Partner</span>
                <span>{guest ? "演示模式 · 访客" : modeLabel(mode)}</span>
              </p>
            </div>
          ) : null}
        </div>

        <Modal
          open={dialog === "account"}
          onClose={() => setDialog(null)}
          title="账户资料"
          description="当前会话身份与显示信息"
          size="sm"
        >
          <dl className="space-y-2 text-[12px]">
            <label className="flex flex-col gap-1 border-b border-line pb-2 text-[10px] text-olive">
              显示名称
              <input
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                maxLength={128}
                className="h-8 rounded-control border border-line bg-paper px-2.5 text-[11px] text-ink outline-none focus-visible:border-sage"
              />
            </label>
            <InfoRow label="账户 ID" value={profile?.id || "local-demo-user"} />
            <InfoRow label="时区" value={profile?.timezone || resolveTimezone()} />
            <InfoRow label="数据模式" value={guest ? "演示模式 · 访客" : modeLabel(mode)} />
          </dl>
          <p className="mt-3 text-[10px] leading-5 text-olive">
            {guest
              ? "演示数据保存在当前浏览器的访客空间，重置只会恢复你自己的数据，不影响其他访客。"
              : "账户信息由 Qoder Sites 会话提供；本地演示模式下使用示例身份。"}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDialog(null)} disabled={savingProfile}>
              取消
            </Button>
            <Button
              loading={savingProfile}
              disabled={!nameDraft.trim()}
              onClick={() => void saveProfile()}
            >
              保存
            </Button>
          </div>
        </Modal>

        <Modal
          open={dialog === "data"}
          onClose={() => setDialog(null)}
          title="数据与同步"
          description={guest ? "演示模式 · 访客" : modeLabel(mode)}
          size="sm"
        >
          <p className="text-[11px] leading-6 text-olive">{connectionMessage}</p>
          <div className="mt-3 rounded-control border border-line bg-canvas/50 p-3 text-[11px] text-ink">
            已记录 {Object.keys(cards).length} 张卡片 · {resolveTimezone()}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={RefreshCw}
              onClick={() => void retryConnection()}
            >
              重新连接
            </Button>
            <Button
              variant="secondary"
              icon={Download}
              onClick={() => {
                downloadJson(`渐明-卡片-${today}.json`, {
                  exportedAt: new Date().toISOString(),
                  mode,
                  today,
                  profile,
                  cards: Object.values(cards),
                });
                toast.success("已导出卡片 JSON。");
                setDialog(null);
              }}
            >
              导出卡片
            </Button>
          </div>
        </Modal>

        <Modal
          open={dialog === "reset"}
          onClose={() => {
            if (!resetting) setDialog(null);
          }}
          title="重置演示数据"
          description="仅影响当前浏览器访客"
          size="sm"
        >
          <div className="rounded-control border border-warm-line bg-oat/35 p-3 text-[11px] leading-6 text-ink">
            将清空当前访客的对话、卡片和学习活动，并恢复 28 张示例日卡与 36 条学习活动。
            其他访客和登录用户的数据不受影响。
          </div>
          <dl className="mt-3 space-y-2 text-[11px]">
            <InfoRow label="当前访客" value={profile?.id || "演示访客"} />
            <InfoRow label="恢复内容" value="28 张日卡 · 36 条活动 · 知识图谱" />
          </dl>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={resetting}
              onClick={() => setDialog(null)}
            >
              取消
            </Button>
            <Button loading={resetting} onClick={() => void confirmReset()}>
              确认重置
            </Button>
          </div>
        </Modal>

        <Modal
          open={dialog === "help"}
          onClose={() => setDialog(null)}
          title="帮助与反馈"
          description="快速上手与问题排查"
          size="sm"
        >
          <ul className="space-y-2 text-[11px] leading-6 text-olive">
            <li>· 在「对话」里开启今日复盘，结束后会生成一张带评分的卡片。</li>
            <li>· 「月历」可以补录空白日期，也能打开周报和月报。</li>
            <li>· 「知识图谱」和「学习统计」会读取学习活动，演示模式使用示例数据。</li>
            <li>· 右上角的「明 / 暗」可以切换浅色、深色或跟随系统。</li>
          </ul>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              icon={Copy}
              onClick={() => {
                void (async () => {
                  const info = {
                    app: "渐明 · AI Partner",
                    mode,
                    url: window.location.href,
                    timezone: resolveTimezone(),
                    today,
                    theme: preference,
                    cards: Object.keys(cards).length,
                  };
                  try {
                    await navigator.clipboard.writeText(JSON.stringify(info, null, 2));
                    toast.success("诊断信息已复制。");
                  } catch {
                    toast.error("复制失败，请手动截图反馈。");
                  }
                })();
              }}
            >
              复制诊断信息
            </Button>
            <Button onClick={() => setDialog(null)}>知道了</Button>
          </div>
        </Modal>
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[276px] p-4 lg:block">
      <SidebarContent />
    </aside>
  );
}

export function MobileSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] lg:hidden">
      <button
        type="button"
        aria-label="关闭导航"
        className="absolute inset-0 animate-fade bg-[#1b2a21]/30 backdrop-blur-[3px]"
        onClick={onClose}
      />
      <aside className="animate-slide absolute inset-y-0 left-0 w-[286px] p-2.5">
        <SidebarContent mobile onClose={onClose} />
      </aside>
    </div>
  );
}

export function Topbar({
  onMenu,
  onOpenCard,
}: {
  onMenu: () => void;
  onOpenCard: (date: string) => void;
}) {
  const {
    view,
    today,
    cards,
    sessions,
    selectSession,
    navigate,
    mode,
    retryConnection,
    startReview,
  } = useReview();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [learningActivities, setLearningActivities] = useState<LearningActivity[]>([]);
  const date = parseDateKey(today);
  const streak = streakFor(cards, today);
  const todayCard = cards[today];
  const normalized = query.trim().toLocaleLowerCase();
  const sessionMatches = normalized
    ? sessions
        .filter(
          (session) =>
            session.title.toLocaleLowerCase().includes(normalized) ||
            session.messages.some((message) =>
              message.content.toLocaleLowerCase().includes(normalized),
            ),
        )
        .slice(0, 6)
    : [];
  const cardMatches = normalized
    ? Object.values(cards)
        .filter(
          (card) =>
            card.date.includes(normalized) ||
            card.title.toLocaleLowerCase().includes(normalized) ||
            card.summary.toLocaleLowerCase().includes(normalized),
        )
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 6)
    : [];
  const totalMatches = sessionMatches.length + cardMatches.length;

  useEffect(() => {
    if (!searchOpen || mode !== "connected") return;
    let cancelled = false;
    void api
      .learningRange(dateKey(addDays(date, -365)), dateKey(addDays(date, 1)))
      .then((payload) => {
        if (!cancelled) setLearningActivities(payload.activities.filter((item) => item.saved));
      })
      .catch(() => {
        if (!cancelled) setLearningActivities([]);
      });
    return () => {
      cancelled = true;
    };
  }, [date, mode, searchOpen]);

  const activityMatches = normalized
    ? learningActivities
        .filter(
          (activity) =>
            activity.title.toLocaleLowerCase().includes(normalized) ||
            activity.summary.toLocaleLowerCase().includes(normalized) ||
            activity.mainTopic.toLocaleLowerCase().includes(normalized) ||
            activity.concepts.some((concept) =>
              concept.name.toLocaleLowerCase().includes(normalized),
            ),
        )
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 6)
    : [];
  const allMatches = totalMatches + activityMatches.length;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-20 border-b border-line/55 bg-canvas/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[70px] max-w-[1560px] items-center justify-between gap-4 px-4 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <IconButton label="打开导航" icon={Menu} onClick={onMenu} className="lg:hidden" />
          <button
            type="button"
            onClick={onMenu}
            className="flex items-center gap-2.5 lg:hidden"
            aria-label="打开导航菜单"
          >
            <LogoMark className="h-8 w-8 rounded-[10px]" />
            <span className="font-serif text-lg font-semibold tracking-[-0.04em] text-ink">渐明</span>
          </button>
          <div className="hidden items-center gap-2.5 text-xs text-olive lg:flex">
            <span>我的空间</span>
            <ChevronRight size={13} strokeWidth={1.75} aria-hidden="true" />
            <span className="font-medium text-ink">{viewTitles[view]}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <IconButton
            label="全局搜索"
            icon={Search}
            onClick={() => setSearchOpen(true)}
            className="hidden sm:inline-flex"
          />
          <span className="hidden items-center gap-1.5 rounded-full border border-warm-line bg-oat/35 px-3 py-1.5 text-[11px] font-medium text-warm-ink sm:inline-flex">
            <Sun size={13} strokeWidth={1.75} aria-hidden="true" />
            {formatChineseDate(date)}
          </span>
          <NotificationMenu onOpenCard={onOpenCard} />
          <ThemeMenu />
        </div>
      </div>

      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="全局搜索"
        description="搜索会话、每日卡片与学习活动。⌘/Ctrl + K 可随时打开。"
        size="md"
      >
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="输入关键词，例如：注意力、实验、11-17"
          className="h-10 w-full rounded-control border border-line bg-paper px-3 text-[12px] text-ink outline-none placeholder:text-olive/65 focus-visible:border-sage"
        />
        <div className="mt-3 max-h-[420px] space-y-3 overflow-auto">
          {sessionMatches.length ? (
            <div>
              <p className="px-1 text-[9px] font-semibold tracking-[0.12em] text-olive">会话</p>
              <div className="mt-1 space-y-1">
                {sessionMatches.map((session) => (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => {
                      selectSession(session.id);
                      setSearchOpen(false);
                      setQuery("");
                    }}
                    className="flex w-full items-center gap-2 rounded-control border border-line bg-paper/70 px-3 py-2 text-left transition hover:border-sage/30 hover:bg-mint/35"
                  >
                    <MessageCircle size={13} strokeWidth={1.75} className="text-sage" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-[11px] text-ink">{session.title}</span>
                    <ChevronRight size={12} strokeWidth={1.75} className="text-olive/60" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {cardMatches.length ? (
            <div>
              <p className="px-1 text-[9px] font-semibold tracking-[0.12em] text-olive">每日卡片</p>
              <div className="mt-1 space-y-1">
                {cardMatches.map((card) => (
                  <button
                    key={card.date}
                    type="button"
                    onClick={() => {
                      onOpenCard(card.date);
                      setSearchOpen(false);
                      setQuery("");
                    }}
                    className="flex w-full items-center gap-2 rounded-control border border-line bg-paper/70 px-3 py-2 text-left transition hover:border-sage/30 hover:bg-mint/35"
                  >
                    <CalendarDays size={13} strokeWidth={1.75} className="text-sage" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] text-ink">{card.title}</span>
                      <span className="mt-0.5 block text-[9px] text-olive">
                        {card.date} · {formatScore(card.score)} 分
                      </span>
                    </span>
                    <ChevronRight size={12} strokeWidth={1.75} className="text-olive/60" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {activityMatches.length ? (
            <div>
              <p className="px-1 text-[9px] font-semibold tracking-[0.12em] text-olive">学习活动</p>
              <div className="mt-1 space-y-1">
                {activityMatches.map((activity) => (
                  <button
                    key={activity.id}
                    type="button"
                    onClick={() => {
                      if (cards[activity.date]) onOpenCard(activity.date);
                      else navigate("stats");
                      setSearchOpen(false);
                      setQuery("");
                    }}
                    className="flex w-full items-center gap-2 rounded-control border border-line bg-paper/70 px-3 py-2 text-left transition hover:border-sage/30 hover:bg-mint/35"
                  >
                    <CalendarDays size={13} strokeWidth={1.75} className="text-sage" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] text-ink">{activity.title}</span>
                      <span className="mt-0.5 block text-[9px] text-olive">
                        {activity.date} · {activity.studyType || "未分类"}
                        {activity.mainTopic ? ` · ${activity.mainTopic}` : ""}
                      </span>
                    </span>
                    <ChevronRight size={12} strokeWidth={1.75} className="text-olive/60" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {normalized && !allMatches ? (
            <p className="py-8 text-center text-[11px] text-olive">没有匹配的会话、卡片或学习活动。</p>
          ) : null}
          {!normalized ? (
            <p className="py-8 text-center text-[11px] text-olive">
              输入关键词开始搜索；会话会匹配标题和消息内容。
            </p>
          ) : null}
        </div>
      </Modal>
    </header>
  );
}

function NotificationMenu({ onOpenCard }: { onOpenCard: (date: string) => void }) {
  const { today, cards, mode, connectionMessage, retryConnection, navigate, startReview } =
    useReview();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const todayCard = cards[today];
  const streak = streakFor(cards, today);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-label="通知"
        title="通知"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-control border border-line bg-paper/75 text-olive transition hover:-translate-y-0.5 hover:border-sage/30 hover:bg-mint hover:text-ink"
      >
        <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
        {todayCard ? null : (
          <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-apricot" />
        )}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="通知中心"
          className="absolute right-0 top-full z-50 mt-2 w-[280px] rounded-site border border-line bg-paper p-2 shadow-float"
        >
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-[10px] font-semibold tracking-[0.12em] text-olive">通知</span>
            <button
              type="button"
              aria-label="关闭通知"
              onClick={() => setOpen(false)}
              className="flex h-6 w-6 items-center justify-center rounded-full text-olive transition hover:bg-mint hover:text-ink"
            >
              <X size={12} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              if (todayCard) onOpenCard(today);
              else {
                void startReview();
              }
              setOpen(false);
            }}
            className="mt-1 w-full rounded-control px-2.5 py-2 text-left transition hover:bg-mint/45"
          >
            <span className="block text-[11px] font-semibold text-ink">
              {todayCard ? "今天已经复盘" : "今天还没有复盘"}
            </span>
            <span className="mt-0.5 block text-[9px] leading-4 text-olive">
              {todayCard
                ? `${formatScore(todayCard.score)} 分 · 点击查看今天的卡片`
                : "点击进入对话，开始今天的记录"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigate("calendar");
              setOpen(false);
            }}
            className="w-full rounded-control px-2.5 py-2 text-left transition hover:bg-mint/45"
          >
            <span className="block text-[11px] font-semibold text-ink">连续记录 {streak} 天</span>
            <span className="mt-0.5 block text-[9px] leading-4 text-olive">
              本月已收集 {Object.values(cards).filter((card) => card.date.startsWith(today.slice(0, 7))).length} 张卡片
            </span>
          </button>
          <button
            type="button"
            disabled={mode === "connected"}
            onClick={() => {
              if (mode !== "connected") void retryConnection();
            }}
            className="w-full rounded-control px-2.5 py-2 text-left transition hover:bg-mint/45 disabled:cursor-default"
          >
            <span className="block text-[11px] font-semibold text-ink">
              数据服务 · {modeLabel(mode)}
            </span>
            <span className="mt-0.5 block text-[9px] leading-4 text-olive">
              {mode === "connected" ? "连接正常" : connectionMessage}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function ConnectionBanner() {
  const { mode, connectionMessage, retryConnection } = useReview();

  if (mode === "connected") return null;

  const isChecking = mode === "checking";
  const isLogin = mode === "login";
  const returnPath = `${window.location.pathname}${window.location.search}`;

  return (
    <Card className="warm-panel mb-5 flex flex-col gap-3 border px-4 py-3 shadow-none sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-paper/70 text-warm-ink">
          {isChecking ? (
            <LoaderCircle size={15} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles size={15} strokeWidth={1.75} aria-hidden="true" />
          )}
        </span>
        <div>
          <p className="text-[11px] font-semibold text-ink">
            {isChecking ? "正在连接数据服务" : isLogin ? "需要登录后同步" : "本地演示模式"}
          </p>
          <p className="mt-0.5 text-[11px] leading-5 text-olive">{connectionMessage}</p>
        </div>
      </div>
      {!isChecking ? (
        isLogin ? (
          <a
            href={`/__qoder_auth/start?return_path=${encodeURIComponent(returnPath)}`}
            className="inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-control border border-sage bg-sage px-3 text-[11px] font-semibold text-on-sage transition hover:bg-sage-hover"
          >
            登录 Qoder
            <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </a>
        ) : (
          <Button variant="secondary" className="min-h-8 px-3 text-[11px]" icon={RefreshCw} onClick={() => void retryConnection()}>
            重试连接
          </Button>
        )
      ) : null}
    </Card>
  );
}

function ThemeMenu() {
  const { preference, resolved, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const avatarText = resolved === "dark" ? "暗" : "明";

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`切换主题，当前${resolved === "dark" ? "深色" : "浅色"}模式`}
        title="切换主题"
        onClick={() => setOpen((current) => !current)}
        className="avatar-warm flex h-10 w-10 items-center justify-center rounded-full font-serif text-sm font-semibold transition hover:brightness-[1.04]"
      >
        {avatarText}
      </button>
      {open ? (
        <div
          role="menu"
          aria-label="主题选择"
          className="absolute right-0 top-full z-50 mt-2 w-52 rounded-site border border-line bg-paper p-1.5 shadow-float"
        >
          <p className="px-2 py-1 text-[9px] font-semibold tracking-[0.14em] text-olive">外观</p>
          {themeOptions.map((option) => {
            const OptionIcon = option.icon;
            const active = preference === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setPreference(option.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-control px-2 py-2 text-left text-[11px] transition",
                  active ? "bg-mint text-ink" : "text-olive hover:bg-mint/50 hover:text-ink",
                )}
              >
                <OptionIcon size={14} strokeWidth={1.75} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block">{option.label}</span>
                  <span className="block text-[9px] text-olive">{option.note}</span>
                </span>
                {active ? <Check size={13} strokeWidth={2} className="text-sage" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function ProfileMenuItem({
  icon: ItemIcon,
  label,
  onClick,
}: {
  icon: typeof Sun;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-[11px] text-olive transition hover:bg-mint/55 hover:text-ink"
    >
      <ItemIcon size={13} strokeWidth={1.75} aria-hidden="true" />
      <span className="flex-1">{label}</span>
      <ChevronRight size={11} strokeWidth={1.75} aria-hidden="true" className="text-olive/50" />
    </button>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line pb-2 last:border-b-0 last:pb-0">
      <dt className="shrink-0 text-[10px] text-olive">{label}</dt>
      <dd className="min-w-0 break-words text-right text-[11px] font-medium text-ink">{value}</dd>
    </div>
  );
}