import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Leaf,
  MessageCircle,
  Quote,
  Sparkles,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useReview } from "@/src/app/ReviewProvider";
import type { DailyCard } from "@/src/types";
import {
  addDays,
  dateKey,
  formatChineseDate,
  formatShortDate,
  monthDates,
  parseDateKey,
  weekdayName,
} from "@/src/lib/date";
import {
  averageScore,
  formatScore,
  gradeDefinition,
  streakFor,
} from "@/src/lib/grades";
import {
  Button,
  Card,
  GradeBadge,
  InteractiveCard,
  ScoreRing,
  SectionLabel,
} from "@/src/components/Primitives";

function monthCards(cards: Record<string, DailyCard>, today: string): DailyCard[] {
  return monthDates(parseDateKey(today))
    .map((date) => cards[dateKey(date)])
    .filter((card): card is DailyCard => Boolean(card));
}

function LastSevenCard({ today }: { today: string }) {
  const { cards, navigate } = useReview();
  const dates = Array.from({ length: 7 }, (_, index) =>
    addDays(parseDateKey(today), index - 6),
  );
  const recorded = dates
    .map((date) => cards[dateKey(date)])
    .filter((card): card is DailyCard => Boolean(card));
  const average = averageScore(recorded);
  const priorDates = Array.from({ length: 7 }, (_, index) =>
    addDays(parseDateKey(today), index - 13),
  );
  const prior = averageScore(
    priorDates
      .map((date) => cards[dateKey(date)])
      .filter((card): card is DailyCard => Boolean(card)),
  );
  const delta = average !== null && prior !== null ? average - prior : null;

  return (
    <InteractiveCard className="flex h-full min-h-0 flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <SectionLabel>LAST SEVEN DAYS</SectionLabel>
          <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.03em] text-ink">最近的节奏</h2>
        </div>
        <button
          type="button"
          onClick={() => navigate("calendar")}
          className="inline-flex items-center gap-1 rounded-full border border-line bg-paper/70 px-2.5 py-1.5 text-[10px] font-medium text-olive transition hover:border-sage/30 hover:text-sage"
        >
          月历
          <ArrowUpRight size={12} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 flex items-end gap-3">
        <span className="serif-number text-4xl leading-none text-ink">
          {average === null ? "—" : formatScore(average)}
        </span>
        <span className="pb-0.5 text-[11px] text-olive">/ 10 均分</span>
        {delta !== null ? (
          <span className="mb-0.5 ml-auto rounded-full bg-mint px-2 py-1 text-[9px] font-semibold text-sage-deep">
            {delta >= 0 ? "+" : ""}
            {delta.toFixed(1)} 比前 7 天
          </span>
        ) : null}
      </div>

      <div className="mt-5 flex flex-1 items-end gap-2 sm:gap-3">
        {dates.map((date) => {
          const key = dateKey(date);
          const card = cards[key];
          const isCurrent = key === today;
          const grade = card ? gradeDefinition(card.score) : null;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                if (!card) {
                  navigate("calendar");
                  return;
                }
                navigate("calendar");
              }}
              aria-label={`${formatChineseDate(date)}${card ? `，${formatScore(card.score)} 分` : "，未记录"}`}
              className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
            >
              <span className={cn("text-[9px] font-semibold tabular-nums", card ? grade?.ink : "text-transparent")}>
                {card ? formatScore(card.score) : "0.0"}
              </span>
              <span className="relative flex h-[76px] w-full items-end justify-center">
                {card ? (
                  <span
                    className={cn(
                      "w-full max-w-[34px] rounded-t-[9px] opacity-90 transition group-hover:opacity-100",
                      grade?.bar,
                    )}
                    style={{ height: `${Math.max(18, card.score * 10)}%` }}
                  />
                ) : (
                  <span className="mb-0.5 h-14 w-full max-w-[34px] rounded-t-[9px] border border-dashed border-line bg-canvas/55" />
                )}
              </span>
              <span
                className={cn(
                  "flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[9px]",
                  isCurrent ? "bg-mint font-semibold text-sage-deep" : "text-olive",
                )}
              >
                {weekdayName(date).replace("周", "")}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[10px] text-olive">
        <span>
          {formatShortDate(dates[0])} – {formatShortDate(dates[6])}
        </span>
        <span>记录 {recorded.length} / 7 天</span>
      </div>
    </InteractiveCard>
  );
}

function RecentEchoes({
  onOpenCard,
}: {
  onOpenCard: (date: string) => void;
}) {
  const { cards, today, navigate } = useReview();
  const recent = Object.values(cards)
    .filter((card) => card.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

  return (
    <InteractiveCard className="flex h-full min-h-0 flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between">
        <div>
          <SectionLabel>RECENT ECHOES</SectionLabel>
          <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.03em] text-ink">最近的回声</h2>
        </div>
        <button
          type="button"
          onClick={() => navigate("calendar")}
          className="text-[10px] font-medium text-olive transition hover:text-sage"
        >
          全部
        </button>
      </div>

      <div className="mt-4 flex-1 space-y-1">
        {recent.map((card) => {
          const date = parseDateKey(card.date);
          const grade = gradeDefinition(card.score);
          return (
            <button
              key={card.date}
              type="button"
              onClick={() => onOpenCard(card.date)}
              className="group flex w-full items-center gap-3 rounded-control px-1.5 py-2 text-left transition hover:bg-mint/50"
            >
              <span className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-[12px] border border-line bg-canvas/70">
                <span className="serif-number text-sm font-semibold leading-none text-ink">{date.getDate()}</span>
                <span className="mt-0.5 text-[8px] leading-none text-olive">{date.getMonth() + 1} 月</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold text-ink">{card.title}</span>
                <span className="mt-1 flex items-center gap-1.5 text-[9px] text-olive">
                  <span className={cn("h-1.5 w-1.5 rounded-full", grade.dot)} />
                  {grade.label}
                </span>
              </span>
              <span className={cn("serif-number text-lg", grade.ink)}>{formatScore(card.score)}</span>
              <ChevronRight size={13} strokeWidth={1.75} aria-hidden="true" className="text-olive/40 transition group-hover:text-sage" />
            </button>
          );
        })}
        {!recent.length ? (
          <div className="flex h-full min-h-40 flex-col items-center justify-center rounded-control border border-dashed border-line text-center">
            <Leaf size={22} strokeWidth={1.75} aria-hidden="true" className="text-sage/70" />
            <p className="mt-2 text-[11px] text-olive">还没有留下卡片</p>
          </div>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => navigate("calendar")}
        className="mt-3 flex min-h-9 items-center justify-center gap-1 rounded-control border border-dashed border-line text-[10px] text-olive transition hover:border-sage/35 hover:bg-mint/40 hover:text-sage"
      >
        去月历里回看
        <ArrowRight size={12} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </InteractiveCard>
  );
}

function MonthPulse() {
  const { cards, today, navigate } = useReview();
  const currentCards = monthCards(cards, today);
  const average = averageScore(currentCards);
  const date = parseDateKey(today);

  return (
    <Card className="warm-hero flex h-full min-h-0 flex-col overflow-hidden border p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <SectionLabel>MONTH PULSE</SectionLabel>
          <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.03em] text-ink">本月微光</h2>
        </div>
        <button
          type="button"
          aria-label="打开月历"
          onClick={() => navigate("calendar")}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-warm-line bg-paper/60 text-warm-ink transition hover:bg-oat"
        >
          <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center py-4">
        <ScoreRing score={average} size={108} stroke={5} />
        <p className="mt-3 text-center text-[10px] leading-5 text-olive">
          {date.getMonth() + 1} 月已收好 {currentCards.length} 张卡片
          <br />
          记录本身，就是一种前进。
        </p>
      </div>

      <button
        type="button"
        onClick={() => navigate("calendar")}
        className="flex min-h-9 items-center justify-center gap-1.5 rounded-control border border-warm-line bg-paper/58 text-[10px] font-medium text-warm-ink transition hover:bg-paper"
      >
        翻开月历
        <ArrowRight size={12} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </Card>
  );
}

export function TodayView({
  onOpenCard,
}: {
  onOpenCard: (date: string) => void;
}) {
  const { cards, today, navigate, startReview, busy } = useReview();
  const todayCard = cards[today];
  const streak = streakFor(cards, today);
  const currentCards = monthCards(cards, today);
  const average = averageScore(currentCards);
  const date = parseDateKey(today);

  const begin = async () => {
    if (todayCard) {
      onOpenCard(today);
      return;
    }
    try {
      const result = await startReview();
      if (result === "card_exists") onOpenCard(today);
    } catch {
      // Provider reports the actionable error.
    }
  };

  return (
    <div className="animate-rise flex h-full min-h-0 flex-col gap-4">
      <section className="grid min-h-0 flex-[1.05] gap-4 xl:grid-cols-[minmax(0,1.72fr)_minmax(320px,0.9fr)]">
        <Card className="warm-hero relative min-h-0 overflow-hidden border p-5 sm:p-6">
          <div className="pointer-events-none absolute -right-14 -top-16 h-56 w-56 rounded-full border border-sage/10" />
          <div className="pointer-events-none absolute right-[8%] top-[14%] h-40 w-40 rounded-full border border-sage/12" />
          <div className="pointer-events-none absolute right-[17%] top-[24%] h-16 w-16 animate-breathe rounded-full border border-sage/18 bg-paper/40" />
          <span className="pointer-events-none absolute right-[12%] top-[17%] h-2 w-2 rounded-full bg-apricot/80" />
          <span className="pointer-events-none absolute right-[30%] top-[45%] h-1.5 w-1.5 rounded-full bg-sage/50" />

          <div className="relative flex h-full flex-col">
            <SectionLabel>
              DAILY RITUAL · {date.getMonth() + 1}.{String(date.getDate()).padStart(2, "0")}
            </SectionLabel>
            <h1 className="mt-4 max-w-[460px] font-serif text-[clamp(2.1rem,4.4vw,3.45rem)] font-semibold leading-[1.18] tracking-[-0.07em] text-ink">
              把今天，
              <br />
              <span className="text-sage">温柔地收好。</span>
            </h1>
            <p className="mt-4 max-w-[430px] text-[13px] leading-6 text-olive">
              学习、科研、生活，说说今天发生了什么。渐明会轻轻追问，再把它们整理成一张可以回看的卡片。
            </p>

            <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-7">
              <Button icon={todayCard ? CalendarDays : Sparkles} loading={busy && !todayCard} onClick={() => void begin()}>
                {todayCard ? "查看今日卡片" : "开启今日复盘"}
              </Button>
              <Button variant="secondary" icon={MessageCircle} onClick={() => navigate("chat")}>
                随便聊聊
              </Button>
            </div>
            <div className="mt-4 flex items-center gap-1.5 text-[9px] text-olive/85">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-mint/80 text-sage">
                <Sparkles size={11} strokeWidth={1.75} aria-hidden="true" />
              </span>
              约 3 分钟 · AI 会倾听，也会追问关键细节
            </div>
          </div>

          <div className="absolute bottom-7 right-6 hidden w-[214px] rounded-[18px] border border-warm-line bg-warm-soft/80 p-3.5 shadow-[0_12px_30px_rgb(70,54,37,0.04)] backdrop-blur-sm xl:block">
            <Quote size={16} strokeWidth={1.75} aria-hidden="true" className="text-apricot" />
            <p className="mt-2 font-serif text-[13px] leading-6 text-warm-deep">不必写得完整，真实就很好。</p>
            <p className="mt-2 text-[9px] text-olive/80">今日的小提示</p>
          </div>
        </Card>

        <Card className="flex min-h-0 flex-col overflow-hidden p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <SectionLabel>TODAY&apos;S CARD</SectionLabel>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.03em] text-ink">今天的卡片</h2>
            </div>
            <span className="rounded-full border border-line bg-canvas/60 px-2.5 py-1 text-[9px] font-medium text-olive">
              {todayCard ? gradeDefinition(todayCard.score).label : "待记录"}
            </span>
          </div>

          {todayCard ? (
            <div className="flex flex-1 flex-col">
              <button
                type="button"
                onClick={() => onOpenCard(todayCard.date)}
                className="group mt-4 flex flex-1 flex-col items-center justify-center text-center"
              >
                <ScoreRing score={todayCard.score} size={118} stroke={6} />
                <div className="mt-3 flex items-center gap-2">
                  <GradeBadge score={todayCard.score} />
                  <span className="text-[9px] text-olive">今日复盘</span>
                </div>
                <h3 className="mt-3 max-w-[260px] text-base font-semibold leading-6 text-ink transition group-hover:text-sage">
                  {todayCard.title}
                </h3>
                <p className="mt-1.5 line-clamp-2 max-w-[280px] text-[10px] leading-5 text-olive">
                  {todayCard.summary}
                </p>
              </button>
              <Button variant="secondary" className="mt-4 w-full" onClick={() => onOpenCard(todayCard.date)}>
                查看完整记录
                <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <div className="flex flex-1 flex-col">
              <div className="flex flex-1 flex-col items-center justify-center py-4 text-center">
                <div className="relative flex h-[108px] w-[108px] items-center justify-center rounded-full border border-dashed border-line">
                  <div className="absolute inset-3 rounded-full bg-mint/45" />
                  <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-paper text-apricot shadow-[0_8px_24px_rgb(44,62,53,0.06)]">
                    <Sun size={23} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                </div>
                <h3 className="mt-4 font-serif text-[1.25rem] font-semibold tracking-[-0.04em] text-ink">为今天留一页</h3>
                <p className="mt-1.5 max-w-[250px] text-[10px] leading-5 text-olive">
                  还没有写下今天的记录。哪怕只是一件小事，也值得被看见。
                </p>
                <Button
                  icon={Sparkles}
                  loading={busy}
                  className="mt-4"
                  onClick={() => void begin()}
                >
                  开始记录
                </Button>
              </div>
            </div>
          )}

          <div className="mt-4 grid grid-cols-3 divide-x divide-line border-t border-line pt-4 text-center">
            <div>
              <p className="serif-number text-xl text-ink">{streak}</p>
              <p className="mt-1 text-[8px] tracking-wide text-olive">连续天数</p>
            </div>
            <div>
              <p className="serif-number text-xl text-ink">{currentCards.length}</p>
              <p className="mt-1 text-[8px] tracking-wide text-olive">本月卡片</p>
            </div>
            <div>
              <p className="serif-number text-xl text-ink">{average === null ? "—" : formatScore(average)}</p>
              <p className="mt-1 text-[8px] tracking-wide text-olive">月均评分</p>
            </div>
          </div>
        </Card>
      </section>

      <section className="grid min-h-0 flex-1 gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(250px,0.72fr)]">
        <LastSevenCard today={today} />
        <RecentEchoes onOpenCard={onOpenCard} />
        <MonthPulse />
      </section>

      </div>
  );
}