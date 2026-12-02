import { useEffect, useRef, useState } from "react";
import type { ECharts, EChartsCoreOption } from "echarts/core";
import { cn } from "@/lib/utils";
import { loadECharts } from "@/src/lib/learning/echarts";

interface EChartProps {
  option: EChartsCoreOption;
  className?: string;
  onClick?: (params: unknown) => void;
  onReady?: (chart: ECharts) => void;
  resetKey?: number;
}

export function EChart({ option, className, onClick, onReady, resetKey = 0 }: EChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ECharts | null>(null);
  const clickRef = useRef(onClick);
  const readyRef = useRef(onReady);
  const [readyVersion, setReadyVersion] = useState(0);

  clickRef.current = onClick;
  readyRef.current = onReady;

  useEffect(() => {
    let cancelled = false;
    let chart: ECharts | null = null;
    let observer: ResizeObserver | null = null;

    void loadECharts().then((echarts) => {
      if (cancelled || !containerRef.current) return;
      chart = echarts.init(containerRef.current, undefined, { renderer: "canvas" });
      chartRef.current = chart;
      chart.on("click", (params) => clickRef.current?.(params));
      observer = new ResizeObserver(() => chart?.resize());
      observer.observe(containerRef.current);
      readyRef.current?.(chart);
      setReadyVersion((value) => value + 1);
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
      chart?.dispose();
      chartRef.current = null;
    };
  }, [resetKey]);

  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.setOption({ animation: false, ...option });
  }, [option, readyVersion]);

  return (
    <div
      ref={containerRef}
      role="img"
      className={cn("w-full", className)}
      aria-label="学习数据图表"
    />
  );
}