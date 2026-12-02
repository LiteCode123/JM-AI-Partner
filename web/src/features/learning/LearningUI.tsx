import { useRef, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  FileSpreadsheet,
  LoaderCircle,
  RotateCw,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatScore } from "@/src/lib/grades";
import { formatLongChineseDate, parseDateKey } from "@/src/lib/date";
import { api } from "@/src/lib/api";
import { parseLearningWorkbook } from "@/src/lib/learning/parse";
import type {
  LearningActivity,
  LearningDataset,
  LearningRecord,
  LearningReview,
} from "@/src/lib/learning/types";
import type { LearningLoadStatus } from "@/src/lib/learning/source";
import {
  Button,
  Card,
  GradeBadge,
  Modal,
  SectionLabel,
} from "@/src/components/Primitives";

export function LearningHeader({
  eyebrow,
  title,
  description,
  tag,
}: {
  eyebrow: string;
  title: string;
  description: string;
  tag?: string;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <SectionLabel>{eyebrow}</SectionLabel>
        <h1 className="mt-2 font-serif text-[clamp(1.8rem,3.2vw,2.5rem)] font-semibold tracking-[-0.055em] text-ink">
          {title}
        </h1>
        <p className="mt-2 text-[11px] leading-5 text-olive">{description}</p>
      </div>
      {tag ? (
        <span className="shrink-0 rounded-full border border-line bg-paper px-3 py-1.5 text-[10px] font-semibold tracking-[0.04em] text-olive">
          {tag}
        </span>
      ) : null}
    </div>
  );
}

export function LearningSourcePanel({
  dataset,
  status,
  error,
  user,
  from,
  to,
  coverage,
  onUser,
  onFrom,
  onTo,
  onReload,
  onImport,
  importing,
}: {
  dataset: LearningDataset | null;
  status: LearningLoadStatus;
  error: string;
  user: string;
  from: string;
  to: string;
  coverage: string;
  onUser: (value: string) => void;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
  onReload: () => void;
  onImport: (file: File) => void;
  importing: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const loading = status === "loading";
  const dbMode = dataset?.kind === "api";
  const [preview, setPreview] = useState<LearningDataset | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [dbImporting, setDbImporting] = useState(false);
  const [importError, setImportError] = useState("");

  const prepareDatabaseImport = async (file: File) => {
    setImportError("");
    setDbImporting(true);
    try {
      const parsed = await parseLearningWorkbook(
        await file.arrayBuffer(),
        `${file.name} · 待导入`,
        "excel",
      );
      setPreview(parsed);
      setOverwrite(false);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Excel 解析失败。");
    } finally {
      setDbImporting(false);
    }
  };

  const commitDatabaseImport = async () => {
    if (!preview) return;
    setDbImporting(true);
    setImportError("");
    try {
      const result = await api.importLearning({
        reviews: preview.reviews.filter((review) => review.saved),
        activities: preview.activities.filter((activity) => activity.saved),
        overwrite,
      });
      setPreview(null);
      onReload();
      toast.success(
        `导入完成：${result.importedReviews} 条复盘、${result.importedActivities} 条活动。`,
      );
      if (result.skippedReviews || result.skippedActivities) {
        toast(
          `已跳过 ${result.skippedReviews} 条复盘、${result.skippedActivities} 条活动（记录已存在）。`,
        );
      }
      if (result.warnings.length) {
        toast("导入提示", {
          description: result.warnings.join(" "),
          duration: 9000,
        });
      }
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "导入失败。");
    } finally {
      setDbImporting(false);
    }
  };

  const previewReviews = preview?.reviews.filter((review) => review.saved) ?? [];
  const previewActivities = preview?.activities.filter((activity) => activity.saved) ?? [];
  const previewScoreless = previewReviews.filter((review) => review.score === null).length;

  return (
    <>
      <Card className="border-line/80 bg-paper/85 p-4 sm:p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-ink">
            {loading ? (
              <LoaderCircle size={14} className="animate-spin text-sage" aria-hidden="true" />
            ) : (
              <FileSpreadsheet size={14} className="text-sage" aria-hidden="true" />
            )}
            {loading ? "正在读取学习记录…" : dataset?.label ?? "等待读取学习记录"}
            {dataset ? (
              <span className="rounded-full bg-mint px-2 py-0.5 text-[9px] font-semibold text-sage">
                {dataset.kind === "api" ? "数据库" : dataset.kind === "demo" ? "示例数据" : "Excel 导入"}
              </span>
            ) : null}
          </p>
          <p className="mt-1 text-[10px] leading-5 text-olive">
            {dataset
              ? `${dataset.activities.length} 条原始活动 · ${dataset.reviews.length} 条复盘 · 仅统计“已保存”记录`
              : "示例数据与手动导入都使用同一份 21 列工作表。"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            icon={RotateCw}
            className="min-h-9 px-3 text-[11px]"
            onClick={onReload}
            loading={loading}
          >
            重新读取
          </Button>
          <Button
            variant="secondary"
            icon={Upload}
            className="min-h-9 px-3 text-[11px]"
            loading={dbMode ? dbImporting : importing}
            onClick={() => inputRef.current?.click()}
          >
            {dbMode ? "导入 Excel" : "选择 Excel"}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                if (dbMode) void prepareDatabaseImport(file);
                else onImport(file);
              }
              event.target.value = "";
            }}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line pt-4">
        <label className="flex items-center gap-2 text-[10px] text-olive">
          用户
          <select
            value={user}
            onChange={(event) => onUser(event.target.value)}
            className="h-8 rounded-control border border-line bg-paper px-2 text-[11px] text-ink outline-none focus-visible:border-sage"
            aria-label="选择用户"
          >
            {(dataset?.users ?? []).map((id) => (
              <option key={id} value={id}>
                {dataset?.userNames?.[id] ?? id}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[10px] text-olive">
          起始日期
          <input
            type="date"
            value={from}
            min={dataset?.kind === "api" ? undefined : dataset?.minDate}
            max={dataset?.kind === "api" ? undefined : dataset?.maxDate}
            onChange={(event) => onFrom(event.target.value)}
            className="h-8 rounded-control border border-line bg-paper px-2 text-[11px] text-ink outline-none focus-visible:border-sage"
          />
        </label>
        <label className="flex items-center gap-2 text-[10px] text-olive">
          结束日期
          <input
            type="date"
            value={to}
            min={dataset?.kind === "api" ? undefined : dataset?.minDate}
            max={dataset?.kind === "api" ? undefined : dataset?.maxDate}
            onChange={(event) => onTo(event.target.value)}
            className="h-8 rounded-control border border-line bg-paper px-2 text-[11px] text-ink outline-none focus-visible:border-sage"
          />
        </label>
        <span className="text-[10px] text-olive">{coverage}</span>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-3 rounded-control border border-danger-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger-ink"
        >
          {error}
        </div>
      ) : null}
      {importError && !preview ? (
        <div
          role="alert"
          className="mt-3 rounded-control border border-danger-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger-ink"
        >
          {importError}
        </div>
      ) : null}
      </Card>

      <Modal
        open={Boolean(preview)}
        onClose={() => {
          if (!dbImporting) setPreview(null);
        }}
        title="导入 Excel 到数据库"
        description="文件中的记录会统一归入当前登录账户；导入前可以确认数量与覆盖方式。"
        size="md"
      >
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-control border border-line bg-canvas/45 p-3">
            <p className="text-[9px] text-olive">每日复盘</p>
            <p className="mt-1 text-lg font-semibold text-ink">{previewReviews.length}</p>
          </div>
          <div className="rounded-control border border-line bg-canvas/45 p-3">
            <p className="text-[9px] text-olive">学习活动</p>
            <p className="mt-1 text-lg font-semibold text-ink">{previewActivities.length}</p>
          </div>
        </div>
        <p className="mt-2 text-[10px] leading-5 text-olive">
          覆盖日期：{preview ? `${preview.minDate} 至 ${preview.maxDate}` : "—"}
          {preview?.users.length ? ` · 文件用户 ${preview.users.join("、")} 将映射到当前账户` : ""}
        </p>

        <label className="mt-4 flex items-start gap-2 rounded-control border border-line bg-paper/60 p-3 text-[11px] leading-5 text-olive">
          <input
            type="checkbox"
            checked={overwrite}
            onChange={(event) => setOverwrite(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--site-accent)]"
          />
          <span>
            覆盖已存在的同日期复盘和同记录 ID 活动
            <span className="mt-1 block text-[9px] text-olive/80">
              不勾选时默认跳过已存在的数据；勾选会用文件内容替换对应记录。
            </span>
          </span>
        </label>

        {previewScoreless ? (
          <p className="mt-3 rounded-control border border-warm-line bg-oat/20 px-3 py-2 text-[10px] leading-5 text-warm-ink">
            有 {previewScoreless} 条复盘没有评分，导入时会按 0 分保存，可在月历中手动调整。
          </p>
        ) : null}

        {importError ? (
          <p
            role="alert"
            className="mt-3 rounded-control border border-danger-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger-ink"
          >
            {importError}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => setPreview(null)}
            disabled={dbImporting}
          >
            取消
          </Button>
          <Button loading={dbImporting} onClick={() => void commitDatabaseImport()}>
            开始导入
          </Button>
        </div>
      </Modal>
    </>
  );
}

export function LearningLoading({ message }: { message: string }) {
  return (
    <Card className="flex min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-olive">
      <LoaderCircle size={22} className="animate-spin text-sage" aria-hidden="true" />
      <p className="text-xs">{message}</p>
    </Card>
  );
}

export function LearningLoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <Card className="flex min-h-[200px] flex-col items-center justify-center gap-3 border-danger-line bg-danger-soft p-6 text-center">
      <p className="text-xs font-semibold text-danger-ink">学习记录暂时无法读取</p>
      <p className="max-w-[460px] text-[11px] leading-5 text-danger-ink/85">{message}</p>
      <Button variant="secondary" className="min-h-9 px-3 text-[11px]" onClick={onRetry}>
        重试
      </Button>
    </Card>
  );
}

export function LearningPanel({
  title,
  note,
  children,
  className,
}: {
  title: string;
  note?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("min-w-0 p-4 sm:p-5", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
          {note ? <p className="mt-1 text-[10px] leading-5 text-olive">{note}</p> : null}
        </div>
      </div>
      {children}
    </Card>
  );
}

export function RecordDetail({
  record,
  onBack,
}: {
  record: LearningRecord;
  onBack?: () => void;
}) {
  const back = onBack ? (
    <button
      type="button"
      onClick={onBack}
      className="mb-4 inline-flex items-center gap-1.5 rounded-control border border-line bg-paper px-2.5 py-1.5 text-[11px] text-olive transition hover:border-sage/30 hover:text-ink"
    >
      <ChevronLeft size={13} strokeWidth={1.75} aria-hidden="true" />
      返回活动列表
    </button>
  ) : null;

  if (record.kind === "activity" && record.activity) {
    const activity = record.activity;
    return (
      <div>
        {back}
        <p className="text-[10px] text-olive">
          {formatLongChineseDate(parseDateKey(activity.date))} · {activity.studyType || "未分类"} ·{" "}
          {activity.id}
        </p>
        <h3 className="mt-2 text-lg font-semibold tracking-[-0.02em] text-ink">
          {activity.title || "未命名活动"}
        </h3>
        {activity.mainTopic ? (
          <p className="mt-1 text-[11px] text-olive">主主题 · {activity.mainTopic}</p>
        ) : null}

        <DetailSection label="内容摘要" value={activity.summary} />
        <DetailSection label="收获或成果" value={activity.outcome} />
        <DetailSection label="困难或疑问" value={activity.difficulty} />
        <DetailSection label="下一步计划" value={activity.nextStep} />

        <div className="mt-4 rounded-control border border-line bg-paper/60 p-3">
          <p className="text-[10px] font-semibold text-olive">涉及知识</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {activity.concepts.length ? (
              activity.concepts.map((concept) => (
                <span key={concept.id} className="rounded-full bg-mint px-2 py-0.5 text-[10px] text-sage-deep">
                  {concept.name}
                </span>
              ))
            ) : (
              <span className="text-[11px] text-olive">未记录</span>
            )}
          </div>
        </div>

        {activity.papers.length ? (
          <div className="mt-3 rounded-control border border-line bg-paper/60 p-3">
            <p className="text-[10px] font-semibold text-olive">关联论文</p>
            <ul className="mt-2 space-y-1.5">
              {activity.papers.map((paper) => (
                <li key={paper.id} className="text-[11px] text-ink">
                  {paper.url && /^https?:\/\//.test(paper.url) ? (
                    <a
                      href={paper.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline decoration-line underline-offset-2 hover:text-sage"
                    >
                      {paper.name}
                    </a>
                  ) : (
                    paper.name
                  )}
                  {paper.short ? <span className="ml-1.5 text-[10px] text-olive">{paper.short}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {activity.relations.length ? (
          <div className="mt-3 rounded-control border border-line bg-paper/60 p-3">
            <p className="text-[10px] font-semibold text-olive">知识关系</p>
            <ul className="mt-2 space-y-1 text-[11px] text-ink">
              {activity.relations.map((relation, index) => (
                <li key={`${relation.source}-${relation.target}-${relation.type}-${index}`}>
                  {relation.sourceName} <span className="text-sage">{relation.type}</span>{" "}
                  {relation.targetName}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {activity.projects.length ? (
          <p className="mt-3 text-[10px] text-olive">
            关联项目 · {activity.projects.map((project) => project.name).join("、")}
          </p>
        ) : null}

        <DetailSection label="原始输入" value={activity.sourceText} muted />
      </div>
    );
  }

  const review = record.review as LearningReview;
  return (
    <div>
      {back}
      <div className="flex flex-wrap items-center gap-2 text-[10px] text-olive">
        <span>{formatLongChineseDate(parseDateKey(review.date))}</span>
        <span>·</span>
        <span>{review.id}</span>
        {review.score === null ? (
          <span className="rounded-full bg-mint px-2 py-0.5 text-sage">未评分</span>
        ) : (
          <GradeBadge score={review.score} />
        )}
      </div>
      <h3 className="mt-2 text-lg font-semibold tracking-[-0.02em] text-ink">{review.title}</h3>
      <DetailSection label="内容摘要" value={review.summary} />
      <DetailSection label="评分依据" value={review.scoreReason} />
      {review.score !== null ? (
        <p className="mt-3 text-[11px] text-olive">当日评分 · {formatScore(review.score)} / 10</p>
      ) : null}
      <DetailSection label="原始输入" value={review.sourceText} muted />
    </div>
  );
}

function DetailSection({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="mt-4 rounded-control border border-line bg-paper/60 p-3">
      <p className="text-[10px] font-semibold text-olive">{label}</p>
      <p
        className={cn(
          "mt-1.5 whitespace-pre-wrap text-[12px] leading-6",
          muted ? "text-olive" : "text-ink",
        )}
      >
        {value || "未记录"}
      </p>
    </div>
  );
}

export function ActivityTable({
  activities,
  onOpen,
}: {
  activities: LearningActivity[];
  onOpen: (activity: LearningActivity) => void;
}) {
  if (!activities.length) {
    return <p className="py-8 text-center text-[11px] text-olive">当天暂无学习活动</p>;
  }
  return (
    <div className="max-h-[470px] overflow-auto rounded-control border border-line">
      <table className="w-full border-collapse text-left text-[11px]">
        <thead className="sticky top-0 bg-mint/40 text-[10px] text-olive">
          <tr>
            <th className="whitespace-nowrap px-3 py-2.5 font-medium">日期</th>
            <th className="whitespace-nowrap px-3 py-2.5 font-medium">学习类型</th>
            <th className="whitespace-nowrap px-3 py-2.5 font-medium">主题</th>
            <th className="px-3 py-2.5 font-medium">标题</th>
            <th className="px-3 py-2.5 font-medium">收获或成果</th>
          </tr>
        </thead>
        <tbody>
          {activities.map((activity) => (
            <tr
              key={activity.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(activity)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onOpen(activity);
                }
              }}
              className="cursor-pointer border-t border-line align-top transition hover:bg-mint/35 focus-visible:bg-mint/35 focus-visible:outline-none"
            >
              <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-olive">{activity.date}</td>
              <td className="whitespace-nowrap px-3 py-2.5 text-ink">{activity.studyType || "未分类"}</td>
              <td className="whitespace-nowrap px-3 py-2.5 text-olive">{activity.mainTopic || "—"}</td>
              <td className="min-w-[180px] px-3 py-2.5 text-ink">{activity.title}</td>
              <td className="min-w-[200px] px-3 py-2.5 text-olive">
                {activity.outcome || activity.summary || "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TypeRecordsModal({
  type,
  activities,
  day,
  month,
  percentage,
  onMonthChange,
  onClose,
}: {
  type: string;
  activities: LearningActivity[];
  day?: string;
  month?: string;
  percentage?: string;
  onMonthChange?: (month: string) => void;
  onClose: () => void;
}) {
  const [activeMonth, setActiveMonth] = useState(month ?? "");
  const [selected, setSelected] = useState<LearningActivity | null>(null);

  const rows = activities
    .filter((activity) => activity.studyType === type)
    .filter((activity) =>
      day ? activity.date === day : activity.date.startsWith(`${activeMonth}-`),
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Modal
      open
      onClose={onClose}
      title={selected ? selected.title : `${type} · 活动详情`}
      description={
        selected
          ? undefined
          : `${day ?? activeMonth} · ${rows.length} 条活动${percentage ? ` · 当日占比 ${percentage}` : ""}`
      }
      size="lg"
    >
      {selected ? (
        <RecordDetail record={{ kind: "activity", activity: selected }} onBack={() => setSelected(null)} />
      ) : (
        <>
          {!day ? (
            <label className="mb-4 flex items-center gap-2 text-[10px] text-olive">
              活动月份
              <input
                type="month"
                value={activeMonth}
                onChange={(event) => {
                  if (/^\d{4}-\d{2}$/.test(event.target.value)) {
                    setActiveMonth(event.target.value);
                    onMonthChange?.(event.target.value);
                  }
                }}
                className="h-8 rounded-control border border-line bg-paper px-2 text-[11px] text-ink outline-none focus-visible:border-sage"
              />
            </label>
          ) : null}
          <div className="space-y-2">
            {rows.length ? (
              rows.map((activity) => (
                <button
                  key={activity.id}
                  type="button"
                  onClick={() => setSelected(activity)}
                  className="w-full rounded-control border border-line bg-paper/70 p-3 text-left transition hover:border-sage/30 hover:bg-mint/30"
                >
                  <span className="text-[10px] text-olive">
                    {activity.date}
                    {activity.mainTopic ? ` · ${activity.mainTopic}` : ""}
                  </span>
                  <span className="mt-1 block text-[13px] font-semibold text-ink">
                    {activity.title || "查看记录"}
                  </span>
                  <span className="mt-1 block text-[11px] leading-5 text-olive">
                    {activity.summary || activity.outcome || "未记录摘要"}
                  </span>
                </button>
              ))
            ) : (
              <p className="py-8 text-center text-[11px] text-olive">
                {day ? "所选日期暂无该类型的活动" : "所选月份暂无该类型的活动"}
              </p>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

