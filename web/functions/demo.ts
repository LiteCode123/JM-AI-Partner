import { DEMO_ACTIVITIES, DEMO_REVIEWS, DEMO_TODAY } from "./demo-seed.ts";
import { importLearningData } from "./import.ts";

export { DEMO_TODAY };
export const DEMO_TIMEZONE = "Asia/Shanghai";
export const GUEST_COOKIE = "jm_guest";
export const GUEST_COOKIE_MAX_AGE = 31_536_000;

function databaseFailure(detail?: any): never {
  const info = detail?.error ?? detail;
  if (info) {
    const summary = [info.message, info.code, info.status, info.detail]
      .filter((part: unknown) => part !== undefined && part !== null && part !== "")
      .map((part: unknown) => String(part))
      .join(" | ")
      .slice(0, 300);
    if (summary) throw new Error(`database_unavailable: ${summary}`);
  }
  throw new Error("database_unavailable");
}

async function remove(db: any, table: string, ownerId: string): Promise<void> {
  const result = await db.from(table).delete().eq("owner_id", ownerId);
  if (result?.error) databaseFailure(result);
}

export async function ensureDemoSeeded({
  db,
  ownerId,
  now,
}: {
  db: any;
  ownerId: string;
  now: string;
}): Promise<boolean> {
  const marker = await db.from("demo_seeds").insert({
    owner_id: ownerId,
    seeded_at: now,
  });
  if (marker?.error) {
    const status = Number(marker.error.status);
    if (status === 409 || status === 422) return false;
    databaseFailure(marker);
  }

  try {
    await importLearningData({
      db,
      ownerId,
      reviews: DEMO_REVIEWS as unknown as any[],
      activities: DEMO_ACTIVITIES as unknown as any[],
      overwrite: false,
      now,
    });
  } catch (error) {
    await db.from("demo_seeds").delete().eq("owner_id", ownerId);
    throw error;
  }
  return true;
}

export async function resetDemoData({
  db,
  ownerId,
  now,
}: {
  db: any;
  ownerId: string;
  now: string;
}): Promise<void> {
  await remove(db, "knowledge_relations", ownerId);
  await remove(db, "activity_knowledge", ownerId);
  await remove(db, "learning_activities", ownerId);
  await remove(db, "session_messages", ownerId);
  await remove(db, "daily_cards", ownerId);
  await remove(db, "review_sessions", ownerId);
  await remove(db, "knowledge_nodes", ownerId);
  await remove(db, "demo_seeds", ownerId);
  await ensureDemoSeeded({ db, ownerId, now });
}