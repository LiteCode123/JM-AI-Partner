import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Files,
  Plus,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { useReview } from "@/src/app/ReviewProvider";
import type { DailyCard } from "@/src/types";
import {
  addMonths,
  dateKey,
  formatChineseDate,
  formatMonthTitle,
  monthDates,
  monthGridDates,
  parseDateKey,
  sameMonth,
  startOfMonth,
} from "@/src/lib/date";
import {
  formatScore,
  gradeDefinition,
  GRADE_ORDER,
  GRADES,
} from "@/src/lib/grades";
import { Button, Card, IconButton } from "@/src/components/Primitives";

const weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

function CalendarDay({
  date,
  card,
  outside,
  isToday,
  onOpenCard,
  onOpenEditor,
}: {
  date: Date;
  card?: DailyCard;
  outside: boolean;
  isToday: boolean;
  onOpenCard: (date: string) => void;
  onOpenEditor: (date: string) => void;
}) {
  const key = dateKey(date);
  const grade = card ? gradeDefinition(card.score) : null;
  const label = `${formatChineseDate(date)}${card ? `，${card.summary}，${formatScore(card.score)} 分，${grade?.label}` : "，未复盘，点击补录"}`;

  if (outside) {
    return (
      <div
        aria-hidden="true"
        className="flex h-full min-h-[52px] flex-col rounded-[10px] border border-transparent px-1.5 py-1 text-olive/60 opacity-35 md:rounded-[15px] md:p-2.5"
      >
        <span className="text-[9px] tabular-nums md:text-[10px]">{date.getDate()}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => (card ? onOpenCard(key) : onOpenEditor(key))}
      className={cn(
        "group relative flex h-full min-h-[52px] flex-col overflow-hidden rounded-[10px] border p-1.5 text-left transition duration-300 md:rounded-[15px] md:p-2.5",
        card
          ? cn("border-transparent hover:-translate-y-0.5 hover:shadow-[0_9px_24px_rgb(44,62,53,0.07)]", grade?.cell)
          : "border-line bg-mint/35 hover:-translate-y-0.5 hover:border-sage/30 hover:bg-mint/55",
        isToday && !card && "border-sage/35 bg-mint/30",
        isToday && "ring-1 ring-inset ring-sage/20",
      )}
    >
      <span className="flex items-start justify-between gap-1">
        <span
          className={cn(
            "flex items-center gap-1 text-[9px] font-semibold tabular-nums md:text-[11px]",
            card ? "text-ink" : "text-olive",
          )}
        >
          {date.getDate()}
          {isToday ? <span className="h-1.5 w-1.5 rounded-full bg-sage" /> : null}
        </span>
        {card ? (
          <span className={cn("serif-number text-[10px] md:text-[13px]", grade?.ink)}>
            {formatScore(card.score)}
          </span>
        ) : (
          <span className="hidden h-5 w-5 items-center justify-center rounded-full bg-paper/75 text-olive opacity-0 transition group-hover:opacity-100 md:flex">
            <Plus size={12} strokeWidth={1.75} aria-hidden="true" />
          </span>
        )}
      </span>

      {card ? (
        <>
          <span className="mt-auto hidden text-[11px] leading-[1.55] text-ink/88 md:line-clamp-2">
            {card.summary}
          </span>
          <span className={cn("mt-1 hidden items-center gap-1 text-[8px] md:flex", grade?.ink)}>
            <span className={cn("h-1 w-1 rounded-full", grade?.dot)} />
            {grade?.label}
                      </span>
          <span className={cn("mt-auto h-1 w-1 rounded-full md:hidden", grade?.dot)} />
        </>
      ) : (
        <>
          <span className="mt-auto text-[8px] leading-4 text-olive md:text-[10px]">
            {isToday ? "为今天留一页" : "留一页"}
          </span>
          <span className="mt-1 hidden text-[8px] text-sage opacity-0 transition group-hover:opacity-100 md:block">
            点击补录
          </span>
        </>
      )}
    </button>
  );
}


export function CalendarView({
  onOpenCard,
  onOpenEditor,
  onOpenReport,
}: {
  onOpenCard: (date: string) => void;
  onOpenEditor: (date: string) => void;
  onOpenReport: (kind: "week" | "month") => void;
}) {
  const { cards, month, changeMonth, today } = useReview();
  const [pending, setPending] = useState(false);
  const gridDates = monthGridDates(month);
  const currentMonthCards = monthDates(month)
    .map((date) => cards[dateKey(date)])
    .filter((card): card is DailyCard => Boolean(card));
  const isCurrentMonth = sameMonth(month, parseDateKey(today));

  const moveMonth = async (amount: number) => {
    setPending(true);
    try {
      await changeMonth(addMonths(month, amount));
    } finally {
      setPending(false);
    }
  };

  const returnToCurrent = async () => {
    setPending(true);
    try {
      await changeMonth(startOfMonth(parseDateKey(today)));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="animate-rise flex h-full min-h-0 flex-col">
      <Card className="flex h-full min-h-0 flex-col overflow-hidden p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 border-b border-line pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-[clamp(1.45rem,2.6vw,1.9rem)] font-semibold tracking-[-0.04em] text-ink">
                {formatMonthTitle(month)}
              </h1>
              {isCurrentMonth ? (
                <span className="rounded-full bg-mint px-2 py-1 text-[8px] font-semibold text-sage">本月</span>
              ) : null}
            </div>
            <p className="mt-1 text-[10px] text-olive">
              已复盘 {currentMonthCards.length} 天 · 点击日期查看或补录
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="secondary"
              className="min-h-8 px-3 text-[10px]"
              icon={FileText}
              onClick={() => onOpenReport("week")}
            >
              周报
            </Button>
            <Button
              className="min-h-8 px-3 text-[10px]"
              icon={Files}
              onClick={() => onOpenReport("month")}
            >
              月报
            </Button>
            <span className="mx-0.5 hidden h-5 w-px bg-line sm:block" />
            <IconButton
              label="上个月"
              icon={ChevronLeft}
              size="sm"
              disabled={pending}
              onClick={() => void moveMonth(-1)}
            />
            <button
              type="button"
              disabled={pending}
              onClick={() => void returnToCurrent()}
              className="h-8 rounded-control border border-line bg-paper px-3 text-[10px] font-medium text-olive transition hover:border-sage/30 hover:text-ink disabled:opacity-50"
            >
              回到本月
            </button>
            <IconButton
              label="下个月"
              icon={ChevronRight}
              size="sm"
              disabled={pending}
              onClick={() => void moveMonth(1)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 text-[8px] text-olive sm:text-[9px]">
          {[
            { label: "未复盘", dot: "bg-mint border border-line" },
            ...GRADE_ORDER.map((grade) => ({
              label: GRADES[grade].label,
              dot: GRADES[grade].dot,
            })),
          ].map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span className={cn("h-2 w-2 rounded-[3px]", item.dot)} />
              {item.label}
            </span>
          ))}
          <button
            type="button"
            onClick={() => onOpenReport("month")}
            className="ml-auto inline-flex items-center gap-1 font-medium text-sage transition hover:text-sage-hover"
          >
            查看本月报告
            <ChevronRight size={11} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 md:gap-2">
          {weekdays.map((day) => (
            <div key={day} className="pb-1.5 text-center text-[8px] font-medium tracking-wide text-olive md:text-[9px]">
              {day}
            </div>
          ))}
        </div>
        <div className="mt-1 grid min-h-0 flex-1 grid-cols-7 grid-rows-6 gap-1 sm:gap-1.5 md:gap-2">
          {gridDates.map((date) => (
            <CalendarDay
              key={dateKey(date)}
              date={date}
              card={date.getMonth() === month.getMonth() ? cards[dateKey(date)] : undefined}
              outside={date.getMonth() !== month.getMonth()}
              isToday={dateKey(date) === today}
              onOpenCard={onOpenCard}
              onOpenEditor={onOpenEditor}
            />
          ))}
        </div>
      </Card>
    </div>
  );
}