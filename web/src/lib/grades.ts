import type { DailyCard, GradeId } from "@/src/types";
import { addDays, dateKey, parseDateKey } from "@/src/lib/date";

export interface GradeDefinition {
  id: GradeId;
  label: string;
  min: number;
  max: number;
  chip: string;
  dot: string;
  bar: string;
  cell: string;
  ink: string;
}

export const GRADES: Record<GradeId, GradeDefinition> = {
  low: {
    id: "low",
    label: "低效",
    min: 0,
    max: 5.9,
    chip: "bg-grade-low text-grade-low-ink",
    dot: "bg-[#c99466]",
    bar: "bg-[#d7b58c]",
    cell: "bg-grade-low",
    ink: "text-grade-low-ink",
  },
  normal: {
    id: "normal",
    label: "正常推进",
    min: 6,
    max: 6.9,
    chip: "bg-grade-normal text-grade-normal-ink",
    dot: "bg-[#d1ae69]",
    bar: "bg-[#d7be8a]",
    cell: "bg-grade-normal",
    ink: "text-grade-normal-ink",
  },
  good: {
    id: "good",
    label: "良好",
    min: 7,
    max: 7.9,
    chip: "bg-grade-good text-grade-good-ink",
    dot: "bg-[#8da67b]",
    bar: "bg-[#94ac80]",
    cell: "bg-grade-good",
    ink: "text-grade-good-ink",
  },
  excellent: {
    id: "excellent",
    label: "优秀",
    min: 8,
    max: 10,
    chip: "bg-grade-excellent text-grade-excellent-ink",
    dot: "bg-[#5b8266]",
    bar: "bg-[#5b8266]",
    cell: "bg-grade-excellent",
    ink: "text-grade-excellent-ink",
  },
};

export const GRADE_ORDER: GradeId[] = ["low", "normal", "good", "excellent"];

export function gradeFor(score: number): GradeId {
  if (score >= 8) return "excellent";
  if (score >= 7) return "good";
  if (score >= 6) return "normal";
  return "low";
}

export function gradeDefinition(score: number): GradeDefinition {
  return GRADES[gradeFor(score)];
}

export function formatScore(score: number): string {
  return score.toFixed(1);
}

export function averageScore(cards: DailyCard[]): number | null {
  if (!cards.length) return null;
  return cards.reduce((sum, card) => sum + card.score, 0) / cards.length;
}

export function streakFor(cardsByDate: Record<string, DailyCard>, todayKey: string): number {
  const cursor = cardsByDate[todayKey] ? parseDateKey(todayKey) : addDays(parseDateKey(todayKey), -1);
  let count = 0;
  while (count < 400) {
    const key = dateKey(cursor);
    if (!cardsByDate[key]) break;
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

export interface GradeCounts {
  low: number;
  normal: number;
  good: number;
  excellent: number;
}

export function countGrades(cards: DailyCard[]): GradeCounts {
  const counts: GradeCounts = { low: 0, normal: 0, good: 0, excellent: 0 };
  for (const card of cards) counts[gradeFor(card.score)] += 1;
  return counts;
}