import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import {
  clearSession,
  loadSession
} from "./chunk-6HIEEG7S.js";
import "./chunk-7DZBLNRH.js";
import {
  createAiStore
} from "./chunk-MJNV6XK3.js";
import {
  createLogger
} from "./chunk-7RSJUCCX.js";
import "./chunk-C4WWB2SW.js";

// app/ai-session/route.ts
var runtime = "nodejs";
var logger = createLogger("ai-session");
var JSON_HEADERS = { "Content-Type": "application/json; charset=UTF-8" };
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const conversationId = request.headers.get("makers-conversation-id") || "";
  if (!conversationId || /^(d[qft]|acct)-/.test(conversationId)) {
    return jsonResponse({ status: "error", message: "Send the chat ID in the makers-conversation-id header" }, 400);
  }
  const store = createAiStore(conversationId);
  try {
    if (body.action === "clear") {
      await clearSession(store, conversationId, logger.error);
      return jsonResponse({ session: null, available: true });
    }
    const session = await loadSession(store, conversationId, logger.error);
    return jsonResponse({ session, available: true });
  } catch (e) {
    logger.error("store.state unavailable:", e);
    return jsonResponse({ session: null, available: false });
  }
}
export {
  POST,
  runtime
};
