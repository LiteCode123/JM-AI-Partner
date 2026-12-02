import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

// Match the app's TypeScript module resolution, including extensionless imports.
const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const server = await createServer({
  root, configFile: false, appType: "custom",
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true },
  resolve: { alias: { "@": root } },
});
after(() => server.close());
const { buildWeeklyReport, isReportDate } = await server.ssrLoadModule("/src/lib/weekly-report.ts");

const card = (date, score) => ({
  id: date, date, score, title: date, summary: "Daily progress", aiComment: "",
  entryMethod: "manual", sourceSessionId: null, edited: false, updatedAt: `${date}T12:00:00Z`,
});

test("a Sunday anchor resolves to the full Monday–Sunday week across years", () => {
  const report = buildWeeklyReport([card("2026-12-31", 8), card("2027-01-01", 6)], "2027-01-03");
  assert.equal(report.rangeStart, "2026-12-28");
  assert.equal(report.rangeEnd, "2027-01-03");
  assert.equal(report.sources.length, 7);
  assert.equal(report.recordedCount, 2);
  assert.equal(report.average, 7);
});

test("missing days are excluded from averages while zero scores remain recorded", () => {
  const report = buildWeeklyReport([card("2026-11-16", 0), card("2026-11-18", 7.3), card("2026-11-23", 10)], "2026-11-18");
  assert.equal(report.average, 3.6);
  assert.equal(report.recordedCount, 2);
  assert.equal(report.sources[0].score, 0);
  assert.equal(report.sources[0].summary, "Daily progress");
  assert.equal(report.sources[1].score, null);
  assert.equal(report.gradeCounts.low, 1);
  assert.equal(report.gradeCounts.good, 1);
});

test("highlights select only the best three cards inside the week", () => {
  const cards = [card("2026-11-16", 5), card("2026-11-17", 9), card("2026-11-18", 7), card("2026-11-19", 8), card("2026-11-23", 10)];
  const report = buildWeeklyReport(cards, "2026-11-19");
  assert.deepEqual(report.highlights.map((item) => item.score), [9, 8, 7]);
  assert.equal(cards[0].score, 5);
});

test("empty weeks have seven missing days and no average or highlights", () => {
  const report = buildWeeklyReport([], "2026-11-18");
  assert.equal(report.average, null);
  assert.equal(report.recordedCount, 0);
  assert.equal(report.highlights.length, 0);
  assert.ok(report.sources.every((source) => source.score === null));
});

test("invalid calendar dates are rejected", () => {
  assert.equal(isReportDate("2026-02-30"), false);
  assert.equal(isReportDate("2028-02-29"), true);
  assert.throws(() => buildWeeklyReport([], "bad-date"));
});
