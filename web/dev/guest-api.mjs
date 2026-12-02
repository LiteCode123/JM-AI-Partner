import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createAiService } from "../functions/ai.ts";
import { createApplication } from "../functions/routes.ts";
import { FakeDatabase } from "./fake-db.mjs";

class BackendError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.name = "BackendError";
    this.code = code;
    this.status = status;
  }
}

function readEnvFile(path) {
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const value = match[2].replace(/^["']|["']$/g, "");
    if (!process.env[match[1]]) process.env[match[1]] = value;
  }
}

readEnvFile(resolve(process.cwd(), ".env.local"));

export function createHarness({ limits, db = new FakeDatabase() } = {}) {
  const ai = createAiService({
    apiKey: process.env.AI_API_KEY ?? "",
    baseUrl: process.env.AI_API_BASE ?? "",
    model: process.env.AI_MODEL ?? "",
    analysisModel: process.env.AI_MODEL_ANALYSIS || undefined,
  });

  const handle = createApplication({
    db,
    requireUser: (ctx) => {
      const userId = ctx.request.headers.get("x-test-user");
      if (userId) return { id: userId, name: "测试登录用户" };
      throw new BackendError("login_required", 401);
    },
    BackendError,
    ai,
    limits,
  });

  return { db, ai, handle };
}

export async function startHarness({ port = 8000, limits, db } = {}) {
  const { handle, db: database, ai } = createHarness({ limits, db });
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers)) {
      if (key === "host" || key === "connection") continue;
      if (Array.isArray(value)) value.forEach((item) => headers.append(key, item));
      else if (value !== undefined) headers.set(key, value);
    }

    const url = `http://127.0.0.1:${port}${request.url ?? "/"}`;
    const fetchRequest = new Request(url, {
      method: request.method ?? "GET",
      headers,
      body: body && request.method !== "GET" && request.method !== "HEAD" ? body : undefined,
    });

    try {
      const result = await handle({ request: fetchRequest, requestId: "local-harness" });
      response.statusCode = result.status;
      for (const [key, value] of result.headers.entries()) {
        if (key === "set-cookie") continue;
        response.setHeader(key, value);
      }
      const cookies = result.headers.getSetCookie?.() ?? [];
      if (cookies.length) response.setHeader("set-cookie", cookies);
      if (result.body) {
        for await (const chunk of result.body) response.write(chunk);
      }
      response.end();
    } catch (error) {
      const status = Number(error?.status) || 500;
      const code = String(error?.code ?? "internal_error");
      if (status >= 500) console.error("[harness]", error?.stack ?? error);
      response.statusCode = status;
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({
          error: { code, message: code },
        }),
      );
    }
  });

  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolvePromise);
  });

  return {
    db: database,
    ai,
    port,
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolvePromise) => server.close(resolvePromise)),
  };
}