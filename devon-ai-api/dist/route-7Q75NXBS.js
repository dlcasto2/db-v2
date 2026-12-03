import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import {
  createAiStore
} from "./chunk-MJNV6XK3.js";
import {
  createLogger
} from "./chunk-7RSJUCCX.js";
import "./chunk-C4WWB2SW.js";

// app/ai-conversations/route.ts
var runtime = "nodejs";
var logger = createLogger("ai-conversations");
var JSON_HEADERS = { "Content-Type": "application/json; charset=UTF-8" };
var TITLE_SNIPPET_MAX = 40;
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
function titleFrom(firstUserMessage) {
  const cleaned = (firstUserMessage ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "New chat";
  return cleaned.length <= TITLE_SNIPPET_MAX ? cleaned : `${cleaned.slice(0, TITLE_SNIPPET_MAX)}...`;
}
async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const userId = (typeof body.user_id === "string" ? body.user_id : typeof body.userId === "string" ? body.userId : "").trim();
  const limit = Math.min(Math.max(Number(body.limit) || 20, 1), 100);
  const order = body.order === "asc" ? "asc" : "desc";
  const after = typeof body.after === "string" && body.after.trim() ? body.after.trim() : void 0;
  if (!userId) {
    logger.error("Missing userId");
    return jsonResponse({ status: "error", message: "user_id is required" }, 400);
  }
  try {
    const store = createAiStore("");
    const result = await store.listConversations({ userId, limit, order, after });
    const conversations = result.items.filter((c) => !/^(d[qft]|acct)-/.test(c.id)).map((c) => ({
      id: c.id,
      title: titleFrom(c.firstUserMessage),
      lastMessageAt: c.lastMessageAt,
      createdAt: c.createdAt,
      userId: c.userId
    }));
    return jsonResponse({ conversations, nextCursor: result.nextCursor, previousCursor: result.previousCursor });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    logger.error("failed to list conversations:", e);
    return jsonResponse({ status: "error", message, conversations: [] }, 500);
  }
}
export {
  POST,
  runtime
};
