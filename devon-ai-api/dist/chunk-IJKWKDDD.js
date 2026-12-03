import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);

// agents/_mailbox.ts
function mailboxKey(conversationId) {
  return `dt-${conversationId.replace(/[^A-Za-z0-9]/g, "").slice(0, 40)}`;
}
var POLL_MS = 350;
function contentText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const part = content.find((p) => p && typeof p === "object" && typeof p.text === "string");
    return part ? part.text : "";
  }
  return "";
}
async function clearMailbox(store, conversationId, logError) {
  try {
    await store.clearMessages({ conversationId: mailboxKey(conversationId) });
  } catch (e) {
    logError("[mailbox] couldn't clear:", e);
  }
}
async function waitForResult(store, conversationId, callId, opts) {
  const key = mailboxKey(conversationId);
  const deadline = Date.now() + opts.timeoutMs;
  let failures = 0;
  while (Date.now() < deadline) {
    if (opts.signal?.aborted) return { callId, ok: false, text: "Stopped by the user." };
    try {
      const entries = await store.getMessages({ conversationId: key, limit: 50, order: "desc" });
      for (const entry of Array.isArray(entries) ? entries : []) {
        let parsed = null;
        try {
          parsed = JSON.parse(contentText(entry.content));
        } catch {
          continue;
        }
        if (parsed?.callId !== callId) continue;
        const image = parsed.image;
        const imageResult = image && typeof image.base64 === "string" && image.base64.length <= 4e5 && (image.mimeType === "image/jpeg" || image.mimeType === "image/png") ? { base64: image.base64, mimeType: image.mimeType } : void 0;
        try {
          await store.deleteMessage({ conversationId: key, messageId: entry.messageId });
        } catch {
        }
        return {
          callId,
          ok: Boolean(parsed.ok),
          text: typeof parsed.text === "string" ? parsed.text : "",
          image: imageResult,
          tab: parsed.tab && typeof parsed.tab.url === "string" ? parsed.tab : void 0
        };
      }
      failures = 0;
    } catch (e) {
      if (++failures === 3) opts.logError("[mailbox] reading results keeps failing:", e);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  return {
    callId,
    ok: false,
    text: "Devon didn't answer in time. The tab may have been closed, the user may not have answered the permission prompt, or the page is busy."
  };
}

export {
  mailboxKey,
  clearMailbox,
  waitForResult
};
