import { useCallback, useEffect, useMemo, useState } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { addDays, dateKey, monthKey, parseDateKey } from "@/src/lib/date";
import { formatScore } from "@/src/lib/grades";
import { useReview } from "@/src/app/ReviewProvider";
import { useTheme } from "@/src/app/ThemeProvider";
import {
  activitiesForDate,
  averageReviewScore,
  countConcepts,
  groupActivitiesByType,
  rangeDayKeys,
  reviewForDate,
  reviewScoreForDate,
  sliceDataset,
} from "@/src/lib/learning/compute";
import {
  monthEndKey,
  useLearningData,
  useLearningFilters,
} from "@/src/lib/learning/source";
import { typeColor } from "@/src/lib/learning/constants";
import type { LearningRecord } from "@/src/lib/learning/types";
import { Card, Modal } from "@/src/components/Primitives";
import { EChart } from "@/src/features/learning/EChart";
import {
  ActivityTable,
  LearningHeader,
  LearningLoadError,
  LearningLoading,
  LearningPanel,
  LearningSourcePanel,
  RecordDetail,
  TypeRecordsModal,
} from "@/src/features/learning/LearningUI";

const DEMO_STATS_DAY = "2026-11-12";

export function LearningStatsView() {
  const { mode, today, lastGeneratedDate } = useReview();
  const { resolved } = useTheme();
  const isDark = resolved === "dark";
  const axisColor = isDark ? "#2e3930" : "#dce5dc";
  const labelColor = isDark ? "#9aa79c" : "#6b776f";
  const inkColor = isDark ? "#dfe8e0" : "#344537";
  const splitColor = isDark ? "#263028" : "#edf0eb";
  const tooltipStyle = {
    backgroundColor: isDark ? "#1a211b" : "#ffffff",
    borderColor: isDark ? "#2e3930" : "#e3ebe6",
    textStyle: { color: inkColor },
  };
  const connected = mode === "connected";
  const { dataset, status, error, reload, importFile, importing, loadRange, loadMonth } =
    useLearningData({
      connected,
      from: dateKey(addDays(parseDateKey(today), -365)),
      to: dateKey(addDays(parseDateKey(today), 31)),
    });
  const filters = useLearningFilters(dataset);
  const [selectedDay, setSelectedDay] = useState("");
  const [typeDetail, setTypeDetail] = useState<{ type: string; month: string } | null>(null);
  const [dayDetail, setDayDetail] = useState<{
    type: string;
    day: string;
    percentage: string;
  } | null>(null);
  const [openRecord, setOpenRecord] = useState<LearningRecord | null>(null);

  const slice = useMemo(() => {
    if (!dataset || !filters.user || filters.error) return { activities: [], reviews: [] };
    return sliceDataset(dataset, filters.user, filters.from, filters.to);
  }, [dataset, filters.error, filters.from, filters.to, filters.user]);

  useEffect(() => {
    if (!filters.from || !filters.to) return;
    setSelectedDay((current) => {
      if (
        lastGeneratedDate &&
        lastGeneratedDate >= filters.from &&
        lastGeneratedDate <= filters.to
      ) {
        return lastGeneratedDate;
      }
      if (current && current >= filters.from && current <= filters.to) return current;
      if (DEMO_STATS_DAY >= filters.from && DEMO_STATS_DAY <= filters.to) {
        return DEMO_STATS_DAY;
      }
      return filters.to;
    });
  }, [filters.from, filters.to, lastGeneratedDate]);

  useEffect(() => {
    if (!connected || !dataset || filters.error || !filters.from || !filters.to) return;
    if (filters.from >= dataset.minDate && filters.to <= dataset.maxDate) return;
    void loadRange(filters.from, filters.to);
  }, [
    connected,
    dataset?.maxDate,
    dataset?.minDate,
    filters.error,
    filters.from,
    filters.to,
    loadRange,
  ]);

  useEffect(() => {
    if (!connected || !dataset || !typeDetail) return;
    const start = `${typeDetail.month}-01`;
    if (start >= dataset.minDate && monthEndKey(typeDetail.month) <= dataset.maxDate) return;
    void loadMonth(typeDetail.month);
  }, [connected, dataset?.maxDate, dataset?.minDate, loadMonth, typeDetail]);

  const days = useMemo(
    () => (filters.from && filters.to ? rangeDayKeys(filters.from, filters.to) : []),
    [filters.from, filters.to],
  );
  const typeGroups = useMemo(() => groupActivitiesByType(slice.activities), [slice.activities]);
  const average = averageReviewScore(slice.reviews);
  const conceptCount = countConcepts(slice.activities);
  const dayActivities = useMemo(
    () => activitiesForDate(slice.activities, selectedDay),
    [selectedDay, slice.activities],
  );
  const dayGroups = useMemo(() => groupActivitiesByType(dayActivities), [dayActivities]);
  const scoreValues = useMemo(
    () => days.map((day) => reviewScoreForDate(slice.reviews, day)),
    [days, slice.reviews],
  );
  const currentMonth = monthKey(new Date());

  const barOption = useMemo<EChartsCoreOption>(
    () => ({
      tooltip: { trigger: "axis", confine: true, ...tooltipStyle },
      grid: { left: 8, right: 40, top: 8, bottom: 8, containLabel: true },
      xAxis: {
        type: "value",
        minInterval: 1,
        name: "条",
        nameTextStyle: { color: labelColor },
        axisLabel: { color: labelColor },
        splitLine: { lineStyle: { color: splitColor } },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: typeGroups.map(([name]) => name),
        axisTick: { show: false },
        axisLabel: { color: inkColor },
        axisLine: { lineStyle: { color: axisColor } },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 26,
          label: { show: true, position: "right", color: labelColor },
          itemStyle: { borderRadius: [0, 4, 4, 0] },
          data: typeGroups.map(([name, value]) => ({
            value,
            itemStyle: { color: typeColor(name) },
          })),
        },
      ],
    }),
    [isDark, typeGroups],
  );

  const pieOption = useMemo<EChartsCoreOption>(
    () => ({
      tooltip: {
        trigger: "item",
        confine: true,
        ...tooltipStyle,
        formatter: (params: unknown) => {
          const item = params as { name?: string; value?: number; percent?: number };
          return `${item.name ?? ""}：${item.value ?? 0} 条（${item.percent ?? 0}%）`;
        },
      },
      legend: { bottom: 0, type: "scroll", textStyle: { fontSize: 10, color: labelColor } },
      title: {
        show: dayGroups.length === 0,
        text: "当天暂无学习活动",
        left: "center",
        top: "42%",
        textStyle: { fontSize: 13, fontWeight: "normal", color: labelColor },
      },
      series: [
        {
          type: "pie",
          radius: ["38%", "64%"],
          center: ["50%", "43%"],
          stillShowZeroSum: false,
          label: { formatter: "{b}\n{d}%", color: inkColor, fontSize: 10 },
          data: dayGroups.map(([name, value]) => ({
            name,
            value,
            itemStyle: { color: typeColor(name) },
          })),
        },
      ],
    }),
    [dayGroups, isDark],
  );

  const lineOption = useMemo<EChartsCoreOption>(
    () => ({
      tooltip: {
        trigger: "axis",
        confine: true,
        ...tooltipStyle,
        formatter: (params: unknown) => {
          const list = params as Array<{ axisValue?: string; value?: number | null }>;
          const item = list?.[0];
          if (!item) return "";
          return `${item.axisValue ?? ""} · ${item.value === null || item.value === undefined ? "未复盘" : `${item.value} 分`}`;
        },
      },
      grid: { left: 8, right: 18, top: 26, bottom: 8, containLabel: true },
      xAxis: {
        type: "category",
        data: days.map((day) => day.slice(5)),
        axisLabel: { color: labelColor },
        axisLine: { lineStyle: { color: axisColor } },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: 10,
        name: "分",
        nameTextStyle: { color: labelColor },
        axisLabel: { color: labelColor },
        splitLine: { lineStyle: { color: splitColor } },
      },
      series: [
        {
          name: "每日评分",
          type: "line",
          connectNulls: false,
          symbol: "circle",
          symbolSize: 7,
          data: scoreValues,
          lineStyle: { width: 3, color: isDark ? "#93b99f" : "#397554" },
          itemStyle: { color: isDark ? "#93b99f" : "#397554" },
        },
      ],
    }),
    [days, isDark, scoreValues],
  );

  const barClick = useCallback((params: unknown) => {
    const item = params as { name?: string };
    if (!item.name) return;
    setTypeDetail({ type: item.name, month: monthKey(new Date()) });
  }, []);

  const pieClick = useCallback(
    (params: unknown) => {
      const item = params as { name?: string; percent?: number };
      if (!item.name || !selectedDay) return;
      setDayDetail({
        type: item.name,
        day: selectedDay,
        percentage: `${item.percent ?? 0}%`,
      });
    },
    [selectedDay],
  );

  const lineClick = useCallback(
    (params: unknown) => {
      const item = params as { dataIndex?: number };
      if (item.dataIndex === undefined) return;
      const day = days[item.dataIndex];
      if (!day) return;
      const review = reviewForDate(slice.reviews, day);
      if (review) setOpenRecord({ kind: "review", review });
    },
    [days, slice.reviews],
  );

  const userActivities = useMemo(
    () =>
      dataset
        ? dataset.activities.filter(
            (activity) => activity.saved && activity.userId === filters.user,
          )
        : [],
    [dataset, filters.user],
  );

  const coverage = `${slice.activities.length} 条活动 · ${slice.reviews.length} 条复盘`;

  if (!dataset) {
    return (
      <div className="animate-rise">
        <LearningHeader
          eyebrow="LEARNING ANALYTICS"
          title="学习类型、单日构成与每日评分。"
          description="同一份学习记录驱动区间指标、类型分布和评分趋势。"
        />
        <LearningSourcePanel
          dataset={dataset}
          status={status}
          error={error}
          user={filters.user}
          from={filters.from}
          to={filters.to}
          coverage={coverage}
          onUser={filters.setUser}
          onFrom={filters.setFrom}
          onTo={filters.setTo}
          onReload={() => void reload()}
          onImport={(file) => void importFile(file)}
          importing={importing}
        />
        <div className="mt-4">
          {status === "error" ? (
            <LearningLoadError message={error} onRetry={() => void reload()} />
          ) : (
            <LearningLoading message="正在读取学习记录…" />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="animate-rise">
      <LearningHeader
        eyebrow="LEARNING ANALYTICS"
        title="学习类型、单日构成与每日评分。"
        description="同一份学习记录驱动区间指标、类型分布和评分趋势；评分只来自每日复盘。"
        tag="学习统计"
      />
      <LearningSourcePanel
        dataset={dataset}
        status={status}
        error={error || filters.error}
        user={filters.user}
        from={filters.from}
        to={filters.to}
        coverage={coverage}
        onUser={filters.setUser}
        onFrom={filters.setFrom}
        onTo={filters.setTo}
        onReload={() => void reload()}
        onImport={(file) => void importFile(file)}
        importing={importing}
      />

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="学习活动" value={String(slice.activities.length)} note="已保存的活动明细" />
        <MetricCard label="每日复盘" value={String(slice.reviews.length)} note="所选日期范围内" />
        <MetricCard
          label="平均评分"
          value={average === null ? "—" : formatScore(average)}
          note={`${slice.reviews.filter((review) => review.score !== null).length} 条有效评分`}
        />
        <MetricCard label="涉及知识点" value={String(conceptCount)} note="按稳定 ID 去重" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <LearningPanel
          title="学习类型条数"
          note="统计所选日期范围；点击柱形查看当前月的同类活动。"
        >
          <EChart option={barOption} onClick={barClick} className="h-[320px]" />
        </LearningPanel>

        <LearningPanel title="当日内容比例" note="按活动条数计算；点击圆环块查看该日该类型记录。">
          <label className="mb-2 flex flex-wrap items-center gap-2 text-[10px] text-olive">
            选择日期
            <input
              type="date"
              value={selectedDay}
              min={filters.from}
              max={filters.to}
              onChange={(event) => {
                const next = event.target.value;
                if (!next || next < filters.from || next > filters.to) {
                  event.target.value = selectedDay;
                  return;
                }
                setSelectedDay(next);
              }}
              className="h-8 rounded-control border border-line bg-paper px-2 text-[11px] text-ink outline-none focus-visible:border-sage"
            />
            <span>
              {selectedDay} · {dayActivities.length} 条已保存活动
              {dayActivities.length ? " · 点击圆环块查看记录" : ""}
            </span>
          </label>
          <EChart option={pieOption} onClick={pieClick} className="h-[300px]" />
        </LearningPanel>

        <LearningPanel
          title="每日评分趋势"
          note="0–10 分；无复盘或分数为空时保留缺口，点击评分点查看当日复盘。"
          className="xl:col-span-2"
        >
          <EChart option={lineOption} onClick={lineClick} className="h-[330px]" />
        </LearningPanel>

        <LearningPanel
          title="学习活动明细"
          note={`仅显示所选当天的已保存活动：${selectedDay || "—"}`}
          className="xl:col-span-2"
        >
          <ActivityTable
            activities={dayActivities}
            onOpen={(activity) => setOpenRecord({ kind: "activity", activity })}
          />
        </LearningPanel>
      </div>

      {typeDetail ? (
        <TypeRecordsModal
          key={`${typeDetail.type}-${typeDetail.month}`}
          type={typeDetail.type}
          activities={userActivities}
          month={typeDetail.month}
          onMonthChange={(month) => {
            if (connected) void loadMonth(month);
          }}
          onClose={() => setTypeDetail(null)}
        />
      ) : null}

      {dayDetail ? (
        <TypeRecordsModal
          key={`${dayDetail.type}-${dayDetail.day}`}
          type={dayDetail.type}
          activities={userActivities}
          day={dayDetail.day}
          percentage={dayDetail.percentage}
          onClose={() => setDayDetail(null)}
        />
      ) : null}

      <Modal
        open={Boolean(openRecord)}
        onClose={() => setOpenRecord(null)}
        title={
          openRecord?.kind === "activity"
            ? openRecord.activity?.title || "学习活动"
            : openRecord?.review?.title || "每日复盘"
        }
        size="lg"
      >
        {openRecord ? <RecordDetail record={openRecord} /> : null}
      </Modal>
    </div>
  );
}

function MetricCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card className="p-4">
      <p className="text-[10px] text-olive">{label}</p>
      <p className="serif-number mt-1 text-[28px] leading-none text-ink">{value}</p>
      <p className="mt-1.5 text-[9px] text-olive">{note}</p>
    </Card>
  );
}