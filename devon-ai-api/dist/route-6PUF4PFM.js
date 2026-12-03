import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import {
  createLogger
} from "./chunk-7RSJUCCX.js";
import {
  redis
} from "./chunk-C4WWB2SW.js";

// app/ai-stop/route.ts
var runtime = "nodejs";
var logger = createLogger("ai-stop");
var JSON_HEADERS = { "Content-Type": "application/json; charset=UTF-8" };
var STOP_FLAG_TTL_SECONDS = 120;
function stopKey(conversationId) {
  return `devon:stop:${conversationId}`;
}
async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const conversationId = typeof body.conversation_id === "string" ? body.conversation_id : "";
  if (!conversationId) {
    return new Response(JSON.stringify({ status: "error", message: "conversation_id is required" }), {
      status: 400,
      headers: JSON_HEADERS
    });
  }
  const r = redis();
  let aborted = false;
  if (r) {
    try {
      await r.set(stopKey(conversationId), "1", { ex: STOP_FLAG_TTL_SECONDS });
      aborted = true;
    } catch (e) {
      logger.error("[stop] couldn't set the stop flag:", e);
    }
  }
  logger.log("conversationId:", conversationId, "flagged:", aborted);
  return new Response(JSON.stringify({ status: aborted ? "aborting" : "idle", conversationId }), {
    status: 200,
    headers: JSON_HEADERS
  });
}
export {
  POST,
  runtime
};
