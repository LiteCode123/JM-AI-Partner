const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

const pad = (value: number) => String(value).padStart(2, "0");

export function atNoon(value: Date = new Date()): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12);
}

export function todayNoon(): Date {
  return atNoon();
}

export function dateKey(value: Date): string {
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

export function monthKey(value: Date): string {
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}`;
}

export function parseDateKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = parseDateKey(value);
  return dateKey(parsed) === value;
}

export function isMonthKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value)) return false;
  const [year, month] = value.split("-").map(Number);
  return year >= 1970 && year <= 2200 && month >= 1 && month <= 12;
}

export function addDays(value: Date, amount: number): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate() + amount, 12);
}

export function addMonths(value: Date, amount: number): Date {
  return new Date(value.getFullYear(), value.getMonth() + amount, 1, 12);
}

export function startOfMonth(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), 1, 12);
}

export function endOfMonth(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth() + 1, 0, 12);
}

export function startOfWeekMonday(value: Date): Date {
  const offset = (value.getDay() + 6) % 7;
  return addDays(value, -offset);
}

export function monthDates(value: Date): Date[] {
  const count = endOfMonth(value).getDate();
  return Array.from({ length: count }, (_, index) =>
    new Date(value.getFullYear(), value.getMonth(), index + 1, 12),
  );
}

export function monthGridDates(value: Date): Date[] {
  return Array.from({ length: 42 }, (_, index) => addDays(startOfWeekMonday(startOfMonth(value)), index));
}

export function weekDates(anchor: Date): Date[] {
  const start = startOfWeekMonday(anchor);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function datesBetween(startKey: string, endKey: string): Date[] {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  const dates: Date[] = [];
  for (let cursor = start; dateKey(cursor) <= dateKey(end); cursor = addDays(cursor, 1)) {
    dates.push(cursor);
  }
  return dates;
}

export function monthDateRange(value: Date): { from: string; to: string } {
  return { from: dateKey(startOfMonth(value)), to: dateKey(endOfMonth(value)) };
}

export function formatChineseDate(value: Date): string {
  return `${value.getMonth() + 1} 月 ${value.getDate()} 日 · ${WEEKDAYS[value.getDay()]}`;
}

export function formatLongChineseDate(value: Date): string {
  return `${value.getFullYear()} 年 ${value.getMonth() + 1} 月 ${value.getDate()} 日`;
}

export function formatMonthTitle(value: Date): string {
  return `${value.getFullYear()} 年 ${value.getMonth() + 1} 月`;
}

export function formatShortDate(value: Date): string {
  return `${value.getMonth() + 1}/${value.getDate()}`;
}

export function formatNumericDate(value: Date): string {
  return `${pad(value.getMonth() + 1)}.${pad(value.getDate())}`;
}

export function weekdayName(value: Date): string {
  return WEEKDAYS[value.getDay()];
}

export function formatDateRange(start: Date, end: Date): string {
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

export function sameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

export function isToday(value: Date, todayKey: string): boolean {
  return dateKey(value) === todayKey;
}

export function weekIndexForDate(anchor: Date, value: Date): number {
  const gridStart = startOfWeekMonday(startOfMonth(anchor));
  const diff = Math.round((atNoon(value).getTime() - gridStart.getTime()) / 86_400_000);
  return Math.max(0, Math.min(5, Math.floor(diff / 7)));
}

export function weekAnchorForMonth(anchor: Date, index: number): Date {
  const gridStart = startOfWeekMonday(startOfMonth(anchor));
  return addDays(gridStart, index * 7 + 3);
}

export function timezoneOffsetLabel(): string {
  const offset = -new Date().getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const hours = Math.floor(Math.abs(offset) / 60);
  const minutes = Math.abs(offset) % 60;
  return `UTC${sign}${hours}${minutes ? `:${pad(minutes)}` : ""}`;
}

export function resolveTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
}

export function monthKeyToDate(key: string): Date {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1, 12);
}