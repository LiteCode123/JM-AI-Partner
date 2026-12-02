import type { DailyCard, ReviewReport } from "../types";
import { gradeFor } from "./grades";

export function isReportDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Summarize the complete Monday–Sunday week, including dates across month/year boundaries. */
export function buildWeeklyReport(cards: DailyCard[], anchor: string): ReviewReport {
  if (!isReportDate(anchor)) throw new Error("Invalid report date");
  const monday = new Date(`${anchor}T12:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
  const byDate = new Map(cards.map((card) => [card.date, card]));
  const recorded = dates.map((date) => byDate.get(date)).filter((card): card is DailyCard => Boolean(card));
  const gradeCounts = { low: 0, normal: 0, good: 0, excellent: 0 };
  for (const card of recorded) gradeCounts[gradeFor(card.score)] += 1;
  return {
    kind: "week",
    label: `${dates[0]} – ${dates[6]}`,
    rangeStart: dates[0],
    rangeEnd: dates[6],
    dayCount: 7,
    recordedCount: recorded.length,
    average: recorded.length
      ? Number((recorded.reduce((sum, card) => sum + card.score, 0) / recorded.length).toFixed(1))
      : null,
    gradeCounts,
    sources: dates.map((date) => {
      const card = byDate.get(date);
      return card
        ? { date, title: card.title, summary: card.summary, score: card.score, grade: gradeFor(card.score) }
        : { date, title: "未复盘", score: null, grade: null };
    }),
    highlights: [...recorded]
      .sort((a, b) => b.score - a.score || b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 3),
  };
}
