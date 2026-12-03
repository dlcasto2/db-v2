import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import {
  redactBase64InText
} from "./chunk-P2ACQX3Y.js";
import {
  createAiStore
} from "./chunk-MJNV6XK3.js";
import {
  createLogger
} from "./chunk-7RSJUCCX.js";
import "./chunk-C4WWB2SW.js";

// app/ai-history/route.ts
var runtime = "nodejs";
var logger = createLogger("ai-history");
var JSON_HEADERS = { "Content-Type": "application/json; charset=UTF-8" };
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
function pageOf(metadata) {
  const page = metadata?.page;
  if (!page || typeof page.url !== "string") return void 0;
  return { url: page.url, title: typeof page.title === "string" ? page.title : "" };
}
function contentToText(content) {
  if (typeof content === "string") return redactBase64InText(content);
  if (Array.isArray(content)) {
    return content.filter((item) => item !== null && typeof item === "object").map((item) => redactBase64InText(String(item.text ?? item.output_text ?? ""))).filter(Boolean).join("\n");
  }
  return "";
}
async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const conversationId = typeof body.conversation_id === "string" ? body.conversation_id : typeof body.conversationId === "string" ? body.conversationId : "";
  const userId = typeof body.user_id === "string" ? body.user_id.trim() : typeof body.userId === "string" ? body.userId.trim() : "";
  if (!conversationId) return jsonResponse({ conversation_id: conversationId, messages: [] });
  try {
    const store = createAiStore(conversationId);
    const history = await store.getMessages({ conversationId, limit: 100, order: "asc", ...userId ? { userId } : {} });
    const messages = [];
    for (const item of history) {
      if (item.role !== "user" && item.role !== "assistant") continue;
      const content = contentToText(item.content);
      if (!content) continue;
      const page = item.role === "user" ? pageOf(item.metadata) : void 0;
      messages.push({
        id: item.messageId,
        role: item.role,
        content,
        timestamp: item.createdAt,
        ...page ? { page } : {}
      });
    }
    return jsonResponse({ conversation_id: conversationId, messages });
  } catch (e) {
    logger.error("failed to get messages:", e);
    return jsonResponse({ conversation_id: conversationId, messages: [] });
  }
}
export {
  POST,
  runtime
};
