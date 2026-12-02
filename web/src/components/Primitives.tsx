import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { LoaderCircle, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GradeId } from "@/src/types";
import { GRADES, gradeDefinition, formatScore } from "@/src/lib/grades";

export function Icon({
  icon: IconComponent,
  className,
  size = 18,
  strokeWidth = 1.75,
}: {
  icon: LucideIcon;
  className?: string;
  size?: number;
  strokeWidth?: number;
}) {
  return <IconComponent aria-hidden="true" className={className} size={size} strokeWidth={strokeWidth} />;
}

export function Card({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-site border border-line bg-paper shadow-soft transition duration-300",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function InteractiveCard({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-site border border-line bg-paper shadow-soft transition duration-300",
        "hover:-translate-y-0.5 hover:border-sage/30 hover:shadow-float",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("eyebrow", className)}>{children}</p>;
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "warm";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  icon?: LucideIcon;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "border border-sage bg-sage text-on-sage shadow-[0_8px_20px_rgb(91,130,102,0.16)] hover:bg-sage-hover",
  secondary:
    "border border-line bg-paper text-ink hover:border-sage/30 hover:bg-mint/70",
  ghost: "border border-transparent bg-transparent text-olive hover:bg-mint/70 hover:text-ink",
  warm: "border border-warm-line bg-oat/65 text-warm-ink hover:bg-oat",
};

export function Button({
  variant = "primary",
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex min-h-10 items-center justify-center gap-2 rounded-control px-4 text-sm font-semibold transition",
        "disabled:cursor-not-allowed disabled:opacity-55",
        buttonVariants[variant],
        className,
      )}
      {...props}
    >
      {loading ? (
        <LoaderCircle className="animate-spin" size={17} strokeWidth={1.75} />
      ) : icon ? (
        <Icon icon={icon} size={17} />
      ) : null}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  icon,
  className,
  size = "md",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  icon: LucideIcon;
  size?: "sm" | "md";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center justify-center rounded-control border border-line bg-paper/75 text-olive transition",
        "hover:-translate-y-0.5 hover:border-sage/30 hover:bg-mint hover:text-ink",
        size === "sm" ? "h-8 w-8" : "h-10 w-10",
        className,
      )}
      {...props}
    >
      <Icon icon={icon} size={size === "sm" ? 15 : 18} />
    </button>
  );
}

export function GradeBadge({ score, className }: { score: number; className?: string }) {
  const grade = gradeDefinition(score);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold",
        grade.chip,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", grade.dot)} />
      {grade.label}
    </span>
  );
}

const gradeStroke: Record<GradeId, string> = {
  low: "#b78160",
  normal: "#b49a63",
  good: "#7e9970",
  excellent: "#547b61",
};

export function ScoreRing({
  score,
  size = 96,
  stroke = 5,
  emptyLabel = "—",
  showScale = true,
  className,
}: {
  score: number | null;
  size?: number;
  stroke?: number;
  emptyLabel?: string;
  showScale?: boolean;
  className?: string;
}) {
  const radius = (size - stroke * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = score === null ? 0 : Math.max(0, Math.min(1, score / 10));
  const color = score === null ? "var(--site-muted)" : gradeStroke[gradeDefinition(score).id];

  return (
    <div className={cn("relative inline-flex shrink-0 items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg aria-hidden="true" width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--site-border)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          aria-label={score === null ? "暂无评分" : `${formatScore(score)} 分`}
          className={cn("serif-number leading-none text-ink", size < 80 ? "text-xl" : "text-3xl")}
        >
          {score === null ? emptyLabel : formatScore(score)}
        </span>
        {showScale ? (
          <span className="mt-1 text-[9px] font-semibold tracking-[0.14em] text-olive">/ 10</span>
        ) : null}
      </div>
    </div>
  );
}

export function ScoreBar({
  score,
  className,
}: {
  score: number;
  className?: string;
}) {
  const grade = GRADES[gradeDefinition(score).id];
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-mint", className)}>
      <div
        className={cn("h-full rounded-full", grade.bar)}
        style={{ width: `${Math.max(4, Math.min(100, score * 10))}%` }}
      />
    </div>
  );
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[26%] bg-sage text-on-sage shadow-[0_8px_20px_rgb(91,130,102,0.2)]",
        className,
      )}
    >
      <svg viewBox="0 0 64 64" aria-hidden="true" className="h-7 w-7" fill="none">
        <path
          d="M32 46c0-11 6-19 16-22-1 11-6 18-16 22Zm0 0c0-8-5-14-13-16 1 9 5 14 13 16Z"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = "md",
  hideHeader = false,
  fixedHeight = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  hideHeader?: boolean;
  fixedHeight?: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", handleKey);
    const timer = window.setTimeout(() => {
      const field = dialogRef.current?.querySelector<HTMLElement>(
        "textarea, input:not([type='range']), select",
      );
      (field ?? dialogRef.current)?.focus({ preventScroll: true });
    }, 40);

    return () => {
      window.removeEventListener("keydown", handleKey);
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      previous?.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  const widths = {
    sm: "max-w-[480px]",
    md: "max-w-[620px]",
    lg: "max-w-[860px]",
    xl: "max-w-[1080px]",
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center p-0 sm:items-center sm:p-5"
      role="presentation"
    >
      <div
        className="absolute inset-0 animate-fade bg-[#1b2a21]/28 backdrop-blur-[3px]"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "relative z-10 flex max-h-[92dvh] w-full animate-rise flex-col overflow-hidden rounded-t-[28px] border border-line bg-paper shadow-[0_30px_90px_rgba(31,48,38,0.18)] outline-none sm:rounded-site",
          widths[size],
          fixedHeight && "h-[92dvh]",
        )}
      >
        {hideHeader ? (
          <h2 id={titleId} className="sr-only">
            {title}
          </h2>
        ) : (
          <div className="mx-5 mb-5 mt-5 flex shrink-0 items-start justify-between gap-5 border-b border-line pb-4 sm:mx-7 sm:mt-7">
            <div>
              <h2 id={titleId} className="text-xl font-semibold tracking-[-0.025em] text-ink">
                {title}
              </h2>
              {description ? <p className="mt-1.5 text-sm leading-6 text-olive">{description}</p> : null}
            </div>
            <button
              type="button"
              aria-label="关闭"
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-olive transition hover:border-sage/30 hover:bg-mint hover:text-ink"
            >
              <X size={17} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        )}
        <div
          className={cn(
            "scrollbar-thin min-h-0 overflow-y-auto overscroll-contain px-5 pb-5 [scrollbar-color:var(--site-border)_transparent] [scrollbar-gutter:stable_both-edges] sm:px-7 sm:pb-7",
            hideHeader && "pt-5 sm:pt-7",
            fixedHeight && "flex-1",
          )}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function TypingDots() {
  return (
    <span className="flex items-center gap-1 py-1.5" aria-label="渐明正在输入">
      {[0, 1, 2].map((index) => (
        <span key={index} className="typing-dot h-1.5 w-1.5 rounded-full bg-sage" />
      ))}
    </span>
  );
}