import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import type { EChartsCoreOption } from "echarts/core";
import { cn } from "@/lib/utils";
import { api } from "@/src/lib/api";
import { addDays, dateKey, monthKey, parseDateKey } from "@/src/lib/date";
import { formatScore } from "@/src/lib/grades";
import { useReview } from "@/src/app/ReviewProvider";
import { useTheme } from "@/src/app/ThemeProvider";
import {
  buildGraph,
  findGraphMatches,
  selectGraphNode,
  sliceDataset,
} from "@/src/lib/learning/compute";
import {
  monthEndKey,
  useLearningData,
  useLearningFilters,
} from "@/src/lib/learning/source";
import type {
  GraphModel,
  GraphNode,
  GraphSelection,
  LearningRecord,
  LearningReview,
} from "@/src/lib/learning/types";
import { FALLBACK_COLORS } from "@/src/lib/learning/constants";
import { Button, Modal } from "@/src/components/Primitives";
import { EChart } from "@/src/features/learning/EChart";
import {
  LearningHeader,
  LearningLoadError,
  LearningLoading,
  LearningPanel,
  LearningSourcePanel,
  RecordDetail,
} from "@/src/features/learning/LearningUI";

function nodeLabel(name: string): string {
  return name.length > 18 ? `${name.slice(0, 17)}…` : name;
}

function graphOption(
  model: GraphModel,
  selection: GraphSelection,
  selectedId: string,
  dark: boolean,
): EChartsCoreOption {
  const palette = dark
    ? {
        root: "#3f6b50",
        hub: "#2b3a2f",
        paperActive: "#c99a5b",
        paper: "#4a3f2f",
        conceptActive: "#5f9475",
        concept: "#33443a",
        background: "#2a322b",
        borderSelected: "#dbe5dc",
        borderLearned: "#51604f",
        borderBackground: "#4a574b",
        label: "#dfe8e0",
        labelMuted: "rgba(223,232,224,0.3)",
        labelHalo: "#121712",
        edge: "#6f8474",
        edgeStructural: "#536458",
        edgeActive: "#a6c8b0",
        tooltipBackground: "#1a211b",
        tooltipBorder: "#2e3930",
        tooltipText: "#e7ede4",
      }
    : {
        root: "#285b3f",
        hub: "#e1eadc",
        paperActive: "#dbb471",
        paper: "#f4e8d7",
        conceptActive: "#80b398",
        concept: "#e1eee5",
        background: "#ffffff",
        borderSelected: "#1b3f2b",
        borderLearned: "#bed0c0",
        borderBackground: "#aab9ab",
        label: "#344537",
        labelMuted: "rgba(52,69,55,0.32)",
        labelHalo: "#f8faf7",
        edge: "#8ea394",
        edgeStructural: "#b5c3b8",
        edgeActive: "#32684c",
        tooltipBackground: "#ffffff",
        tooltipBorder: "#e3ebe6",
        tooltipText: "#26332b",
      };

  const maxNodeX = Math.max(
    ...[...model.nodes.values()].map(
      (item) => (model.positions[item.id] ?? [0, 0])[0],
    ),
  );

  const nodes = [...model.nodes.values()].map((node) => {
    const position = model.positions[node.id] ?? [490, 320];
    const active = selection.active.has(node.id);
    const dimmed =
      selectedId !== "ROOT" && !active && node.type !== "root" && node.type !== "hub";
    const degree = node.degree ?? 0;
    const selected = node.id === selectedId;
    const color =
      node.type === "root"
        ? palette.root
        : node.type === "hub"
          ? palette.hub
          : node.type === "paper"
            ? active
              ? palette.paperActive
              : palette.paper
            : node.learned
              ? active
                ? palette.conceptActive
                : palette.concept
              : palette.background;
    const symbolSize =
      node.type === "root"
        ? 58
        : node.type === "hub"
          ? 42
          : node.type === "paper"
            ? Math.min(38, 22 + Math.sqrt(degree) * 4)
            : node.learned
              ? Math.min(34, 17 + Math.sqrt(degree) * 5)
              : 18;
    return {
      id: node.id,
      name: node.name,
      fullName: node.fullName,
      latestActivityDate: node.latestActivityDate,
      x: position[0],
      y: position[1],
      symbolSize,
      itemStyle: {
        color,
        borderColor: selected
          ? palette.borderSelected
          : node.learned
            ? palette.borderLearned
            : palette.borderBackground,
        borderWidth: selected ? 2.5 : node.learned ? 1 : 1.4,
        borderType: node.pendingPaperTitle ? ("dashed" as const) : ("solid" as const),
        opacity: dimmed ? 0.32 : 1,
        shadowBlur: selected ? 10 : 0,
        shadowColor: dark ? "rgba(147,185,159,0.3)" : "rgba(57,117,84,0.16)",
      },
      label: {
        show: true,
        position: position[0] > maxNodeX - 130 ? "left" : "right",
        distance: 7,
        fontSize: 11,
        width: 120,
        overflow: "truncate",
        color: dimmed ? palette.labelMuted : palette.label,
        fontWeight: selected ? 600 : 400,
        textBorderColor: palette.labelHalo,
        textBorderWidth: 2,
        formatter: nodeLabel(node.name),
      },
    };
  });

  const links = model.edges.map((edge) => {
    const highlighted = selection.paths.has(`${edge.source}|${edge.name}|${edge.target}`);
    const structural =
      edge.name === "分类" || edge.name === "归档" || edge.name === "记录涉及";
    const muted = selectedId !== "ROOT" && !highlighted;
    return {
      source: edge.source,
      target: edge.target,
      name: edge.name,
      sourceName: model.nodes.get(edge.source)?.name ?? edge.source,
      targetName: model.nodes.get(edge.target)?.name ?? edge.target,
      lineStyle: {
        color: highlighted
          ? palette.edgeActive
          : structural
            ? palette.edgeStructural
            : palette.edge,
        width: highlighted ? 2.4 : structural ? 1.1 : 1.45,
        opacity: highlighted ? 0.95 : muted ? 0.07 : structural ? 0.48 : 0.7,
        type: highlighted || !structural ? "solid" : "dashed",
        curveness: 0.06,
      },
    };
  });

  return {
    color: FALLBACK_COLORS,
    tooltip: {
      confine: true,
      renderMode: "richText",
      backgroundColor: palette.tooltipBackground,
      borderColor: palette.tooltipBorder,
      textStyle: { color: palette.tooltipText },
      formatter: (params: unknown) => {
        const item = params as {
          dataType?: string;
          data?: {
            name?: string;
            fullName?: string;
            sourceName?: string;
            targetName?: string;
            latestActivityDate?: string;
          };
        };
        if (!item.data) return "";
        if (item.dataType === "edge") {
          return `${item.data.sourceName ?? ""} ${item.data.name ?? ""} ${item.data.targetName ?? ""}`;
        }
        const label = item.data.fullName || item.data.name || "";
        return item.data.latestActivityDate ? `${label}\n${item.data.latestActivityDate}` : label;
      },
    },
    series: [
      {
        type: "graph",
        layout: "none",
        left: "center",
        top: "middle",
        zoom: 1,
        center: ["50%", "50%"],
        roam: true,
        draggable: true,
        symbol: "circle",
        symbolKeepAspect: true,
        scaleLimit: { min: 0.35, max: 3.5 },
        label: {
          show: true,
          position: "right",
          distance: 7,
          fontSize: 11,
          width: 120,
          overflow: "truncate",
          color: palette.label,
          textBorderColor: palette.labelHalo,
          textBorderWidth: 2,
        },
        labelLayout: { hideOverlap: true },
        edgeSymbol: ["none", "none"],
        lineStyle: { width: 1.4, opacity: 0.6, curveness: 0.06 },
        emphasis: {
          focus: "adjacency",
          itemStyle: { borderWidth: 2 },
          lineStyle: { width: 2.2, opacity: 0.95 },
          label: { fontWeight: 600 },
        },
        blur: {
          itemStyle: { opacity: 0.16 },
          label: { opacity: 0.25 },
          lineStyle: { opacity: 0.05 },
        },
        data: nodes,
        links,
      },
    ],
  };
}

function typeLabel(node: GraphNode): string {
  if (node.pendingPaperTitle) return "论文 · 待补标题";
  const type = node.type;
  if (type === "paper") return "论文";
  if (type === "concept") return "知识点";
  return "学习分区";
}

export function KnowledgeGraphView() {
  const { mode, today } = useReview();
  const { resolved } = useTheme();
  const isDark = resolved === "dark";
  const connected = mode === "connected";
  const { dataset, status, error, reload, importFile, importing, loadRange, loadMonth } =
    useLearningData({
      connected,
      from: dateKey(addDays(parseDateKey(today), -365)),
      to: dateKey(addDays(parseDateKey(today), 31)),
    });
  const filters = useLearningFilters(dataset);
  const [selectedId, setSelectedId] = useState("ROOT");
  const [query, setQuery] = useState("");
  const [showResults, setShowResults] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const modelRef = useRef<GraphModel | null>(null);
  const [reviewMonth, setReviewMonth] = useState(() => monthKey(new Date()));
  const [openRecord, setOpenRecord] = useState<LearningRecord | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeQuery, setMergeQuery] = useState("");
  const [merging, setMerging] = useState(false);

  const slice = useMemo(() => {
    if (!dataset || !filters.user || filters.error) return { activities: [], reviews: [] };
    return sliceDataset(dataset, filters.user, filters.from, filters.to);
  }, [dataset, filters.error, filters.from, filters.to, filters.user]);

  const model = useMemo(() => buildGraph(slice.activities), [slice.activities]);
  const selection = useMemo(() => selectGraphNode(model, selectedId), [model, selectedId]);
  const option = useMemo(
    () => graphOption(model, selection, selectedId, isDark),
    [isDark, model, selectedId, selection],
  );

  useEffect(() => {
    if (!model.nodes.has(selectedId)) setSelectedId("ROOT");
  }, [model, selectedId]);

  useEffect(() => {
    if (modelRef.current === model) return;
    modelRef.current = model;
    setResetKey((value) => value + 1);
  }, [model]);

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
    if (!connected || !dataset || !reviewMonth) return;
    const start = `${reviewMonth}-01`;
    if (start >= dataset.minDate && monthEndKey(reviewMonth) <= dataset.maxDate) return;
    void loadMonth(reviewMonth);
  }, [connected, dataset?.maxDate, dataset?.minDate, loadMonth, reviewMonth]);

  const matches = useMemo(
    () => (showResults ? findGraphMatches(model, query) : []),
    [model, query, showResults],
  );

  const selectNode = useCallback(
    (id: string) => {
      setSelectedId(id);
      const node = model.nodes.get(id);
      setQuery(id === "ROOT" ? "" : node?.name ?? "");
      setShowResults(false);
    },
    [model],
  );

  const submitSearch = () => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) {
      setShowResults(false);
      return;
    }
    const found = findGraphMatches(model, query);
    const exact = found.filter((node) =>
      [node.id, node.name, node.fullName ?? ""].some(
        (value) => value.toLocaleLowerCase() === normalized,
      ),
    );
    if (exact.length === 1) selectNode(exact[0].id);
    else if (found.length === 1) selectNode(found[0].id);
    else setShowResults(true);
  };

  const resetGraph = () => {
    setSelectedId("ROOT");
    setQuery("");
    setShowResults(false);
    setResetKey((value) => value + 1);
  };

  const chartClick = useCallback(
    (params: unknown) => {
      const data = params as { dataType?: string; data?: { id?: string } };
      if (data.dataType === "node" && data.data?.id) selectNode(data.data.id);
    },
    [selectNode],
  );

  const nodeReviews = useMemo(() => {
    if (!dataset) return [];
    return dataset.reviews
      .filter(
        (review) =>
          review.saved &&
          review.userId === filters.user &&
          review.date.startsWith(`${reviewMonth}-`),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [dataset, filters.user, reviewMonth]);

  const sourceActivities = useMemo(() => {
    const ids = new Set(selection.node.records);
    return slice.activities.filter((activity) => ids.has(activity.id)).slice(0, 8);
  }, [selection.node.records, slice.activities]);

  const mergeCandidates = useMemo(() => {
    if (!mergeOpen) return [];
    const node = selection.node;
    if (node.pendingPaperTitle || (node.type !== "concept" && node.type !== "paper")) return [];
    const query = mergeQuery.trim().toLocaleLowerCase();
    return [...model.nodes.values()]
      .filter(
        (candidate) =>
          candidate.id !== node.id &&
          candidate.type === node.type &&
          !candidate.pendingPaperTitle &&
          (!query ||
            [candidate.name, candidate.fullName ?? ""].some((value) =>
              value.toLocaleLowerCase().includes(query),
            )),
      )
      .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  }, [mergeOpen, mergeQuery, model, selection.node]);

  const mergeNode = async (sourceId: string) => {
    setMerging(true);
    try {
      await api.mergeKnowledgeNodes(sourceId, selection.node.id);
      await reload();
      setMergeOpen(false);
      toast.success("重复节点已合并。");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "节点合并失败。");
    } finally {
      setMerging(false);
    }
  };

  const coverage = `${slice.activities.length} 条活动 · ${slice.reviews.length} 条复盘`;

  if (!dataset) {
    return (
      <div className="animate-rise">
        <LearningHeader
          eyebrow="KNOWLEDGE GRAPH"
          title="学习知识网络，和每日复盘一起回看。"
          description="以“学习”为根，连接知识、论文与实践；点击节点查看关系与来源记录。"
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
        eyebrow="KNOWLEDGE GRAPH"
        title="学习知识网络，和每日复盘一起回看。"
        description="以“学习”为根，连接知识、论文与实践；点击节点查看关系与来源记录。"
        tag="知识图谱"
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

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_350px]">
        <LearningPanel
          title="学习知识网络"
          note="滚轮缩放，拖动节点或画布；悬停聚焦相邻关系，点击节点查看详情。"
          className="min-w-0"
        >
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <form
              className="flex min-w-0 flex-1 gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                submitSearch();
              }}
              role="search"
            >
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setShowResults(true);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setShowResults(false);
                }}
                placeholder="搜索知识点、论文名称或 ID"
                aria-label="查询知识点或论文"
                autoComplete="off"
                className="h-9 min-w-0 flex-1 rounded-control border border-line bg-paper px-3 text-[11px] text-ink outline-none placeholder:text-olive/70 focus-visible:border-sage"
              />
              <Button type="submit" icon={Search} className="min-h-9 shrink-0 px-3 text-[11px]">
                查询
              </Button>
            </form>
            <Button
              variant="secondary"
              icon={RotateCcw}
              className="min-h-9 shrink-0 px-3 text-[11px]"
              onClick={resetGraph}
            >
              查看全图
            </Button>
          </div>

          {showResults && query.trim() ? (
            <div className="mb-3 max-h-52 space-y-1.5 overflow-auto rounded-control border border-line bg-paper p-2">
              {matches.length ? (
                matches.map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => selectNode(node.id)}
                    className="w-full rounded-control px-2 py-1.5 text-left transition hover:bg-mint/50"
                  >
                    <span className="block text-[12px] font-semibold text-ink">{node.name}</span>
                    <span className="mt-0.5 block text-[10px] text-olive">
                      {typeLabel(node)}
                      {node.fullName && node.fullName !== node.name ? ` · ${node.fullName}` : ""}
                    </span>
                  </button>
                ))
              ) : (
                <p className="px-2 py-2 text-[11px] text-olive">
                  没有匹配的知识点或论文，请尝试其他名称。
                </p>
              )}
            </div>
          ) : null}

          <div className="mb-2 flex flex-wrap items-center gap-4 text-[10px] text-olive">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: isDark ? "#5f9475" : "#80b398" }}
              />
              已涉及知识
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: isDark ? "#c99a5b" : "#dbb471" }}
              />
              论文
            </span>
            <span>空心：仅作为背景关联</span>
          </div>

          <EChart
            option={option}
            onClick={chartClick}
            resetKey={resetKey}
            className="h-[560px] rounded-[18px] border border-line/70 bg-canvas/40 xl:h-[650px]"
          />
        </LearningPanel>

        <aside className="min-w-0 space-y-4">
          <LearningPanel title="节点详情">
            <div className="text-[11px] text-olive">
              <span className="inline-flex rounded-full bg-mint px-2 py-0.5 text-[10px] font-semibold text-sage">
                {typeLabel(selection.node)}
              </span>
              <h3 className="mt-2 break-words text-[15px] font-semibold text-ink">
                {selection.node.fullName || selection.node.name}
              </h3>
              {connected &&
              !selection.node.pendingPaperTitle &&
              (selection.node.type === "concept" || selection.node.type === "paper") ? (
                <button
                  type="button"
                  onClick={() => {
                    setMergeQuery("");
                    setMergeOpen(true);
                  }}
                  className="mt-1.5 rounded-full border border-line bg-paper px-2 py-0.5 text-[9px] text-olive transition hover:bg-mint hover:text-sage-deep"
                >
                  合并重复节点
                </button>
              ) : null}

              {selection.node.type === "paper" ? (
                <>
                  {selection.node.pendingPaperTitle ? (
                    <p className="mt-2 text-[11px] leading-5">
                      可在当天复盘卡片的活动编辑中补上论文名称。
                    </p>
                  ) : null}
                  <p className="mt-2 text-[10px] text-olive">本次记录所涉及的知识标签</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[...(model.papers.get(selection.node.id) ?? [])].map((id) => (
                      <span key={id} className="rounded-full bg-mint px-2 py-0.5 text-[10px] text-sage-deep">
                        {model.nodes.get(id)?.name ?? id}
                      </span>
                    ))}
                  </div>
                  {selection.node.pendingPaperTitle ? null : (
                    <p className="mt-3 text-[11px] font-semibold text-ink">共享知识的论文</p>
                  )}
                  {selection.node.pendingPaperTitle ? null : selection.matches.length ? (
                    <ul className="mt-1.5 space-y-2">
                      {selection.matches.map((match) => (
                        <li key={match.id}>
                          <button
                            type="button"
                            onClick={() => selectNode(match.id)}
                            className="text-left text-[11px] font-medium text-sage underline decoration-line underline-offset-2 hover:text-sage-deep"
                          >
                            {model.nodes.get(match.id)?.name ?? match.id}
                          </button>
                          <p className="mt-0.5 text-[10px] leading-5 text-olive">
                            共享{" "}
                            {match.shared
                              .map((id) => model.nodes.get(id)?.name ?? id)
                              .join("、")}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-olive">本范围没有其他共享标签的论文。</p>
                  )}
                  {selection.node.url && /^https?:\/\//.test(selection.node.url) ? (
                    <a
                      href={selection.node.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-block text-[11px] text-sage underline decoration-line underline-offset-2"
                    >
                      论文原文
                    </a>
                  ) : null}
                </>
              ) : selection.node.type === "concept" ? (
                <>
                  <p className="mt-2 text-[11px] leading-5">
                    {selection.node.learned
                      ? "该知识点出现在当前筛选的学习记录中。"
                      : "该节点仅作为背景关联展开，不能据此判断用户已学习。"}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[...selection.active]
                      .filter((id) => id !== selection.node.id)
                      .map((id) => (
                        <span key={id} className="rounded-full bg-mint px-2 py-0.5 text-[10px] text-sage-deep">
                          {model.nodes.get(id)?.name ?? id}
                        </span>
                      ))}
                  </div>
                  <p className="mt-2 text-[10px] leading-5 text-olive">
                    关联集合包括组成与基础知识；关系方向为待理解的概念指向它的组成或基础。
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-2 text-[11px] leading-5">
                    点击知识点，高亮其相关组成与基础；点击论文，高亮共享知识点的其他论文。
                  </p>
                  <p className="mt-1.5 text-[10px] leading-5 text-olive">
                    共享标签表示有交集，不表示论文整体相似。
                  </p>
                </>
              )}

              {selection.node.type === "concept" || selection.node.type === "paper" ? (
                <>
                  <p className="mt-4 text-[11px] font-semibold text-ink">来源活动</p>
                  <div className="mt-1.5 space-y-1.5">
                    {sourceActivities.length ? (
                      sourceActivities.map((activity) => (
                        <button
                          key={activity.id}
                          type="button"
                          onClick={() => setOpenRecord({ kind: "activity", activity })}
                          className="w-full rounded-control border border-line bg-paper/60 px-2.5 py-2 text-left text-[10px] text-ink transition hover:border-sage/30 hover:bg-mint/35"
                        >
                          {activity.date} · {activity.title}
                        </button>
                      ))
                    ) : (
                      <p className="text-[10px] text-olive">暂无直接来源记录。</p>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </LearningPanel>

          <LearningPanel
            title="每日复盘明细"
            note="按月查看，最新在前；不受上方图谱日期范围限制。"
          >
            <label className="flex items-center gap-2 text-[10px] text-olive">
              复盘月份
              <input
                type="month"
                value={reviewMonth}
                onChange={(event) => {
                  if (/^\d{4}-\d{2}$/.test(event.target.value)) setReviewMonth(event.target.value);
                }}
                className="h-8 rounded-control border border-line bg-paper px-2 text-[11px] text-ink outline-none focus-visible:border-sage"
                aria-label="选择复盘月份"
              />
            </label>
            <p className="mt-2 text-[10px] text-olive">
              {reviewMonth} · {nodeReviews.length} 条复盘 · 点击一行查看详情
            </p>
            <div className="mt-2 max-h-[420px] space-y-1.5 overflow-auto pr-1">
              {nodeReviews.length ? (
                nodeReviews.map((review) => (
                  <ReviewRow
                    key={review.id}
                    review={review}
                    onOpen={() => setOpenRecord({ kind: "review", review })}
                  />
                ))
              ) : (
                <p className="py-6 text-center text-[11px] text-olive">当前月份暂无已保存复盘</p>
              )}
            </div>
          </LearningPanel>
        </aside>
      </div>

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

      <Modal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title="合并重复节点"
        description={`把其他节点合并到「${selection.node.name}」；活动引用和关系会迁移，源节点会被删除。`}
        size="md"
      >
        <label className="flex flex-col gap-1 text-[9px] text-olive">
          搜索同类型节点
          <input
            value={mergeQuery}
            onChange={(event) => setMergeQuery(event.target.value)}
            placeholder={selection.node.type === "paper" ? "论文名称" : "知识点名称"}
            className="h-8 rounded-control border border-line bg-paper px-2.5 text-[11px] text-ink outline-none focus-visible:border-sage"
          />
        </label>
        <div className="mt-2 max-h-[320px] space-y-1.5 overflow-auto">
          {mergeCandidates.length ? (
            mergeCandidates.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                disabled={merging}
                onClick={() => void mergeNode(candidate.id)}
                className="flex w-full items-center gap-3 rounded-control border border-line bg-paper/70 px-3 py-2 text-left transition hover:border-sage/30 hover:bg-mint/35 disabled:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold text-ink">
                    {candidate.fullName || candidate.name}
                  </span>
                  <span className="mt-0.5 block text-[9px] text-olive">
                    {candidate.type === "paper" ? "论文" : "知识点"} · {candidate.degree ?? 0} 条连接
                    {candidate.fullName && candidate.fullName !== candidate.name
                      ? ` · ${candidate.name}`
                      : ""}
                  </span>
                </span>
                <span className="shrink-0 text-[9px] font-semibold text-sage">
                  {merging ? "合并中…" : "合并到当前"}
                </span>
              </button>
            ))
          ) : (
            <p className="py-6 text-center text-[11px] text-olive">
              没有可合并的同类型节点。
            </p>
          )}
        </div>
        <p className="mt-3 text-[9px] leading-4 text-olive/80">
          合并不可撤销，建议先确认两个节点的名称确实指向同一概念。
        </p>
      </Modal>
    </div>
  );
}

function ReviewRow({ review, onOpen }: { review: LearningReview; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-control border border-line bg-paper/60 px-2.5 py-2 text-left transition hover:border-sage/30 hover:bg-mint/35"
    >
      <span className="flex items-center justify-between gap-2 text-[10px] text-olive">
        <span className="tabular-nums">{review.date}</span>
        <span className={cn("font-semibold", review.score !== null && "text-sage-deep")}>
          {review.score === null ? "未评分" : `${formatScore(review.score)} 分`}
        </span>
      </span>
      <span className="mt-1 block line-clamp-2 text-[11px] leading-5 text-ink">
        {review.summary || review.title}
      </span>
    </button>
  );
}