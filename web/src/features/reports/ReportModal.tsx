import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Files,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useReview } from "@/src/app/ReviewProvider";
import type { ReportSource, ReviewReport } from "@/src/types";
import {
  addDays,
  addMonths,
  endOfMonth,
  formatMonthTitle,
  formatShortDate,
  formatNumericDate,
  formatLongChineseDate,
  parseDateKey,
  sameMonth,
  startOfMonth,
  weekdayName,
  weekDates,
} from "@/src/lib/date";
import { formatScore, gradeFor, GRADES } from "@/src/lib/grades";
import { Button, IconButton, Modal, SectionLabel } from "@/src/components/Primitives";
import { MonthlyReportBody } from "./MonthlyReportBody";
import { downloadReportImage } from "@/src/lib/report-image";

const REPORT_ANCHOR = "2026-11-28";

function initialCursor(kind: "week" | "month"): Date {
  const anchor = parseDateKey(REPORT_ANCHOR);
  return kind === "month" ? startOfMonth(anchor) : anchor;
}

function reportFileName(report: ReviewReport): string {
  return report.kind === "week"
    ? `jianming-week-${report.rangeStart}.md`
    : `jianming-month-${report.rangeStart.slice(0, 7)}.md`;
}

function reportMarkdown(report: ReviewReport): string {
  const lines: string[] = [
    `# 渐明 · ${report.kind === "week" ? "周报" : "月报"}`,
    "",
    `> ${report.label} · 已记录 ${report.recordedCount}/${report.dayCount} 天`,
    "",
    "## 本期概览",
    "",
    `- 平均评分：${report.average === null ? "暂无" : `${formatScore(report.average)} / 10`}`,
    `- 已记录天数：${report.recordedCount} / ${report.dayCount}`,
    `- 高光时刻：${report.highlights.length ? `${report.highlights[0].title}（${formatScore(report.highlights[0].score)} 分）` : "暂无"}`,
    "",
    "## 每日记录",
    "",
    "| 日期 | 星期 | 摘要 | 评分 | 等级 |",
    "| --- | --- | --- | --- | --- |",
    ...report.sources.map((source) => {
      const date = parseDateKey(source.date);
      const grade = source.grade ? GRADES[source.grade].label : "未复盘";
      return `| ${formatNumericDate(date)} | ${weekdayName(date)} | ${source.title} | ${source.score === null ? "—" : formatScore(source.score)} | ${grade} |`;
    }),
    "",
    "## 本期高光",
    "",
    ...(report.highlights.length
      ? report.highlights.map(
          (card, index) =>
            `${index + 1}. ${card.title}（${formatScore(card.score)} 分）— ${card.summary}`,
        )
      : ["本期暂无高光记录。"]),
    "",
    "---",
    "由渐明根据每日卡片直接汇总生成，未调用 AI。",
  ];
  return lines.join("\n");
}

function downloadReport(report: ReviewReport) {
  const blob = new Blob([reportMarkdown(report)], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = reportFileName(report);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function ReportSkeleton() {
  return (
    <div className="space-y-4" aria-label="正在生成报告">
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-[118px] animate-pulse rounded-[18px] border border-line bg-canvas/55" />
        ))}
      </div>
      <div className="h-[262px] animate-pulse rounded-[18px] border border-line bg-canvas/45" />
      <div className="h-[140px] animate-pulse rounded-[18px] border border-line bg-canvas/45" />
    </div>
  );
}

function WeeklySourceRow({ source, onOpen }: { source: ReportSource; onOpen: () => void }) {
  const date = parseDateKey(source.date);
  const recorded = source.score !== null;
  return (
    <button
      type="button"
      disabled={!recorded}
      onClick={onOpen}
      className={cn(
        "flex min-h-[76px] w-full items-center gap-3 px-4 py-5 text-left transition sm:gap-6 sm:px-5",
        "focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sage",
        recorded ? "hover:bg-mint/30" : "cursor-default text-olive/60",
      )}
    >
      <span className="flex w-11 shrink-0 flex-col gap-1.5 text-[10px] text-olive sm:w-14">
        <span>{weekdayName(date)}</span>
        <span className="tabular-nums">{formatNumericDate(date)}</span>
      </span>
      <span className={cn("min-w-0 flex-1 whitespace-pre-line break-words text-[12px] leading-6", recorded ? "font-medium text-ink" : "text-olive/60")}>
        {recorded ? source.summary || source.title : "未复盘"}
      </span>
      <span className="serif-number shrink-0 text-xl tabular-nums text-sage sm:text-2xl">
        {source.score === null ? "—" : formatScore(source.score)}
      </span>
      <ChevronRight size={15} strokeWidth={1.75} aria-hidden="true" className={recorded ? "shrink-0 text-olive" : "shrink-0 text-transparent"} />
    </button>
  );
}

function SourceRow({ source, onOpen }: { source: ReportSource; onOpen: () => void }) {
  const date = parseDateKey(source.date);
  const grade = source.grade ? GRADES[source.grade] : null;
  return (
    <button
      type="button"
      disabled={source.score === null}
      onClick={onOpen}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-[12px] border px-2.5 py-2 text-left transition",
        source.score === null
          ? "cursor-default border-transparent bg-canvas/45 text-olive"
          : "border-line bg-paper hover:border-sage/25 hover:bg-mint/30",
      )}
    >
      <span className="flex w-12 shrink-0 flex-col items-center justify-center border-r border-line pr-2">
        <span className="text-[9px] font-semibold tabular-nums text-ink">{formatNumericDate(date)}</span>
        <span className="mt-0.5 text-[8px] text-olive">{weekdayName(date)}</span>
      </span>
      <span className="min-w-0 flex-1 truncate text-[10px] text-ink">{source.title}</span>
      {source.score === null ? (
        <span className="text-[8px] text-olive">未复盘</span>
      ) : (
        <>
          <span className={cn("text-[8px]", grade?.ink)}>{grade?.label}</span>
          <span className={cn("serif-number text-sm", grade?.ink)}>{formatScore(source.score)}</span>
          <ArrowUpRight size={11} strokeWidth={1.75} aria-hidden="true" className="text-olive/50" />
        </>
      )}
    </button>
  );
}

export function ReportModal({
  initialKind,
  onClose,
  onOpenCard,
}: {
  initialKind: "week" | "month";
  onClose: () => void;
  onOpenCard: (date: string) => void;
}) {
  const { loadReport } = useReview();
  const [kind, setKind] = useState(initialKind);
  const [cursor, setCursor] = useState(() => initialCursor(initialKind));
  const [report, setReport] = useState<ReviewReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);
  const weeklyFirstPageRef = useRef<HTMLDivElement>(null);
  const exportInProgress = useRef(false);
  const loadReportRef = useRef(loadReport);

  useLayoutEffect(() => {
    loadReportRef.current = loadReport;
  }, [loadReport]);

  useLayoutEffect(() => {
    reportRef.current?.parentElement?.scrollTo({ top: 0, behavior: "instant" });
  }, [cursor, kind]);

  useLayoutEffect(() => {
    if (kind !== "week") return;
    const page = weeklyFirstPageRef.current;
    const reportRoot = page?.closest(".weekly-report");
    const viewport = reportRoot?.parentElement;
    if (!page || !viewport) return;
    const fitFirstPage = () => {
      const top = page.getBoundingClientRect().top - viewport.getBoundingClientRect().top
        - viewport.clientTop + viewport.scrollTop;
      page.style.minHeight = `${Math.max(0, Math.floor(viewport.clientHeight - top))}px`;
    };
    fitFirstPage();
    const observer = new ResizeObserver(fitFirstPage);
    observer.observe(viewport);
    if (reportRoot.firstElementChild) observer.observe(reportRoot.firstElementChild);
    return () => observer.disconnect();
  }, [kind, report?.rangeStart]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    loadReportRef.current(kind, cursor)
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(loadError instanceof Error ? loadError.message : "报告生成失败。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cursor, kind]);

  const switchKind = (next: "week" | "month") => {
    if (next === kind) return;
    setKind(next);
    if (next === "month") {
      setCursor(startOfMonth(cursor));
    } else {
      const anchor = parseDateKey(REPORT_ANCHOR);
      setCursor(sameMonth(cursor, anchor) ? anchor : addDays(startOfMonth(cursor), 14));
    }
  };

  const move = (amount: number) => {
    setCursor((current) => (kind === "week" ? addDays(current, amount * 7) : addMonths(current, amount)));
  };

  const rangeLabel = useMemo(() => {
    if (!report) {
      return kind === "week"
        ? `${formatShortDate(cursor)} 所在的一周`
        : formatMonthTitle(cursor);
    }
    if (kind === "week") {
      return `${formatShortDate(parseDateKey(report.rangeStart))} – ${formatShortDate(parseDateKey(report.rangeEnd))}`;
    }
    return report.label;
  }, [cursor, kind, report]);

  const exportReport = async () => {
    if (!report || report.kind !== kind || loading) return;
    if (!reportRef.current || exportInProgress.current) return;
    exportInProgress.current = true;
    setExporting(true);
    try {
      const fileName = kind === "week"
        ? `渐明-周报-${report.rangeStart}-${report.rangeEnd}.png`
        : `渐明-月报-${report.rangeStart.slice(0, 7)}.png`;
      await downloadReportImage(reportRef.current, fileName);
      toast.success(`${kind === "week" ? "周报" : "月报"}图片已导出。`, { description: fileName });
    } catch {
      toast.error("图片导出失败，请重试。");
    } finally {
      exportInProgress.current = false;
      setExporting(false);
    }
  };

  const topHighlight = report?.highlights[0];
  const selectedWeek = weekDates(cursor);
  const weeklyDateLabel = `${formatLongChineseDate(selectedWeek[0])} — ${formatLongChineseDate(selectedWeek[6])}`;
  const monthlyDateLabel = `${formatLongChineseDate(startOfMonth(cursor))} — ${formatLongChineseDate(endOfMonth(cursor))}`;

  return (
    <Modal
      open
      onClose={onClose}
      title={kind === "week" ? "周报" : "月报"}
      hideHeader
      fixedHeight
      description={kind === "week" ? "周一至周日，由每日卡片自动汇总。" : "按日期读取最新卡片直接汇总，生成报告时不调用 AI。"}
      size="xl"
    >
      <div ref={reportRef} className={kind === "week" ? "weekly-report" : "monthly-report"}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <SectionLabel className="normal-case">{kind === "week" ? "Seven days, a little further" : "A month of quiet progress"}</SectionLabel>
          <h3 className="mt-2 font-serif text-[clamp(1.55rem,3vw,2rem)] font-semibold tracking-[-0.045em] text-ink">
            {kind === "week" ? "这一周，慢慢向前。" : "点滴积累，自有回响。"}
          </h3>
          <p className="mt-1.5 text-[10px] leading-5 text-olive">
            {kind === "week" ? weeklyDateLabel : monthlyDateLabel}
          </p>
        </div>

        <div data-report-controls className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-line bg-canvas/55 p-1">
            <button
              type="button"
              onClick={() => switchKind("week")}
              className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-semibold transition", kind === "week" ? "bg-paper text-ink shadow-sm" : "text-olive hover:text-ink")}
            >
              <FileText size={12} strokeWidth={1.75} aria-hidden="true" />
              周报
            </button>
            <button
              type="button"
              onClick={() => switchKind("month")}
              className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-semibold transition", kind === "month" ? "bg-sage text-on-sage shadow-sm" : "text-olive hover:text-ink")}
            >
              <Files size={12} strokeWidth={1.75} aria-hidden="true" />
              月报
            </button>
          </div>
          <div className="flex items-center rounded-full border border-line bg-paper/60 p-0.5">
            <button
              type="button"
              aria-label={kind === "week" ? "上一周" : "上个月"}
              onClick={() => move(-1)}
              className="flex h-7 w-7 items-center justify-center rounded-full text-olive transition hover:bg-mint hover:text-ink"
            >
              <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <span className="w-[140px] shrink-0 px-1 text-center text-[9px] font-medium tabular-nums text-ink">
              {kind === "month" ? formatMonthTitle(cursor) : rangeLabel}
            </span>
            <button
              type="button"
              aria-label={kind === "week" ? "下一周" : "下个月"}
              onClick={() => move(1)}
              className="flex h-7 w-7 items-center justify-center rounded-full text-olive transition hover:bg-mint hover:text-ink"
            >
              <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <IconButton label="关闭" icon={X} onClick={onClose} />
        </div>
      </div>

      {loading || (!error && report?.kind !== kind) ? (
        <div className="mt-5">
          <div className="mb-4 flex items-center gap-2 text-[10px] text-olive">
            <LoaderCircle size={13} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
            正在读取卡片并汇总…
          </div>
          <ReportSkeleton />
        </div>
      ) : error ? (
        <div className="mt-5 flex min-h-[300px] flex-col items-center justify-center rounded-[18px] border border-dashed border-line bg-canvas/35 px-6 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-oat/55 text-warm-ink">
            <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-semibold text-ink">报告暂时没有生成</p>
          <p className="mt-1.5 max-w-sm text-[10px] leading-5 text-olive">{error}</p>
          <Button variant="secondary" className="mt-4" onClick={() => setCursor((value) => new Date(value))}>
            再试一次
          </Button>
        </div>
      ) : report && kind === "month" ? (
        <>
          <MonthlyReportBody report={report} onOpenCard={onOpenCard} />
          <div className="mt-8 flex flex-col gap-4 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm leading-6 text-olive">从每日卡片汇总，记录会随着你一起更新。</p>
            <div data-report-controls className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={onClose}>
                完成
              </Button>
              <Button icon={Download} onClick={exportReport} loading={exporting}>
                {exporting ? "正在导出…" : "导出图片"}
              </Button>
            </div>
          </div>
        </>
      ) : report ? (
        <div className="mt-5">
          <div
            ref={weeklyFirstPageRef}
            data-report-first-page
            className="flex flex-col justify-between gap-6 pb-4"
          >
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-[18px] border border-line bg-[linear-gradient(145deg,rgba(232,241,236,0.45),rgba(252,253,251,0.96))] p-4">
              <SectionLabel>平均评分</SectionLabel>
              <div className="mt-3 flex items-end gap-1">
                <span className="serif-number text-4xl leading-none text-ink">
                  {report.average === null ? "—" : formatScore(report.average)}
                </span>
                <span className="pb-0.5 text-[9px] text-olive">/ 10</span>
              </div>
              <p className="mt-2 text-[9px] text-olive">只统计已记录的日期</p>
            </div>

            <div className="rounded-[18px] border border-line bg-paper p-4">
              <SectionLabel>已记录</SectionLabel>
              <div className="mt-3 flex items-end gap-1">
                <span className="serif-number text-4xl leading-none text-ink">{report.recordedCount}</span>
                <span className="pb-0.5 text-[9px] text-olive">/ {report.dayCount} 天</span>
              </div>
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-mint">
                <div
                  className="h-full rounded-full bg-sage"
                  style={{ width: `${(report.recordedCount / report.dayCount) * 100}%` }}
                />
              </div>
            </div>

            <div className="warm-panel rounded-[18px] border p-4">
              <div className="flex items-center justify-between">
                <SectionLabel>{kind === "week" ? "本周高光" : "HIGHLIGHT"}</SectionLabel>
                <Sparkles size={13} strokeWidth={1.75} aria-hidden="true" className="text-apricot" />
              </div>
              {topHighlight ? (
                <>
                  <p className="mt-3 line-clamp-1 text-[13px] font-semibold text-ink">{topHighlight.title}</p>
                  <p className="mt-1.5 flex items-center gap-1 text-[9px] text-olive">
                    <span className="h-1.5 w-1.5 rounded-full bg-sage" />
                    {formatShortDate(parseDateKey(topHighlight.date))} · {formatScore(topHighlight.score)} 分
                  </p>
                </>
              ) : (
                <p className="mt-3 text-[11px] text-olive">等待第一张卡片。</p>
              )}
            </div>
          </div>

          <div className={cn("rounded-[18px] border border-line bg-paper p-4 sm:p-5", kind === "week" && "flex flex-1 flex-col")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <SectionLabel>DAILY RHYTHM</SectionLabel>
                <h4 className="mt-1.5 text-sm font-semibold text-ink">每日分数</h4>
              </div>
              <span className="text-[9px] text-olive">未记录的日期显示为浅色虚线</span>
            </div>
            <div className={kind === "week" ? "flex flex-1 flex-col overflow-x-auto" : undefined}>
            <div
              className={cn("mt-5 flex items-stretch gap-[2px] sm:gap-1.5", kind === "week" ? "min-h-[210px] flex-1 min-w-[336px]" : "h-[174px]")}
              role="img"
              aria-label={`${kind === "week" ? "本周" : "本月"}每日评分柱状图`}
            >
              {report.sources.map((source) => {
                const grade = source.grade ? GRADES[source.grade] : null;
                const date = parseDateKey(source.date);
                const barPercent = source.score === null ? 0 : Math.max(4, source.score * 10);
                const showLabel =
                  kind === "week" || date.getDate() === 1 || date.getDate() % 5 === 0;
                return (
                  <div key={source.date} className="flex min-w-0 flex-1 flex-col items-center gap-1.5" title={`${source.date} · ${source.score === null ? "未复盘" : `${formatScore(source.score)} 分 · ${source.title}`}`}>
                    <div className="relative flex min-h-0 w-full flex-1 flex-col items-center justify-end">
                      <div style={{ flexGrow: 100 - barPercent, flexBasis: 0 }} aria-hidden="true" />
                      <span
                        className={cn("w-full max-w-[48px] rounded-t-[5px] transition-all duration-300", source.score === null ? "border border-dashed border-line bg-canvas/60" : grade?.bar)}
                        style={source.score === null ? { flex: "0 0 6px" } : { flexGrow: barPercent, flexBasis: 0 }}
                      />
                      <span
                        className={cn("pointer-events-none absolute left-1/2 -translate-x-1/2 text-[10px] font-semibold tabular-nums", grade?.ink ?? "text-olive/50")}
                        style={{ bottom: `calc(${barPercent}% + 6px)` }}
                      >
                        {source.score === null ? "—" : formatScore(source.score)}
                      </span>
                    </div>
                    <span className="text-[9px] text-olive">{weekdayName(date)}</span>
                    <span className="text-[8px] tabular-nums text-olive/70">{showLabel ? formatShortDate(date) : ""}</span>
                  </div>
                );
              })}
            </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[8px] text-olive">
              {Object.entries(GRADES).map(([id, grade]) => (
                <span key={id} className="inline-flex items-center gap-1">
                  <span className={cn("h-1.5 w-1.5 rounded-full", grade.dot)} />
                  {grade.label}
                </span>
              ))}
            </div>
          </div>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between">
              <div>
                <SectionLabel>MOMENTS</SectionLabel>
                <h4 className={cn("font-serif font-semibold text-ink", kind === "week" ? "mt-2 text-[clamp(1.4rem,2.5vw,1.85rem)] tracking-[-0.035em]" : "mt-1.5 text-lg tracking-[-0.03em]")}>{kind === "week" ? "本周的三个瞬间" : "本期的三个瞬间"}</h4>
              </div>
              <span className="text-[8px] text-olive">按评分挑选</span>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {report.highlights.map((card, index) => (
                <button
                  key={card.date}
                  type="button"
                  onClick={() => onOpenCard(card.date)}
                  className="group rounded-[16px] border border-line bg-paper p-3.5 text-left transition hover:-translate-y-0.5 hover:border-sage/30 hover:shadow-soft"
                >
                  <div className="flex items-center justify-between text-[8px] text-olive">
                    <span className="serif-number text-[11px] text-warm-ink">0{index + 1}</span>
                    <span className={cn("rounded-full px-2 py-0.5 font-semibold", GRADES[gradeFor(card.score)].chip)}>
                      {formatScore(card.score)}
                    </span>
                  </div>
                  <p className={cn("mt-2 font-semibold text-ink group-hover:text-sage", kind === "week" ? "whitespace-pre-wrap break-words text-[14px] leading-6" : "line-clamp-1 text-[11px]")}>{card.title}</p>
                  {kind !== "week" ? <>
                  <p className="mt-1 flex items-center gap-1 text-[8px] text-olive">
                    <span className="h-1 w-1 rounded-full bg-sage" />
                    {formatShortDate(parseDateKey(card.date))} · {formatScore(card.score)} 分
                  </p>
                  <p className="mt-2 line-clamp-2 text-[9px] leading-4 text-olive">{card.aiComment || card.summary}</p>
                  </> : null}
                </button>
              ))}
              {!report.highlights.length ? (
                <div className="col-span-full rounded-[16px] border border-dashed border-line px-4 py-8 text-center text-[10px] text-olive">
                  本期还没有记录，先从今天开始也可以。
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-5">
            {kind === "week" ? (
              <>
                <SectionLabel>DAY BY DAY</SectionLabel>
                <h4 className="mt-2 font-serif text-[clamp(1.4rem,2.5vw,1.85rem)] font-semibold tracking-[-0.035em] text-ink">七天，都在这里</h4>
                <p className="mt-2 text-[11px] leading-6 text-olive">周一至周日完整保留，点击查看当天卡片。</p>
                <div className="mt-5 divide-y divide-line overflow-hidden rounded-[18px] border border-line bg-paper">
                  {report.sources.map((source) => (
                    <WeeklySourceRow key={source.date} source={source} onOpen={() => onOpenCard(source.date)} />
                  ))}
                </div>
              </>
            ) : (
              <>
            <div className="flex items-center justify-between">
              <div>
                <SectionLabel>SOURCES</SectionLabel>
                <h4 className="mt-1.5 text-sm font-semibold text-ink">来源卡片</h4>
              </div>
              <span className="text-[8px] text-olive">点击有记录的日期查看</span>
            </div>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {report.sources.map((source) => (
                <SourceRow key={source.date} source={source} onOpen={() => onOpenCard(source.date)} />
              ))}
            </div>
              </>
            )}
          </div>

          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-center gap-1.5 text-[8px] text-olive">
              <CalendarDays size={11} strokeWidth={1.75} aria-hidden="true" />
              按当前卡片实时汇总，补录或修改后会立即反映
            </span>
            <div data-report-controls className="flex flex-col gap-2 sm:flex-row">
              <Button variant="secondary" onClick={onClose}>
                <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                完成
              </Button>
              <Button icon={Download} onClick={exportReport} loading={exporting}>
                {exporting ? "正在导出…" : "导出图片"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      </div>
    </Modal>
  );
}
