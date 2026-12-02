import type * as echartsCore from "echarts/core";

type Core = typeof echartsCore;

let loader: Promise<Core> | null = null;

export function loadECharts(): Promise<Core> {
  if (!loader) {
    loader = (async () => {
      const [core, charts, components, renderers] = await Promise.all([
        import("echarts/core"),
        import("echarts/charts"),
        import("echarts/components"),
        import("echarts/renderers"),
      ]);
      core.use([
        charts.GraphChart,
        charts.BarChart,
        charts.LineChart,
        charts.PieChart,
        components.TooltipComponent,
        components.LegendComponent,
        components.GridComponent,
        components.TitleComponent,
        renderers.CanvasRenderer,
      ]);
      return core;
    })();
  }
  return loader;
}