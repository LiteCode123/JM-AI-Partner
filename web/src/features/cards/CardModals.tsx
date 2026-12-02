import { Check, PencilLine, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useReview } from "@/src/app/ReviewProvider";
import { api } from "@/src/lib/api";
import type { DailyCard } from "@/src/types";
import type { LearningActivity } from "@/src/lib/learning/types";
import { formatLongChineseDate, parseDateKey, weekdayName } from "@/src/lib/date";
import { formatScore, gradeDefinition } from "@/src/lib/grades";
import { Button, GradeBadge, Modal, ScoreBar, ScoreRing } from "@/src/components/Primitives";

export function DayDetailModal({
  date,
  onClose,
  onEdit,
}: {
  date: string | null;
  onClose: () => void;
  onEdit: (date: string) => void;
}) {
  const { cards, mode } = useReview();
  const card = date ? cards[date] : undefined;
  const [activities, setActivities] = useState<LearningActivity[]>([]);

  useEffect(() => {
    if (!date || mode !== "connected") {
      setActivities([]);
      return;
    }
    let cancelled = false;
    void api
      .learningRange(date, date)
      .then((payload) => {
        if (!cancelled) setActivities(payload.activities.filter((activity) => activity.saved));
      })
      .catch(() => {
        if (!cancelled) setActivities([]);
      });
    return () => {
      cancelled = true;
    };
  }, [date, mode]);

  if (!date || !card) {
    return (
      <Modal open={Boolean(date)} onClose={onClose} title="每日复盘" size="md">
        <p className="text-sm text-olive">没有找到这一天的卡片。</p>
      </Modal>
    );
  }

  const dateValue = parseDateKey(date);
  const grade = gradeDefinition(card.score);
  const concepts = [...new Set(activities.flatMap((activity) => activity.concepts.map((concept) => concept.name)))];
  const types = [...new Set(activities.map((activity) => activity.studyType).filter(Boolean))];
  const tags = (concepts.length ? concepts : types).slice(0, 2);

  return (
    <Modal
      open
      onClose={onClose}
      title="每日复盘"
      description={`${formatLongChineseDate(dateValue)} · ${weekdayName(dateValue)}`}
      size="md"
    >
      <div className={cn("overflow-hidden rounded-[18px] border border-line p-4 sm:p-5", grade.cell)}>
        <div className="flex items-center gap-4">
          <div className="flex h-[84px] w-[84px] shrink-0 items-center justify-center rounded-full bg-paper/55">
            <ScoreRing score={card.score} size={78} stroke={4} showScale={false} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <GradeBadge score={card.score} />
              {card.edited ? (
                <span className="rounded-full bg-paper/55 px-2 py-1 text-[9px] text-olive">已编辑</span>
              ) : null}
            </div>
            <p className="mt-2.5 line-clamp-5 whitespace-pre-wrap text-[16px] leading-8 text-ink">
              {card.summary}
            </p>
          </div>
        </div>
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-[9px] text-olive">
            <span>今日完成度</span>
            <span>{formatScore(card.score)} / 10</span>
          </div>
          <ScoreBar score={card.score} className="bg-paper/50" />
        </div>
      </div>

      {card.aiComment ? (
        <section className="mt-4 rounded-[16px] border border-line bg-mint/30 p-4">
          <div className="flex items-center gap-2 text-sage">
            <Sparkles size={15} strokeWidth={1.75} aria-hidden="true" />
            <span className="text-[10px] font-semibold tracking-[0.08em]">今日评价</span>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-[14px] leading-7 text-ink/82">{card.aiComment}</p>
        </section>
      ) : null}

      {tags.length ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-mint px-3 py-1 text-[12px] font-medium text-sage-deep"
            >
              {tag}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-5 flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          完成
        </Button>
        <Button icon={PencilLine} onClick={() => onEdit(date)}>
          编辑这一天
        </Button>
      </div>
    </Modal>
  );
}

export function ManualEditorModal({
  date,
  onClose,
  onSaved,
}: {
  date: string | null;
  onClose: () => void;
  onSaved: (card: DailyCard) => void;
}) {
  const { cards, saveCard } = useReview();
  const existing = date ? cards[date] : undefined;
  const [summary, setSummary] = useState("");
  const [score, setScore] = useState(7);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!date) return;
    setSummary(existing?.summary ?? "");
    setScore(existing?.score ?? 7);
    setError("");
    setSaving(false);
  }, [date, existing?.score, existing?.summary]);

  if (!date) return null;
  const dateValue = parseDateKey(date);
  const grade = gradeDefinition(Number.isFinite(score) ? score : 0);

  const save = async () => {
    const value = summary.trim();
    if (!value) {
      setError("请先写下这一天的进展。");
      return;
    }
    if (!Number.isFinite(score) || score < 0 || score > 10) {
      setError("自评分需要在 0 到 10 之间。");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const card = await saveCard({ date, summary: value, score: Number(score.toFixed(1)) });
      toast.success(existing ? "卡片已更新。" : "这一天已经补上。", {
        description: `${formatLongChineseDate(dateValue)} · ${formatScore(card.score)} 分`,
      });
      onSaved(card);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "保存失败，请稍后再试。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      title={existing ? "编辑这一页" : "补上这一天"}
      description={`${formatLongChineseDate(dateValue)} · ${weekdayName(dateValue)}`}
      size="md"
    >
      <div className="space-y-5">
        <div className="flex gap-2 rounded-control border border-warm-line bg-oat/25 px-3 py-2.5 text-[10px] leading-5 text-warm-ink">
          <Sparkles size={13} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
          保存时会由渐明把这段记录整理成当天摘要，并生成当天评价；评分使用你填写的分数。
        </div>

        <label className="block">
          <span className="mb-2 flex items-center justify-between text-[11px] font-medium text-ink">
            当天进展
            <span className="text-[9px] font-normal text-olive">{summary.length} / 2000</span>
          </span>
          <textarea
            value={summary}
            onChange={(event) => {
              setSummary(event.target.value);
              setError("");
            }}
            rows={6}
            maxLength={2000}
            placeholder="今天完成了什么？有什么收获，或哪里卡住了？"
            className="w-full resize-y rounded-[14px] border border-line bg-canvas/55 px-3.5 py-3 text-[13px] leading-6 text-ink outline-none transition focus:border-sage/35 focus:bg-canvas/75"
          />
        </label>

        <div className="rounded-[16px] border border-line bg-canvas/55 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] font-medium text-ink">自评分</span>
            <div className="flex items-center gap-2">
              <GradeBadge score={Number.isFinite(score) ? score : 0} />
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.1}
                  value={Number.isFinite(score) ? score : ""}
                  onChange={(event) => {
                    setScore(Number(event.target.value));
                    setError("");
                  }}
                  aria-label="自评分"
                  className="h-10 w-[76px] rounded-control border border-line bg-paper pl-3 pr-9 text-sm font-semibold tabular-nums text-ink outline-none focus:border-sage/40"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[9px] text-olive">
                  / 10
                </span>
              </div>
            </div>
          </div>
          <input
            aria-label="拖动调整自评分"
            type="range"
            min={0}
            max={10}
            step={0.1}
            value={Number.isFinite(score) ? score : 0}
            onChange={(event) => {
              setScore(Number(event.target.value));
              setError("");
            }}
            className="mt-3 h-1.5 w-full cursor-pointer accent-[var(--site-accent)]"
          />
          <div className="mt-2 flex justify-between text-[8px] text-olive">
            <span>0 · 低效</span>
            <span>6 · 正常推进</span>
            <span>7 · 良好</span>
            <span>8–10 · 优秀</span>
          </div>
          <p className="mt-2 text-[9px] text-olive">
            当前落在「<span className={grade.ink}>{grade.label}</span>」档。评分只用于回看节奏。
          </p>
        </div>

        {error ? (
          <p role="alert" className="rounded-control border border-danger-line bg-danger-soft px-3 py-2 text-[10px] text-danger-ink">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            取消
          </Button>
          <Button icon={Check} loading={saving} onClick={() => void save()}>
            保存复盘
          </Button>
        </div>
      </div>
    </Modal>
  );
}