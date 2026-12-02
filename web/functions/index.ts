import {
  createDatabaseClient,
  createSiteContext,
  requireUser,
  errorResponse,
  BackendError,
} from "./_qoder/backend.mjs";
import { createAiService } from "./ai.ts";
import { createApplication } from "./routes.ts";

const ai = createAiService({
  apiKey: Deno.env.get("AI_API_KEY") ?? "",
  baseUrl: Deno.env.get("AI_API_BASE") ?? "",
  model: Deno.env.get("AI_MODEL") ?? "",
  analysisModel: Deno.env.get("AI_MODEL_ANALYSIS") ?? undefined,
});

const handle = createApplication({
  db: createDatabaseClient(),
  requireUser,
  BackendError,
  ai,
});

Deno.serve(async (request: Request) => {
  let context;
  try {
    context = createSiteContext(request);
    return await handle(context);
  } catch (error: any) {
    return errorResponse(error, context?.requestId);
  }
});