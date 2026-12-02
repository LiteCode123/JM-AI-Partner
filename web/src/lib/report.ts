import type { DailyCard, ReportSource, ReviewReport } from "@/src/types";
import { dateKey, formatMonthTitle, monthDates } from "@/src/lib/date";
import { averageScore, countGrades, gradeFor } from "@/src/lib/grades";
import { buildWeeklyReport } from "@/src/lib/weekly-report";

interface ReportOptions {
  kind: "week" | "month";
  anchor: Date;
  month: Date;
}

function sourceFromCard(card: DailyCard): ReportSource {
  return {
    date: card.date,
    title: card.title,
    summary: card.summary,
    score: card.score,
    grade: gradeFor(card.score),
  };
}

function sourceFromEmpty(date: string): ReportSource {
  return { date, title: "未复盘", score: null, grade: null };
}

export function buildReport(
  cardsByDate: Record<string, DailyCard>,
  options: ReportOptions,
): ReviewReport {
  if (options.kind === "week") {
    return buildWeeklyReport(Object.values(cardsByDate), dateKey(options.anchor));
  }

  const periodDates = monthDates(options.month);
  const recorded = periodDates
    .map((date) => cardsByDate[dateKey(date)])
    .filter((card): card is DailyCard => Boolean(card));

  const sources = periodDates.map((date) => {
    const key = dateKey(date);
    const card = cardsByDate[key];
    return card ? sourceFromCard(card) : sourceFromEmpty(key);
  });

  const highlights = [...recorded]
    .sort((a, b) => b.score - a.score || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);

  return {
    kind: "month",
    label: formatMonthTitle(options.month),
    rangeStart: dateKey(periodDates[0]),
    rangeEnd: dateKey(periodDates[periodDates.length - 1]),
    dayCount: periodDates.length,
    recordedCount: recorded.length,
    average: averageScore(recorded),
    gradeCounts: countGrades(recorded),
    sources,
    highlights,
  };
}