import { useState } from "react";
import { Toaster } from "sonner";
import { cn } from "@/lib/utils";
import { ReviewProvider, useReview } from "@/src/app/ReviewProvider";
import { ThemeProvider } from "@/src/app/ThemeProvider";
import {
  ConnectionBanner,
  MobileSidebar,
  Sidebar,
  Topbar,
} from "@/src/components/Layout";
import { TodayView } from "@/src/features/today/TodayView";
import { ChatView } from "@/src/features/chat/ChatView";
import { CalendarView } from "@/src/features/calendar/CalendarView";
import { DayDetailModal, ManualEditorModal } from "@/src/features/cards/CardModals";
import { ReportModal } from "@/src/features/reports/ReportModal";
import { KnowledgeGraphView } from "@/src/features/learning/KnowledgeGraphView";
import { LearningStatsView } from "@/src/features/learning/LearningStatsView";

type ModalState =
  | { type: "detail"; date: string }
  | { type: "editor"; date: string }
  | { type: "report"; initialKind: "week" | "month" }
  | null;

function AppShell() {
  const { view, mode } = useReview();
  const compact = mode === "connected" && ["today", "chat", "calendar"].includes(view);
  const [mobileNav, setMobileNav] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);

  const openCard = (date: string) => setModal({ type: "detail", date });
  const openEditor = (date: string) => setModal({ type: "editor", date });
  const openReport = (kind: "week" | "month") =>
    setModal({ type: "report", initialKind: kind });

  return (
    <div
      className={cn(
        "relative bg-canvas text-ink",
        compact ? "min-h-dvh overflow-x-clip lg:h-dvh lg:overflow-hidden" : "min-h-dvh overflow-x-clip",
      )}
    >
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-20 top-20 h-[380px] w-[380px] rounded-full bg-mint/28 blur-[100px]" />
        <div className="absolute -right-32 top-[30%] h-[420px] w-[420px] rounded-full bg-oat/24 blur-[110px]" />
        <div className="absolute bottom-0 left-[38%] h-[260px] w-[260px] rounded-full bg-mint/18 blur-[90px]" />
      </div>

      <Sidebar />
      <MobileSidebar open={mobileNav} onClose={() => setMobileNav(false)} />

      <div className="relative z-10 lg:pl-[276px]">
        <Topbar onMenu={() => setMobileNav(true)} onOpenCard={openCard} />
        <main
          className={cn(
            "mx-auto flex w-full max-w-[1560px] flex-col px-4 pt-4 lg:px-8 lg:pt-6",
            compact
              ? "pb-4 lg:h-[calc(100dvh-71px)] lg:overflow-hidden"
              : "pb-10",
          )}
        >
          <ConnectionBanner />
          {view === "today" ? <TodayView onOpenCard={openCard} /> : null}
          {view === "chat" ? <ChatView onOpenCard={openCard} /> : null}
          {view === "calendar" ? (
            <CalendarView
              onOpenCard={openCard}
              onOpenEditor={openEditor}
              onOpenReport={openReport}
            />
          ) : null}
          {view === "graph" ? <KnowledgeGraphView /> : null}
          {view === "stats" ? <LearningStatsView /> : null}
        </main>
      </div>

      {modal?.type === "detail" ? (
        <DayDetailModal
          date={modal.date}
          onClose={() => setModal(null)}
          onEdit={(date) => setModal({ type: "editor", date })}
        />
      ) : null}

      {modal?.type === "editor" ? (
        <ManualEditorModal
          date={modal.date}
          onClose={() => setModal(null)}
          onSaved={(card) => setModal({ type: "detail", date: card.date })}
        />
      ) : null}

      {modal?.type === "report" ? (
        <ReportModal
          initialKind={modal.initialKind}
          onClose={() => setModal(null)}
          onOpenCard={(date) => setModal({ type: "detail", date })}
        />
      ) : null}

      <Toaster
        position="top-right"
        offset={18}
        toastOptions={{
          style: {
            background: "var(--site-surface)",
            color: "var(--site-fg)",
            border: "1px solid var(--site-border)",
            borderRadius: "calc(var(--site-radius) * 0.72)",
            fontSize: "12px",
            fontFamily: "var(--site-font)",
            boxShadow: "0 18px 50px rgba(44,62,53,0.1)",
          },
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ReviewProvider>
        <AppShell />
      </ReviewProvider>
    </ThemeProvider>
  );
}