import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import {
  resolveModelName
} from "./chunk-7KNS6JQV.js";
import {
  createAiStore
} from "./chunk-MJNV6XK3.js";
import {
  createLogger
} from "./chunk-7RSJUCCX.js";
import "./chunk-C4WWB2SW.js";

// agents/_feedback.ts
var LIMITS = { note: 300, model: 80, taskType: 40, days: 60, listLimit: 1e3 };
var REASONS = ["wrong_fact", "misread_page", "bad_action", "other"];
function clip(s, max) {
  return typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "";
}
function dayBucket(at) {
  return `df-${new Date(at).toISOString().slice(0, 10)}`;
}
async function recordFeedback(store, input, logError) {
  const rating = input.rating === "down" ? "down" : "up";
  const reason = REASONS.includes(input.reason) ? input.reason : void 0;
  const note = clip(input.note, LIMITS.note);
  const at = Date.now();
  const entry = {
    id: crypto.randomUUID(),
    conversationId: clip(input.conversationId, 64),
    messageId: clip(input.messageId, 64),
    rating,
    ...rating === "down" && reason ? { reason } : {},
    ...rating === "down" && note ? { note } : {},
    model: clip(input.model, LIMITS.model) || "unknown",
    taskType: clip(input.taskType, LIMITS.taskType) || "chat",
    at
  };
  try {
    await store.appendMessage({ conversationId: dayBucket(at), role: "user", content: entry });
    return true;
  } catch (e) {
    logError("[feedback] couldn't record an entry:", e);
    return false;
  }
}
function asEntry(content) {
  try {
    const obj = typeof content === "string" ? JSON.parse(content) : content;
    if (obj && typeof obj === "object" && typeof obj.id === "string" && typeof obj.at === "number") {
      return obj;
    }
  } catch {
  }
  return null;
}
async function listFeedback(store, opts, logError) {
  const days = Math.min(Math.max(opts.days ?? 14, 1), LIMITS.days);
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), LIMITS.listLimit);
  const now = Date.now();
  const out = [];
  for (let i = 0; i < days; i++) {
    try {
      const entries = await store.getMessages({ conversationId: dayBucket(now - i * 864e5), limit: 500, order: "desc" });
      for (const e of Array.isArray(entries) ? entries : []) {
        const parsed = asEntry(e.content);
        if (parsed) out.push(parsed);
      }
    } catch (e) {
      logError("[feedback] couldn't read a day bucket:", e);
    }
  }
  out.sort((a, b) => b.at - a.at);
  return out.slice(0, limit);
}
function summarizeFeedback(entries) {
  const byReason = {};
  const byTaskType = {};
  let up = 0;
  let down = 0;
  for (const e of entries) {
    if (e.rating === "up") up++;
    else down++;
    if (e.reason) byReason[e.reason] = (byReason[e.reason] ?? 0) + 1;
    byTaskType[e.taskType] = (byTaskType[e.taskType] ?? 0) + 1;
  }
  return { total: entries.length, up, down, byReason, byTaskType };
}

// app/ai-feedback/route.ts
var runtime = "nodejs";
var logger = createLogger("ai-feedback");
var JSON_HEADERS = { "Content-Type": "application/json; charset=UTF-8" };
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return jsonResponse({ status: "error", message: "Invalid JSON body" }, 400);
  const env = process.env;
  const store = createAiStore("ai-feedback");
  if (body.action === "digest") {
    const adminKey = env.DEVON_AI_ADMIN_KEY;
    const givenKey = typeof body.admin_key === "string" ? body.admin_key : "";
    if (!adminKey || givenKey !== adminKey) return jsonResponse({ status: "error", message: "Not authorized" }, 403);
    const days = typeof body.days === "number" ? body.days : void 0;
    const limit = typeof body.limit === "number" ? body.limit : void 0;
    const entries = await listFeedback(store, { days, limit }, logger.error);
    return jsonResponse({ summary: summarizeFeedback(entries), entries });
  }
  const conversationId = typeof body.conversation_id === "string" ? body.conversation_id : typeof body.conversationId === "string" ? body.conversationId : "";
  const messageId = typeof body.message_id === "string" ? body.message_id : typeof body.messageId === "string" ? body.messageId : "";
  if (!conversationId || !messageId) return jsonResponse({ status: "error", message: "conversation_id and message_id are required" }, 400);
  const ok = await recordFeedback(
    store,
    {
      conversationId,
      messageId,
      rating: body.rating,
      reason: body.reason,
      note: body.note,
      model: resolveModelName(env),
      taskType: body.task_type ?? body.taskType
    },
    logger.error
  );
  return jsonResponse(ok ? { status: "ok" } : { status: "error", message: "Could not record feedback right now" }, ok ? 200 : 500);
}
export {
  POST,
  runtime
};
