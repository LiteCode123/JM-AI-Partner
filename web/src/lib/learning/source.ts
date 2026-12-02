import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEMO_FILE_NAME,
  DEMO_FILE_URL,
  MAX_API_RANGE_DAYS,
  MAX_RANGE_DAYS,
} from "@/src/lib/learning/constants";
import { parseLearningWorkbook } from "@/src/lib/learning/parse";
import { rangeDayKeys } from "@/src/lib/learning/compute";
import { api } from "@/src/lib/api";
import type {
  LearningDataset,
  LearningRangeResponse,
} from "@/src/lib/learning/types";

let demoPromise: Promise<LearningDataset> | null = null;

function loadDemoDataset(): Promise<LearningDataset> {
  if (!demoPromise) {
    demoPromise = (async () => {
      const response = await fetch(DEMO_FILE_URL, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(
          `示例数据读取失败（HTTP ${response.status}），请点击“选择 Excel”导入文件。`,
        );
      }
      return parseLearningWorkbook(
        await response.arrayBuffer(),
        `${DEMO_FILE_NAME} · 示例数据`,
        "demo",
      );
    })().catch((error) => {
      demoPromise = null;
      throw error;
    });
  }
  return demoPromise;
}

function datasetFromApi(
  payload: LearningRangeResponse,
  from: string,
  to: string,
): LearningDataset {
  const savedActivities = payload.activities.filter((activity) => activity.saved);
  const savedReviews = payload.reviews.filter((review) => review.saved);
  const dates = [...savedActivities, ...savedReviews]
    .map((record) => record.date)
    .filter(Boolean)
    .sort();

  return {
    activities: savedActivities,
    reviews: savedReviews,
    users: [payload.user.id],
    userNames: { [payload.user.id]: payload.user.name || "我" },
    minDate: dates[0] ?? from,
    maxDate: dates[dates.length - 1] ?? to,
    label: `数据库 · ${payload.user.name || "已连接"}`,
    kind: "api",
    loadedAt: new Date().toISOString(),
  };
}

export type LearningLoadStatus = "loading" | "ready" | "error";

export interface LearningDataState {
  dataset: LearningDataset | null;
  status: LearningLoadStatus;
  error: string;
  reload: () => Promise<void>;
  importFile: (file: File) => Promise<void>;
  importing: boolean;
  loadRange: (from: string, to: string) => Promise<void>;
  loadMonth: (month: string) => Promise<void>;
}

export function monthEndKey(month: string): string {
  const [year, value] = month.split("-").map(Number);
  const last = new Date(year, value, 0).getDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

function mergeLearningDatasets(
  current: LearningDataset,
  incoming: LearningDataset,
  range?: { from: string; to: string },
): LearningDataset {
  const activities = new Map(current.activities.map((activity) => [activity.id, activity]));
  for (const activity of incoming.activities) activities.set(activity.id, activity);
  const reviews = new Map(current.reviews.map((review) => [review.id, review]));
  for (const review of incoming.reviews) reviews.set(review.id, review);

  const activityList = [...activities.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  const reviewList = [...reviews.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  const dates = [...activityList, ...reviewList].map((record) => record.date);
  const lower = [current.minDate, incoming.minDate, ...dates];
  const upper = [current.maxDate, incoming.maxDate, ...dates];
  if (range) {
    lower.push(range.from);
    upper.push(range.to);
  }
  lower.sort();
  upper.sort();

  return {
    activities: activityList,
    reviews: reviewList,
    users: [...new Set([...current.users, ...incoming.users])],
    userNames: { ...current.userNames, ...incoming.userNames },
    minDate: lower[0],
    maxDate: upper[upper.length - 1],
    label: current.kind === "api" ? current.label : incoming.label,
    kind: current.kind === "api" ? "api" : incoming.kind,
    loadedAt: new Date().toISOString(),
  };
}

export interface LearningDataOptions {
  connected?: boolean;
  from?: string;
  to?: string;
}

export function useLearningData(options: LearningDataOptions = {}): LearningDataState {
  const { connected = false, from = "", to = "" } = options;
  const [dataset, setDataset] = useState<LearningDataset | null>(null);
  const [status, setStatus] = useState<LearningLoadStatus>("loading");
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(
    async (refresh = false) => {
      const id = ++requestId.current;
      setStatus("loading");
      setError("");
      try {
        let next: LearningDataset;
        if (connected) {
          if (!from || !to) throw new Error("缺少学习记录的读取区间。");
          next = datasetFromApi(await api.learningRange(from, to), from, to);
        } else {
          if (refresh) demoPromise = null;
          next = await loadDemoDataset();
        }
        if (id !== requestId.current) return;
        setDataset(next);
        setStatus("ready");
      } catch (loadError) {
        if (id !== requestId.current) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : connected
              ? "学习记录读取失败。"
              : "示例数据读取失败。",
        );
        setStatus("error");
      }
    },
    [connected, from, to],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const reload = useCallback(async () => {
    await load(true);
  }, [load]);

  const importFile = useCallback(
    async (file: File) => {
      const id = ++requestId.current;
      setImporting(true);
      setError("");
      try {
        const buffer = await file.arrayBuffer();
        const next = await parseLearningWorkbook(buffer, `${file.name} · 手动导入`, "excel");
        if (id !== requestId.current) return;
        setDataset(next);
        setStatus("ready");
      } catch (importError) {
        if (id !== requestId.current) return;
        setError(importError instanceof Error ? importError.message : "Excel 读取失败。");
        setStatus(dataset ? "ready" : "error");
      } finally {
        if (id === requestId.current) setImporting(false);
      }
    },
    [dataset],
  );

  const loadRange = useCallback(
    async (rangeFrom: string, rangeTo: string) => {
      if (!connected || !rangeFrom || !rangeTo) return;
      try {
        const next = datasetFromApi(
          await api.learningRange(rangeFrom, rangeTo),
          rangeFrom,
          rangeTo,
        );
        setDataset((current) =>
          current && current.kind === "api"
            ? mergeLearningDatasets(current, next, { from: rangeFrom, to: rangeTo })
            : next,
        );
        setError("");
      } catch (loadError) {
        setError(
          loadError instanceof Error ? loadError.message : "学习记录读取失败。",
        );
      }
    },
    [connected],
  );

  const loadMonth = useCallback(
    async (month: string) => {
      await loadRange(`${month}-01`, monthEndKey(month));
    },
    [loadRange],
  );

  return {
    dataset,
    status,
    error,
    reload,
    importFile,
    importing,
    loadRange,
    loadMonth,
  };
}

export interface LearningFilterState {
  user: string;
  from: string;
  to: string;
  error: string;
  setUser: (value: string) => void;
  setFrom: (value: string) => void;
  setTo: (value: string) => void;
}

export function useLearningFilters(dataset: LearningDataset | null): LearningFilterState {
  const [user, setUser] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    if (!dataset) return;
    setUser((current) => (dataset.users.includes(current) ? current : dataset.users[0] ?? ""));
    if (dataset.kind === "api") {
      setFrom((current) => current || dataset.minDate);
      setTo((current) => current || dataset.maxDate);
      return;
    }
    setFrom((current) =>
      current && current >= dataset.minDate && current <= dataset.maxDate
        ? current
        : dataset.minDate,
    );
    setTo((current) =>
      current && current >= dataset.minDate && current <= dataset.maxDate
        ? current
        : dataset.maxDate,
    );
  }, [dataset]);

  let error = "";
  if (!user) error = "请选择一个用户。";
  else if (!from || !to) error = "请选择完整的日期范围。";
  else if (from > to) error = "起始日期不能晚于结束日期。";
  else {
    const maxDays = dataset?.kind === "api" ? MAX_API_RANGE_DAYS : MAX_RANGE_DAYS;
    if (rangeDayKeys(from, to).length > maxDays) {
      error = `一次请查看不超过 ${maxDays} 天的范围。`;
    }
  }

  return { user, from, to, error, setUser, setFrom, setTo };
}