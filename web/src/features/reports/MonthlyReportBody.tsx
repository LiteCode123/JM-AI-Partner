import { ArrowUpRight, CalendarDays, Sparkles } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { SectionLabel } from "@/src/components/Primitives";
import { formatNumericDate, formatShortDate, parseDateKey, weekdayName } from "@/src/lib/date";
import { formatScore, gradeFor, GRADE_ORDER, GRADES } from "@/src/lib/grades";
import type { ReviewReport } from "@/src/types";

export function MonthlyReportBody({ report, onOpenCard }: {
  report: ReviewReport;
  onOpenCard: (date: string) => void;
}) {
  const recorded = report.sources.filter((source) => source.score !== null);
  const coverage = Math.round(report.recordedCount / report.dayCount * 100);
  const excellent = report.gradeCounts.excellent;
  const firstPageRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const page = firstPageRef.current;
    const reportRoot = page?.closest(".monthly-report");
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
  }, [report.rangeStart]);

  return (
    <div className="mt-6 space-y-6">
      <div ref={firstPageRef} data-report-first-page className="flex flex-col justify-between gap-6 pb-4">
      <section className="relative isolate overflow-hidden rounded-[22px] border border-line bg-mint/65">
        <span aria-hidden="true" className="pointer-events-none absolute -top-7 right-3 select-none font-serif text-[180px] leading-none text-sage/[0.08] sm:-top-9 sm:right-5 sm:text-[220px]">
          {Number(report.rangeStart.slice(5, 7))}
        </span>
        <div className="relative grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="p-5 sm:p-6">
            <SectionLabel>月度平均评分</SectionLabel>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="serif-number text-5xl text-ink">{report.average === null ? "—" : formatScore(report.average)}</span>
              <span className="text-sm text-olive">分</span>
            </div>
            <p className="mt-2 text-sm leading-6 text-olive">从每一次复盘，看见这个月的状态。</p>
          </div>
          <div className="p-5 sm:p-6">
            <SectionLabel>留下记录的日子</SectionLabel>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="serif-number text-5xl text-ink">{report.recordedCount}</span>
              <span className="text-sm text-olive">天，共 {report.dayCount} 天</span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-sage transition-all" style={{ width: `${coverage}%` }} />
            </div>
            <p className="mt-2 text-sm text-olive">记录覆盖 {coverage}%</p>
          </div>
          <div className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <SectionLabel>闪光的日子</SectionLabel>
              <Sparkles size={18} className="text-apricot" aria-hidden="true" />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="serif-number text-5xl text-ink">{excellent}</span>
              <span className="text-sm text-olive">天达到优秀</span>
            </div>
            <p className="mt-2 text-sm leading-6 text-olive">把值得肯定的推进，认真收好。</p>
          </div>
        </div>
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <SectionLabel>THE MONTH IN MOTION</SectionLabel>
            <h4 className="mt-2 font-serif text-[clamp(1.4rem,2.5vw,1.85rem)] font-semibold tracking-[-0.035em] text-ink">一个月的节奏</h4>
          </div>
          <p className="max-w-md text-sm leading-6 text-olive">有起伏，也有积累。每一根柱子，都是一天的记录。</p>
        </div>
        <div className="mt-3 rounded-[20px] border border-line bg-paper p-4 sm:p-5">
          <div className="overflow-x-auto pb-2">
            <div className="flex h-[clamp(180px,26dvh,240px)] min-w-[800px] items-end gap-2" aria-label="本月每日评分">
              {report.sources.map((source) => {
                const date = parseDateKey(source.date);
                const grade = source.grade ? GRADES[source.grade] : null;
                const hasCard = source.score !== null;
                return (
                  <button
                    key={source.date}
                    type="button"
                    disabled={!hasCard}
                    onClick={() => onOpenCard(source.date)}
                    aria-label={`${source.date}，${hasCard ? `${formatScore(source.score!)} 分，点击查看卡片` : "未复盘"}`}
                    title={`${source.date} · ${hasCard ? `${source.title} · ${formatScore(source.score!)} 分` : "未复盘"}`}
                    className="group flex h-full min-w-0 flex-1 flex-col items-center gap-2 rounded-md outline-offset-4 focus-visible:outline-sage disabled:cursor-default"
                  >
                    <span className={cn("text-sm tabular-nums", grade?.ink ?? "text-olive/40")}>{source.score === null ? "—" : formatScore(source.score)}</span>
                    <span className="flex min-h-0 w-full flex-1 items-end">
                      <span className={cn("w-full rounded-t-md transition-opacity group-hover:opacity-75", hasCard ? grade?.bar : "border border-dashed border-line bg-canvas/60")} style={{ height: source.score === null ? "6px" : `${Math.max(3, source.score * 10)}%` }} />
                    </span>
                    <span className="text-sm tabular-nums text-olive">{date.getDate()}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap justify-between gap-3 border-t border-line pt-3 text-sm text-olive">
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {GRADE_ORDER.map((id) => (
                <span key={id} className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span className={cn("h-2 w-2 rounded-full", GRADES[id].dot)} />
                  {GRADES[id].label}
                  <span className="tabular-nums">{report.gradeCounts[id]}次</span>
                </span>
              ))}
            </div>
            <span>虚线代表未复盘</span>
          </div>
        </div>
      </section>
      </div>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <SectionLabel>MONTHLY MOMENTS</SectionLabel>
            <h4 className="mt-2 font-serif text-[clamp(1.4rem,2.5vw,1.85rem)] font-semibold tracking-[-0.035em] text-ink">这个月，值得记住的三天</h4>
          </div>
          <span className="text-sm text-olive">按评分挑选</span>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {report.highlights.map((card, index) => (
            <button key={card.date} type="button" onClick={() => onOpenCard(card.date)} className="group rounded-[18px] border border-line bg-paper p-5 text-left transition hover:-translate-y-0.5 hover:border-sage/30 hover:shadow-soft">
              <div className="flex items-center justify-between gap-3">
                <span className="serif-number text-xl text-warm-ink">0{index + 1}</span>
                <span className={cn("rounded-full px-3 py-1 text-sm font-semibold", GRADES[gradeFor(card.score)].chip)}>{formatScore(card.score)}</span>
              </div>
              <p className="mt-4 whitespace-pre-wrap break-words text-base font-semibold leading-7 text-ink group-hover:text-sage">{card.title}</p>
              <p className="mt-4 flex items-center gap-2 text-sm text-olive"><CalendarDays size={15} aria-hidden="true" />{formatShortDate(parseDateKey(card.date))}<ArrowUpRight size={16} className="ml-auto" aria-hidden="true" /></p>
            </button>
          ))}
          {!report.highlights.length ? <p className="col-span-full rounded-[18px] border border-dashed border-line p-8 text-center text-sm leading-7 text-olive">这个月还没有卡片。留下第一份记录后，高光会在这里出现。</p> : null}
        </div>
      </section>

      <section>
        <SectionLabel>MONTHLY ARCHIVE</SectionLabel>
        <h4 className="mt-2 font-serif text-[clamp(1.4rem,2.5vw,1.85rem)] font-semibold tracking-[-0.035em] text-ink">每一份记录，都算数</h4>
        <p className="mt-2 text-sm leading-6 text-olive">已收集 {report.recordedCount} 张日卡，点击回到那一天。</p>
        <div className="mt-5 divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-paper">
          {recorded.map((source) => {
            const date = parseDateKey(source.date);
            return (
              <button key={source.date} type="button" onClick={() => onOpenCard(source.date)} className="flex w-full items-center gap-3 px-4 py-5 text-left transition hover:bg-mint/30 sm:gap-5 sm:px-5">
                <span className="flex w-12 shrink-0 flex-col gap-1 text-sm text-olive"><span>{weekdayName(date)}</span><span className="tabular-nums">{formatNumericDate(date)}</span></span>
                <span className="min-w-0 flex-1 break-words text-sm leading-7 text-ink">{source.summary || source.title}</span>
                <span className="serif-number shrink-0 text-2xl text-sage">{formatScore(source.score!)}</span>
                <ArrowUpRight size={15} className="shrink-0 text-olive" aria-hidden="true" />
              </button>
            );
          })}
          {!recorded.length ? <p className="px-5 py-8 text-center text-sm text-olive">暂时没有记录，从今天开始也可以。</p> : null}
        </div>
      </section>
    </div>
  );
}

