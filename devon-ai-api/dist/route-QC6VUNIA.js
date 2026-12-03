import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import {
  FileSystemError,
  decideFilePromotion,
  deleteFileRecord,
  diffFileRecords,
  finishJournal,
  garbageCollect,
  listFileRecords,
  listFileVersions,
  listPromotionRequests,
  readFileRecord,
  renderFileRecord,
  restoreFileRecord,
  writeFileRecord,
  writeJournal
} from "./chunk-7DZBLNRH.js";
import {
  createAiStore
} from "./chunk-MJNV6XK3.js";
import {
  createLogger
} from "./chunk-7RSJUCCX.js";
import {
  redis
} from "./chunk-C4WWB2SW.js";

// lib/devon-ai/filesystem-api.ts
async function handleFileSystemRequest(store, conversationId, input) {
  const action = typeof input.action === "string" ? input.action : "";
  const path = typeof input.path === "string" ? input.path : "";
  const number = (value) => typeof value === "number" && Number.isSafeInteger(value) ? value : void 0;
  const start = async (details) => writeJournal(store, conversationId, { action, phase: "intent", details, at: (/* @__PURE__ */ new Date()).toISOString() });
  const finish = async (intent, result) => finishJournal(store, conversationId, intent.path, intent.version, {
    action,
    phase: "result",
    status: isConflict(result) ? "conflict" : "success",
    whatChanged: isConflict(result) ? "Stale write rejected; no document version was created." : summarize(result),
    at: (/* @__PURE__ */ new Date()).toISOString()
  });
  const audited = async (details, operation) => {
    const intent = await start(details);
    try {
      const result = await operation();
      await finish(intent, result);
      return result;
    } catch (error) {
      try {
        await finishJournal(store, conversationId, intent.path, intent.version, {
          action,
          phase: "result",
          status: "error",
          result: error instanceof Error ? error.message : String(error),
          at: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch {
        if (!(error instanceof Error)) throw error;
      }
      throw error;
    }
  };
  try {
    switch (action) {
      case "list": {
        const rawQuery = input.query && typeof input.query === "object" ? input.query : {};
        const query = {
          ...typeof rawQuery.path === "string" ? { path: rawQuery.path.slice(0, 240) } : {},
          ...typeof rawQuery.mount === "string" && ["scratch", "session", "pages", "inbox", "artifacts", "journal", "trash"].includes(rawQuery.mount) ? { mount: rawQuery.mount } : {},
          ...typeof rawQuery.tag === "string" ? { tag: rawQuery.tag.slice(0, 40) } : {},
          ...typeof rawQuery.url === "string" ? { url: rawQuery.url.slice(0, 2e3) } : {},
          ...rawQuery.trust === "user" || rawQuery.trust === "system" || rawQuery.trust === "assistant" || rawQuery.trust === "untrusted-web" ? { trust: rawQuery.trust } : {},
          ...number(rawQuery.since) !== void 0 ? { since: number(rawQuery.since) } : {},
          ...number(rawQuery.until) !== void 0 ? { until: number(rawQuery.until) } : {},
          ...number(rawQuery.limit) !== void 0 ? { limit: number(rawQuery.limit) } : {}
        };
        const records = await listFileRecords(store, conversationId, query);
        return { status: 200, body: { records: records.map(({ body: _body, ...record }) => record) } };
      }
      case "read": {
        const version = number(input.version);
        const offset = number(input.offset) ?? 0;
        const length = number(input.length) ?? 1e4;
        const result = await readFileRecord(store, conversationId, path, version, offset, length);
        const { body: _body, ...record } = result.record;
        return { status: 200, body: { record, chunk: result.chunk, nextOffset: result.nextOffset } };
      }
      case "versions": {
        const versions = await listFileVersions(store, conversationId, path);
        return { status: 200, body: { versions: versions.map(({ body: _body, ...record }) => record) } };
      }
      case "diff": {
        const from = number(input.fromVersion);
        const to = number(input.toVersion);
        if (from === void 0 || to === void 0) throw new FileSystemError("Both version numbers are required.");
        return { status: 200, body: { diff: await diffFileRecords(store, conversationId, path, from, to) } };
      }
      case "promotions":
        return { status: 200, body: { requests: await listPromotionRequests(store, conversationId) } };
      case "write": {
        const body = typeof input.body === "string" ? input.body : void 0;
        if (body === void 0) throw new FileSystemError("Document body is required.");
        const expectedVersion = number(input.expectedVersion);
        if (expectedVersion === void 0 || expectedVersion < 0) throw new FileSystemError("A valid expectedVersion is required.");
        const tags = Array.isArray(input.tags) ? input.tags.filter((tag) => typeof tag === "string").slice(0, 20) : [];
        const result = await audited(
          { path, expectedVersion },
          () => writeFileRecord(store, conversationId, {
            path,
            body,
            expectedVersion,
            actor: "user",
            source: "filesystem_editor",
            tags
          })
        );
        return result.record ? { status: 200, body: { record: result.record } } : { status: 409, body: { conflict: result.conflict } };
      }
      case "delete": {
        const result = await audited({ path }, () => deleteFileRecord(store, conversationId, path));
        return { status: 200, body: { record: result } };
      }
      case "restore": {
        const trashPath = typeof input.trashPath === "string" ? input.trashPath : path;
        const result = await audited({ trashPath }, () => restoreFileRecord(store, conversationId, trashPath));
        return { status: 200, body: { record: result } };
      }
      case "approve":
      case "reject": {
        const requestId = typeof input.requestId === "string" ? input.requestId : "";
        if (!requestId) throw new FileSystemError("A promotion request ID is required.");
        const result = await audited(
          { requestId, approved: action === "approve" },
          () => decideFilePromotion(
            store,
            conversationId,
            requestId,
            action === "approve",
            action === "approve" && typeof input.body === "string" ? input.body : void 0
          )
        );
        return { status: 200, body: { record: result } };
      }
      case "gc": {
        const result = await audited({}, () => garbageCollect(store, conversationId));
        return { status: 200, body: result };
      }
      case "export": {
        const result = await readFileRecord(store, conversationId, path, number(input.version));
        return { status: 200, body: { record: result.record, rendered: renderFileRecord(result.record) } };
      }
      default:
        return { status: 400, body: { error: "Unknown filesystem action." } };
    }
  } catch (error) {
    return {
      status: error instanceof Error && error.name === "FileSystemError" ? 400 : 500,
      body: { error: error instanceof Error ? error.message : "The filesystem action failed." }
    };
  }
}
function summarize(value) {
  if (Array.isArray(value)) return { count: value.length };
  if (!value || typeof value !== "object") return value;
  const result = value;
  const record = result.record && typeof result.record === "object" ? result.record : result;
  return {
    path: record.path,
    version: record.version,
    trust: record.provenance?.trust,
    count: result.records && Array.isArray(result.records) ? result.records.length : void 0
  };
}
function isConflict(value) {
  return Boolean(value && typeof value === "object" && "conflict" in value);
}

// app/ai-filesystem/route.ts
var runtime = "nodejs";
var logger = createLogger("ai-filesystem");
function json(body, status) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=UTF-8" } });
}
async function POST(request) {
  const conversationId = request.headers.get("makers-conversation-id") || "";
  if (!conversationId || /^(d[qft]|acct)-/.test(conversationId)) {
    return json({ error: "Send a valid chat ID in the makers-conversation-id header." }, 400);
  }
  if (!redis()) return json({ error: "Conversation storage is unavailable; configure Redis before using the virtual filesystem." }, 503);
  const input = await request.json().catch(() => ({}));
  try {
    const result = await handleFileSystemRequest(createAiStore(conversationId), conversationId, input);
    if (result.text) return new Response(result.text, { status: result.status, headers: { "Content-Type": "text/plain; charset=UTF-8" } });
    return json(result.body, result.status);
  } catch (error) {
    logger.error("filesystem request failed:", error);
    return json({ error: error instanceof Error ? error.message : "The filesystem action failed." }, 500);
  }
}
export {
  POST,
  runtime
};
