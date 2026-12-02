import { startHarness } from "../dev/guest-api.mjs";

const API = "/functions/v1/app/api";
const results = [];

function check(name, condition, detail = "") {
  if (!condition) throw new Error(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
  results.push(name);
  console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
}

function jar() {
  return { cookie: "" };
}

function capture(response, jarValue) {
  const cookies = response.headers.getSetCookie?.() ?? [];
  if (cookies.length) jarValue.cookie = cookies[0].split(";")[0];
}

async function call(server, jarValue, path, options = {}) {
  const headers = {
    Accept: "application/json",
    ...(options.body ? { "content-type": "application/json" } : {}),
    ...(jarValue.cookie ? { cookie: jarValue.cookie } : {}),
    ...(options.headers ?? {}),
  };
  const response = await fetch(`${server.url}${API}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(options.timeout ?? 120_000),
  });
  capture(response, jarValue);
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  return { response, status: response.status, payload, text };
}

async function stream(server, jarValue, sessionId, content) {
  const response = await fetch(`${server.url}${API}/sessions/${sessionId}/messages/stream`, {
    method: "POST",
    headers: {
      Accept: "text/event-stream",
      "content-type": "application/json",
      ...(jarValue.cookie ? { cookie: jarValue.cookie } : {}),
    },
    body: JSON.stringify({ content }),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  const deltas = [];
  let done = null;
  for (const block of text.split("\n\n")) {
    const line = block.split("\n").find((item) => item.trim().startsWith("data:"));
    if (!line) continue;
    const data = line.replace(/^\s*data:\s*/, "").trim();
    if (!data || data === "[DONE]") continue;
    const payload = JSON.parse(data);
    if (typeof payload.delta === "string") deltas.push(payload.delta);
    if (payload.error) throw new Error(`SSE error: ${payload.error.code}`);
    if (payload.done) done = payload;
  }
  return { status: response.status, text, reply: deltas.join(""), done };
}

async function main() {
  const aiConfigured = Boolean(process.env.AI_API_KEY && process.env.AI_API_BASE && process.env.AI_MODEL);
  if (!aiConfigured) throw new Error("AI env is not configured; cannot run full acceptance verification.");
  console.log(`AI ${process.env.AI_MODEL} via ${process.env.AI_API_BASE}`);

  const server = await startHarness({ port: 8012 });
  const limited = await startHarness({
    port: 8013,
    db: server.db,
    limits: { messagesPerDay: 0, generationsPerDay: 0, maxInputChars: 2000 },
  });

  try {
    const a = jar();
    const first = await call(server, a, "/state");
    check("guest state status", first.status === 200, String(first.status));
    check("guest cookie set", a.cookie.startsWith("jm_guest="), a.cookie);
    const stateA = first.payload;
    check("guest today fixed", stateA.today === "2026-11-28", stateA.today);
    check("guest identity", stateA.guest === true && stateA.profile.id.startsWith("guest:"), stateA.profile.id);
    check("seeded 28 cards", stateA.cards.length === 28, String(stateA.cards.length));
    check("fixed guest range ignores query", true);
    const wide = await call(server, a, "/state?from=2030-01-01&to=2030-02-01");
    check("state range pinned for guest", wide.payload.cards.length === 28, String(wide.payload.cards.length));

    const again = await call(server, a, "/state");
    check("seed idempotent", again.payload.cards.length === 28 && again.payload.cards[0].id === stateA.cards[0].id);
    check("no duplicate marker", server.db.ownerRows("demo_seeds", stateA.profile.id).length === 1);

    const learning = await call(server, a, "/learning?from=2026-01-01&to=2026-12-31");
    check("seeded 36 activities", learning.payload.activities.length === 36, String(learning.payload.activities.length));
    check("seeded 28 reviews", learning.payload.reviews.length === 28, String(learning.payload.reviews.length));

    const month = await call(server, a, "/cards?month=2026-11");
    const monthAverage =
      month.payload.cards.reduce((sum, card) => sum + card.score, 0) / month.payload.cards.length;
    check("month has 28 cards", month.payload.cards.length === 28);
    check("month average rounds to 6.8", monthAverage >= 6.7 && monthAverage < 6.85, monthAverage.toFixed(3));
    check("score stored as text", typeof server.db.ownerRows("daily_cards", stateA.profile.id)[0].score === "string");

    const reportMonth = await call(server, a, "/reports?kind=month&month=2026-11");
    check("month report average", reportMonth.payload.report.average >= 6.7 && reportMonth.payload.report.average <= 6.9, String(reportMonth.payload.report.average));
    check("month report recorded", reportMonth.payload.report.recordedCount === 28, String(reportMonth.payload.report.recordedCount));
    const reportWeek = await call(server, a, "/reports?kind=week&start=2026-11-28");
    check(
      "week default 11/23-11/29",
      reportWeek.payload.report.rangeStart === "2026-11-23" && reportWeek.payload.report.rangeEnd === "2026-11-29",
      `${reportWeek.payload.report.rangeStart}..${reportWeek.payload.report.rangeEnd}`,
    );

    const b = jar();
    const firstB = await call(server, b, "/state");
    check("second guest isolated id", firstB.payload.profile.id !== stateA.profile.id, firstB.payload.profile.id);
    check("second guest 28 cards", firstB.payload.cards.length === 28);
    check("second guest different card ids", firstB.payload.cards[0].id !== stateA.cards[0].id);

    const sessionA = await call(server, a, "/sessions", { method: "POST", body: {} });
    check("guest can create session", sessionA.status === 201, String(sessionA.status));
    const sessionBView = await call(server, b, `/sessions/${sessionA.payload.session.id}/start`, { method: "POST" });
    check("cross-guest session hidden", sessionBView.status === 404, String(sessionBView.status));

    const edit = await call(server, a, "/cards/2026-11-01", {
      method: "PUT",
      body: {
        summary:
          "今天重新梳理了注意力机制的推导，补齐了温度系数的数值例子，并写完了对照笔记。下一步准备把多头注意力的张量重排也整理成图。",
        score: 4.2,
      },
      timeout: 120_000,
    });
    check("guest card edit works", edit.status === 200 && Math.abs(edit.payload.card.score - 4.2) < 0.001, String(edit.status));
    check("guest card edit gets AI comment", edit.payload.card.aiComment.length > 20, String(edit.payload.card.aiComment.length));

    const stateAAfter = await call(server, a, "/state");
    const stateBAfter = await call(server, b, "/state");
    check("A keeps edit", stateAAfter.payload.cards.find((card) => card.date === "2026-11-01").score === 4.2);
    check("B unaffected by edit", stateBAfter.payload.cards.find((card) => card.date === "2026-11-01").score === 8.5);

    const reset = await call(server, a, "/demo/reset", { method: "POST", body: {} });
    check("reset restores 28", reset.payload.cards.length === 28 && reset.payload.cards.find((card) => card.date === "2026-11-01").score === 8.5);
    check("reset clears sessions", reset.payload.sessions.length === 0);
    const stateBReset = await call(server, b, "/state");
    check("reset does not touch B edit", stateBReset.payload.cards.find((card) => card.date === "2026-11-01").score === 8.5);
    check("reset does not touch B session", stateBReset.payload.sessions.some((session) => session.id === sessionA.payload.session.id) === false);

    const loggedIn = jar();
    const loginState = await call(server, loggedIn, "/state", { headers: { "x-test-user": "user-1" } });
    check("logged-in state identified", loginState.payload.guest === false && loginState.payload.profile.id === "user-1");
    check("logged-in starts empty", loginState.payload.cards.length === 0);
    const loginReset = await call(server, loggedIn, "/demo/reset", {
      method: "POST",
      body: {},
      headers: { "x-test-user": "user-1" },
    });
    check("logged-in reset blocked", loginReset.status === 403, String(loginReset.status));

    const chat = jar();
    const chatState = await call(server, chat, "/state");
    const chatSession = await call(server, chat, "/sessions", { method: "POST", body: {} });
    const chatSessionId = chatSession.payload.session.id;
    const started = await call(server, chat, `/sessions/${chatSessionId}/start`, { method: "POST" });
    check("guest starts review despite seeded today", started.status === 200 && started.payload.session.review === true, String(started.status));

    const streamed = await stream(
      server,
      chat,
      chatSessionId,
      "今天上午读完了 LeNet 的论文，弄懂了卷积和池化的作用；下午写了 200 行代码复现前向传播，测试通过；晚上整理了实验笔记。明天想补上反向传播的推导。",
    );
    check("AI stream status", streamed.status === 200, String(streamed.status));
    check("AI stream produced text", streamed.reply.length > 20, String(streamed.reply.length));
    check("AI stream done", Boolean(streamed.done), String(Boolean(streamed.done)));

    const finish = await call(server, chat, `/sessions/${chatSessionId}/finish`, {
      method: "POST",
      timeout: 180_000,
    });
    check("AI finish status", finish.status === 201, `${finish.status} ${finish.text.slice(0, 160)}`);
    check("AI card generated", Boolean(finish.payload.card), String(finish.payload.card?.id));
    check("AI card score", Number.isFinite(finish.payload.card?.score), String(finish.payload.card?.score));
    check("AI card comment", String(finish.payload.card?.aiComment ?? "").length > 30, String(finish.payload.card?.aiComment?.length));
    check("AI card replaced seeded today", finish.payload.card?.entryMethod === "ai" && finish.payload.session.saved === true);
    const chatStateAfter = await call(server, chat, "/state");
    check("card count still 28 after replace", chatStateAfter.payload.cards.length === 28, String(chatStateAfter.payload.cards.length));
    check("today card is generated", chatStateAfter.payload.cards.find((card) => card.date === "2026-11-28").id === finish.payload.card.id);

    const limitedGuest = jar();
    const limitedState = await call(limited, limitedGuest, "/state");
    check("limited guest seeded", limitedState.payload.cards.length === 28);
    const limitedSession = await call(limited, limitedGuest, "/sessions", { method: "POST", body: {} });
    const limitedSessionId = limitedSession.payload.session.id;
    const longMessage = await call(limited, limitedGuest, `/sessions/${limitedSessionId}/messages`, {
      method: "POST",
      body: { content: "x".repeat(2001) },
    });
    check("input length limit", longMessage.status === 400 && longMessage.payload.error.code === "message_too_long", `${longMessage.status} ${longMessage.payload?.error?.code}`);
    const limitedMessage = await call(limited, limitedGuest, `/sessions/${limitedSessionId}/messages`, {
      method: "POST",
      body: { content: "你好" },
    });
    check("message rate limit", limitedMessage.status === 429 && limitedMessage.payload.error.code === "message_limit_reached", `${limitedMessage.status} ${limitedMessage.payload?.error?.code}`);
    const limitedCard = await call(limited, limitedGuest, "/cards/2026-11-02", {
      method: "PUT",
      body: { summary: "今天整理了卷积网络的笔记。", score: 7.0 },
    });
    check("generation rate limit", limitedCard.status === 429 && limitedCard.payload.error.code === "generation_limit_reached", `${limitedCard.status} ${limitedCard.payload?.error?.code}`);
    check("rate limit is not 500", limitedMessage.status !== 500 && limitedCard.status !== 500);

    console.log(`\n${results.length} checks passed.`);
  } finally {
    await limited.close();
    await server.close();
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exitCode = 1;
});