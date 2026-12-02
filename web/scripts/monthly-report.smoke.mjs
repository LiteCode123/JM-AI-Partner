import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(process.argv[2] || process.cwd());
const require = createRequire(resolve(root, "package.json"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const server = await createServer({ root, server: { middlewareMode: true }, appType: "custom" });
const card = (date, score, updatedAt = `${date}T12:00:00Z`) => ({
  id: `synthetic-${date}`, date, title: `Synthetic ${date}`, summary: "Synthetic monthly summary",
  score, aiComment: "", entryMethod: "manual", sourceSessionId: null, edited: false, updatedAt,
});
let checks = 0;
try {
  const { buildReport } = await server.ssrLoadModule("/src/lib/report.ts");
  const build = (month, cards) => {
    const anchor = new Date(`${month}-01T12:00:00`);
    return buildReport(Object.fromEntries(cards.map((item) => [item.date, item])), { kind: "month", anchor, month: anchor });
  };
  for (const [month, days] of [["2026-02", 28], ["2028-02", 29], ["2026-11", 30], ["2026-12", 31]]) {
    const report = build(month, [card(`${month}-01`, 0), card(`${month}-${days}`, 8), card("2025-01-01", 10)]);
    assert.equal(report.dayCount, days);
    assert.equal(report.sources.length, days);
    assert.equal(report.recordedCount, 2);
    assert.equal(report.average, 4);
    assert.equal(report.rangeStart, `${month}-01`);
    assert.equal(report.rangeEnd, `${month}-${days}`);
    assert.equal(report.sources[0].score, 0);
    assert.equal(report.sources[0].summary, "Synthetic monthly summary");
    assert.equal(report.sources[1].score, null);
    assert.equal(report.gradeCounts.low, 1);
    assert.equal(report.gradeCounts.excellent, 1);
    assert.equal(Object.values(report.gradeCounts).reduce((sum, count) => sum + count, 0), report.recordedCount);
    console.log(`PASS ${month}: ${days} days, zero score, missing days, summary, boundaries and counts`);
    checks += 1;
  }
  const empty = build("2026-11", []);
  assert.equal(empty.average, null);
  assert.equal(empty.recordedCount, 0);
  assert.equal(empty.highlights.length, 0);
  assert.ok(empty.sources.every((source) => source.score === null));
  console.log("PASS empty month");
  checks += 1;

  const highlights = build("2026-11", [card("2026-11-01", 9), card("2026-11-02", 9), card("2026-11-03", 8), card("2026-11-04", 7), card("2026-12-01", 10)]);
  assert.deepEqual(highlights.highlights.map((item) => item.date), ["2026-11-02", "2026-11-01", "2026-11-03"]);
  console.log("PASS best three, latest update tie-break and month isolation");
  checks += 1;
  console.log(`Monthly report: ${checks} check groups passed.`);
} finally {
  await server.close();
}
