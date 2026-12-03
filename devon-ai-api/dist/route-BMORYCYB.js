import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import {
  createAiStore
} from "./chunk-MJNV6XK3.js";
import {
  createLogger
} from "./chunk-7RSJUCCX.js";
import "./chunk-C4WWB2SW.js";

// app/ai-delete-conversation/route.ts
var runtime = "nodejs";
var logger = createLogger("ai-delete-conversation");
var JSON_HEADERS = { "Content-Type": "application/json; charset=UTF-8" };
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const conversationId = (typeof body.conversation_id === "string" ? body.conversation_id : typeof body.conversationId === "string" ? body.conversationId : "").trim();
  const userId = (typeof body.user_id === "string" ? body.user_id : typeof body.userId === "string" ? body.userId : "").trim();
  if (!conversationId || /^(d[qft]|acct)-/.test(conversationId)) {
    logger.error("Missing conversationId");
    return jsonResponse({ status: "error", message: "conversation_id is required" }, 400);
  }
  try {
    const store = createAiStore(conversationId);
    await store.deleteConversation({ conversationId, ...userId ? { userId } : {} });
    return jsonResponse({ status: "ok", conversation_id: conversationId });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    logger.error("failed to delete conversation:", e);
    return jsonResponse({ status: "error", conversation_id: conversationId, message }, 500);
  }
}
export {
  POST,
  runtime
};
