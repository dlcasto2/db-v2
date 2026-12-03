import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import {
  mailboxKey
} from "./chunk-IJKWKDDD.js";
import {
  createAiStore
} from "./chunk-MJNV6XK3.js";
import {
  createLogger
} from "./chunk-7RSJUCCX.js";
import "./chunk-C4WWB2SW.js";

// app/ai-page-result/route.ts
var runtime = "nodejs";
var logger = createLogger("ai-page-result");
var JSON_HEADERS = { "Content-Type": "application/json; charset=UTF-8" };
var MAX_TEXT = 4e4;
var MAX_IMAGE_BASE64 = 4e5;
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
function clip(value, max) {
  return typeof value === "string" ? value.slice(0, max) : "";
}
async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const conversationId = clip(body.conversation_id ?? body.conversationId, 64).trim();
  const callId = clip(body.call_id ?? body.callId, 64);
  if (!conversationId || /^(d[qft]|acct)-/.test(conversationId) || !UUID_RE.test(callId)) {
    return jsonResponse({ status: "error", message: "conversation_id and a valid call_id are required" }, 400);
  }
  const rawTab = body.tab && typeof body.tab === "object" ? body.tab : null;
  const tab = rawTab && typeof rawTab.url === "string" ? { id: clip(rawTab.id, 40), url: clip(rawTab.url, 2e3), title: clip(rawTab.title, 300) } : void 0;
  let text = clip(body.text, MAX_TEXT);
  if (typeof body.text === "string" && body.text.length > MAX_TEXT) text += "\n[\u2026cut off]";
  const rawImage = body.image && typeof body.image === "object" ? body.image : null;
  const image = rawImage && typeof rawImage.base64 === "string" && rawImage.base64.length <= MAX_IMAGE_BASE64 && /^[A-Za-z0-9+/]+={0,2}$/.test(rawImage.base64) && (rawImage.mimeType === "image/jpeg" || rawImage.mimeType === "image/png") ? { base64: rawImage.base64, mimeType: rawImage.mimeType } : void 0;
  if (body.image !== void 0 && !image) return jsonResponse({ status: "error", message: "Invalid or oversized page screenshot" }, 400);
  try {
    const store = createAiStore(conversationId);
    await store.appendMessage({
      conversationId: mailboxKey(conversationId),
      role: "user",
      content: JSON.stringify({ callId, ok: Boolean(body.ok), text, ...image ? { image } : {}, ...tab ? { tab } : {} })
    });
    return jsonResponse({ status: "ok" });
  } catch (e) {
    logger.error("failed to store a page result:", e);
    return jsonResponse({ status: "error", message: e instanceof Error ? e.message : String(e) }, 500);
  }
}
export {
  POST,
  runtime
};
