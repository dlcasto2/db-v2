import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);

// lib/devon-ai/filesystem.ts
import { createHash, randomUUID } from "node:crypto";
var MAX_RECORDS = 500;
var MAX_TOTAL_BYTES = 5e6;
var MOUNT_RECORD_LIMITS = {
  scratch: 100,
  session: 100,
  pages: 200,
  inbox: 50,
  artifacts: 100,
  journal: 200,
  trash: 100
};
var MOUNT_BYTE_LIMITS = {
  scratch: 1e6,
  session: 5e5,
  pages: 2e6,
  inbox: 1e6,
  artifacts: 2e6,
  journal: 1e6,
  trash: 1e6
};
var MAX_DOCUMENT_BYTES = 5e4;
var MAX_READ_CHARS = 1e4;
var MAX_LIST_RESULTS = 100;
var MAX_PAGE_SNAPSHOTS_PER_TAB = 20;
var MAX_PAGE_SNAPSHOTS_TOTAL = 80;
var PAGE_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
var SCRATCH_TTL_MS = 24 * 60 * 60 * 1e3;
var TRASH_TTL_MS = 30 * 24 * 60 * 60 * 1e3;
var ALLOWED_FORMATS = /* @__PURE__ */ new Set(["md", "json", "csv", "tsv"]);
var MOUNTS = /* @__PURE__ */ new Set(["scratch", "session", "pages", "inbox", "artifacts", "journal", "trash"]);
var FileSystemError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "FileSystemError";
  }
};
function bucket(conversationId) {
  const hash = createHash("sha256").update(`devon-filesystem:${conversationId}`).digest("hex").slice(0, 40);
  return `df-${hash}`;
}
function byteLength(text) {
  return new TextEncoder().encode(text).byteLength;
}
function truncateUtf8(text, maxBytes) {
  let bytes = 0;
  let result = "";
  for (const character of text) {
    const size = byteLength(character);
    if (bytes + size > maxBytes) break;
    result += character;
    bytes += size;
  }
  return result;
}
function parseEvent(content, messageId) {
  if (Array.isArray(content)) {
    const text = content.find((part) => part && typeof part === "object" && typeof part.text === "string");
    content = text ? text.text : "";
  }
  if (typeof content !== "string") return null;
  try {
    const value = JSON.parse(content);
    if (!value || typeof value !== "object" || typeof value.createdAt !== "number") return null;
    if (value.kind !== "version" && value.kind !== "promotion_request" && value.kind !== "promotion_decision") return null;
    return { ...value, messageId };
  } catch {
    return null;
  }
}
async function events(store, conversationId) {
  const entries = await store.getMessages({ conversationId: bucket(conversationId), limit: MAX_RECORDS, order: "asc" });
  return entries.filter((entry) => entry.role === "system").map((entry) => parseEvent(entry.content, entry.messageId)).filter((entry) => Boolean(entry));
}
function currentRecords(all) {
  const current = /* @__PURE__ */ new Map();
  for (const event of all) {
    if (event.kind !== "version" || !event.record) continue;
    const prior = current.get(event.record.path);
    if (!prior || event.record.version > prior.version || event.record.version === prior.version && `${event.record.created}:${event.record.id}` > `${prior.created}:${prior.id}`) {
      current.set(event.record.path, event.record);
    }
  }
  return current;
}
function historyFor(all, path) {
  return all.filter((event) => event.kind === "version" && event.record?.path === path).sort((a, b) => {
    const versionOrder = (a.record?.version ?? 0) - (b.record?.version ?? 0);
    if (versionOrder) return versionOrder;
    return `${a.record?.created}:${a.record?.id}`.localeCompare(`${b.record?.created}:${b.record?.id}`);
  });
}
function normalizePath(input) {
  const path = input.trim().replace(/\\/g, "/");
  const parts = path.split("/");
  if (!path.startsWith("/") || parts.some((part, i) => i > 0 && !part || part === "." || part === "..") || parts.length < 3 || !MOUNTS.has(parts[1]) || path.length > 240 || /[\0-\x1f\x7f]/.test(path)) {
    throw new FileSystemError("Use an absolute document path under /scratch, /session, /pages, /inbox, /artifacts, /journal, or /trash.");
  }
  const extension = parts[parts.length - 1].split(".").pop()?.toLowerCase();
  if (!extension || !ALLOWED_FORMATS.has(extension)) {
    throw new FileSystemError("Only inert Markdown, JSON, CSV, and TSV documents are supported.");
  }
  if (parts.some((part) => part.startsWith("."))) throw new FileSystemError("Hidden filesystem paths are not supported.");
  return path;
}
function trustFor(actor) {
  return actor;
}
function assertWriteAccess(path, actor, internal = false) {
  const mount = path.split("/")[1];
  if (actor === "untrusted-web" && mount !== "pages") throw new FileSystemError("Untrusted page snapshots can only be written under /pages.");
  if (internal) return;
  if (actor === "assistant" && !internal && mount !== "scratch" && mount !== "artifacts") {
    throw new FileSystemError("Assistant writes are limited to /scratch and /artifacts. Use the user-approved promotion flow for durable memory.");
  }
  if (actor === "system" && mount !== "journal" && mount !== "trash" && mount !== "session" && mount !== "scratch" && mount !== "pages") {
    throw new FileSystemError("System writes are restricted to session, journal, retention, and snapshot records.");
  }
  if (actor === "user" && (mount === "pages" || mount === "journal" || mount === "trash")) {
    throw new FileSystemError("That mount is read-only for direct user edits.");
  }
}
function formatForPath(path) {
  const format = path.split(".").pop()?.toLowerCase();
  if (!format || !ALLOWED_FORMATS.has(format)) throw new FileSystemError("Unsupported document format.");
  return format;
}
function validateBody(path, body) {
  if (typeof body !== "string" || body.includes("\0")) throw new FileSystemError("Documents must be inert UTF-8 text.");
  if (byteLength(body) > MAX_DOCUMENT_BYTES) throw new FileSystemError(`Documents are limited to ${MAX_DOCUMENT_BYTES.toLocaleString()} bytes.`);
  if (formatForPath(path) === "json") {
    try {
      JSON.parse(body);
    } catch {
      throw new FileSystemError("JSON documents must contain valid JSON.");
    }
  }
}
function latestFor(eventsForPath) {
  const sorted = [...eventsForPath].sort((a, b) => {
    const versionOrder = (a.record?.version ?? 0) - (b.record?.version ?? 0);
    if (versionOrder) return versionOrder;
    return `${a.record?.created}:${a.record?.id}`.localeCompare(`${b.record?.created}:${b.record?.id}`);
  });
  return sorted.length ? sorted[sorted.length - 1].record ?? null : null;
}
function recordExpired(record, now = Date.now()) {
  const mount = record.path.split("/")[1];
  return Boolean(record.expiresAt && record.expiresAt <= now) || mount === "pages" && Date.parse(record.created) + PAGE_TTL_MS <= now || mount === "trash" && Date.parse(record.created) + TRASH_TTL_MS <= now;
}
function unifiedDiff(before, after, fromVersion, toVersion) {
  if (before === after) return `v${fromVersion} and v${toVersion} are identical.`;
  const a = before.split("\n");
  const b = after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }
  const contextStart = Math.max(0, start - 2);
  const contextEndA = Math.min(a.length, endA + 3);
  const contextEndB = Math.min(b.length, endB + 3);
  return [
    `--- v${fromVersion}`,
    `+++ v${toVersion}`,
    ...a.slice(contextStart, start).map((line) => ` ${line}`),
    ...a.slice(start, endA + 1).map((line) => `-${line}`),
    ...b.slice(start, endB + 1).map((line) => `+${line}`),
    ...a.slice(endA + 1, contextEndA).map((line) => ` ${line}`)
  ].join("\n");
}
function pathAllowedByActor(path, actor, internal) {
  assertWriteAccess(path, actor, internal);
}
async function appendEvent(store, conversationId, event) {
  const all = await events(store, conversationId);
  if (all.length >= MAX_RECORDS) throw new FileSystemError(`Filesystem record limit reached (${MAX_RECORDS}). Run gc or remove expired records before writing more.`);
  const projected = all.reduce((sum, item) => sum + (item.record ? byteLength(item.record.body) : 0), 0);
  const added = event.record ? byteLength(event.record.body) : byteLength(JSON.stringify(event));
  if (projected + added > MAX_TOTAL_BYTES) throw new FileSystemError("Filesystem storage quota reached. Remove old page snapshots or artifacts before writing more.");
  if (event.record) {
    const mount = event.record.path.split("/")[1];
    const mountEvents = all.filter((item) => item.record?.path.split("/")[1] === mount);
    if (mountEvents.length >= (MOUNT_RECORD_LIMITS[mount] ?? 100)) {
      throw new FileSystemError(`The /${mount} mount reached its ${MOUNT_RECORD_LIMITS[mount] ?? 100}-version limit.`);
    }
    const mountBytes = mountEvents.reduce((sum, item) => sum + byteLength(item.record?.body ?? ""), 0);
    if (mountBytes + added > (MOUNT_BYTE_LIMITS[mount] ?? MAX_DOCUMENT_BYTES)) {
      throw new FileSystemError(`The /${mount} mount reached its storage quota.`);
    }
  }
  const messageId = await store.appendMessage({
    conversationId: bucket(conversationId),
    role: "system",
    content: JSON.stringify(event)
  });
  const confirmed = await store.getMessages({ conversationId: bucket(conversationId), limit: MAX_RECORDS, order: "desc" });
  if (!confirmed.some((entry) => entry.messageId === messageId)) {
    throw new FileSystemError("The conversation store did not confirm the filesystem write.");
  }
  return messageId;
}
async function listFileRecords(store, conversationId, query = {}) {
  const all = await events(store, conversationId);
  const records = [...currentRecords(all).values()].filter((record) => {
    if (record.deleted) return false;
    if (recordExpired(record)) return false;
    if (query.mount && record.path.split("/")[1] !== query.mount.replace(/^\/+/, "")) return false;
    if (query.path && !record.path.startsWith(query.path)) return false;
    if (query.tag && !record.tags.includes(query.tag)) return false;
    if (query.url && !record.provenance.url?.includes(query.url)) return false;
    if (query.trust && record.provenance.trust !== query.trust) return false;
    const created = Date.parse(record.created);
    if (query.since && created < query.since) return false;
    if (query.until && created > query.until) return false;
    return true;
  });
  records.sort((a, b) => b.created.localeCompare(a.created));
  return records.slice(0, Math.min(Math.max(query.limit ?? MAX_LIST_RESULTS, 1), MAX_LIST_RESULTS));
}
async function readFileRecord(store, conversationId, inputPath, version, offset = 0, length = MAX_READ_CHARS) {
  const path = normalizePath(inputPath);
  const all = await events(store, conversationId);
  const allVersions = historyFor(all, path).map((event) => event.record);
  const head = allVersions[allVersions.length - 1];
  const record = version === void 0 ? head && !head.deleted && !recordExpired(head) ? head : void 0 : allVersions.find((item) => item.version === version && !recordExpired(item));
  if (!record) throw new FileSystemError(`No document found at ${path}${version === void 0 ? "" : ` version ${version}`}.`);
  const start = Math.max(0, Math.min(offset, record.body.length));
  const chunk = record.body.slice(start, start + Math.min(Math.max(length, 1), MAX_READ_CHARS));
  const next = start + chunk.length;
  return { record, chunk, nextOffset: next < record.body.length ? next : null };
}
async function listFileVersions(store, conversationId, inputPath) {
  const path = normalizePath(inputPath);
  return historyFor(await events(store, conversationId), path).map((event) => event.record);
}
async function writeFileRecord(store, conversationId, input) {
  const path = normalizePath(input.path);
  pathAllowedByActor(path, input.actor, Boolean(input.internal));
  validateBody(path, input.body);
  const all = await events(store, conversationId);
  const versions = historyFor(all, path);
  const current = latestFor(versions);
  const currentVersion = current?.deleted ? current.version : current?.version ?? 0;
  if (input.expectedVersion !== currentVersion) {
    return {
      conflict: {
        current,
        diff: unifiedDiff(current?.body ?? "", input.body, currentVersion, currentVersion + 1)
      }
    };
  }
  const created = (/* @__PURE__ */ new Date()).toISOString();
  const record = {
    id: randomUUID(),
    path,
    created,
    version: currentVersion + 1,
    ...current ? { supersedes: current.id } : {},
    format: formatForPath(path),
    body: input.body,
    provenance: {
      source: input.source,
      trust: input.internal && input.actor === "system" && input.copyTrust ? input.copyTrust : trustFor(input.actor),
      createdAt: created,
      ...input.tab ? { tab: input.tab } : {},
      ...input.url ? { url: input.url } : {},
      ...input.toolCall ? { toolCall: input.toolCall } : {}
    },
    tags: [...new Set((input.tags ?? []).map((tag) => tag.trim().slice(0, 40)).filter(Boolean))].slice(0, 20),
    ...input.expiresAt ? { expiresAt: input.expiresAt } : {},
    ...input.metadata ? { metadata: input.metadata } : {},
    ...input.deleted ? { deleted: true } : {}
  };
  await appendEvent(store, conversationId, { kind: "version", record, createdAt: Date.now() });
  const refreshed = await events(store, conversationId);
  const refreshedVersions = historyFor(refreshed, path);
  const winner = latestFor(refreshedVersions);
  const sameVersion = refreshedVersions.filter((event) => event.record?.version === record.version);
  if (sameVersion.length > 1 && winner?.id !== record.id) {
    return {
      conflict: {
        current: winner,
        diff: unifiedDiff(winner?.body ?? "", record.body, winner?.version ?? 0, record.version)
      }
    };
  }
  return { record };
}
async function diffFileRecords(store, conversationId, inputPath, fromVersion, toVersion) {
  const path = normalizePath(inputPath);
  const all = await events(store, conversationId);
  const versions = historyFor(all, path).map((event) => event.record);
  const from = versions.find((record) => record.version === fromVersion);
  const to = versions.find((record) => record.version === toVersion);
  if (!from || !to) throw new FileSystemError(`Both versions must exist for ${path}.`);
  return unifiedDiff(from.body, to.body, from.version, to.version);
}
async function appendFileRecord(store, conversationId, path, lines, expectedVersion, actor, source, options = {}) {
  const versions = await listFileVersions(store, conversationId, path);
  const current = versions[versions.length - 1];
  const body = (current?.deleted ? "" : current?.body ?? "") + (current?.body && !current.body.endsWith("\n") ? "\n" : "") + lines;
  return writeFileRecord(store, conversationId, {
    path,
    body,
    expectedVersion,
    actor,
    source,
    tags: current?.tags,
    url: current?.provenance.url,
    tab: current?.provenance.tab,
    expiresAt: options.expiresAt ?? current?.expiresAt,
    metadata: options.metadata ?? current?.metadata
  });
}
async function requestFilePromotion(store, conversationId, input) {
  const source = await readFileRecord(store, conversationId, input.path);
  if (source.record.provenance.trust !== "untrusted-web") {
    throw new FileSystemError("Only untrusted-web records require promotion; trusted documents can be edited directly.");
  }
  const targetPath = normalizePath(input.targetPath);
  if (targetPath.split("/")[1] !== "session" && targetPath.split("/")[1] !== "artifacts") {
    throw new FileSystemError("Promotions may only create durable /session records or downloadable /artifacts.");
  }
  validateBody(targetPath, input.proposedBody);
  const all = await events(store, conversationId);
  const targetHead = latestFor(historyFor(all, targetPath));
  const request = {
    id: randomUUID(),
    sourcePath: source.record.path,
    sourceVersion: source.record.version,
    targetPath,
    targetVersion: targetHead?.version ?? 0,
    reason: input.reason.trim().slice(0, 500),
    proposedBody: input.proposedBody,
    status: "pending",
    createdAt: Date.now()
  };
  await appendEvent(store, conversationId, { kind: "promotion_request", request, createdAt: request.createdAt });
  return request;
}
async function listPromotionRequests(store, conversationId) {
  const all = await events(store, conversationId);
  const decisions = /* @__PURE__ */ new Map();
  for (const event of all) {
    if (event.kind === "promotion_decision" && event.requestId && event.status) decisions.set(event.requestId, event.status);
  }
  return all.filter((event) => event.kind === "promotion_request" && event.request).map((event) => ({ ...event.request, status: decisions.get(event.request.id) ?? "pending" })).filter((request) => request.status === "pending").sort((a, b) => a.createdAt - b.createdAt);
}
async function decideFilePromotion(store, conversationId, requestId, approved, approvedBody) {
  const request = (await listPromotionRequests(store, conversationId)).find((item) => item.id === requestId);
  if (!request) throw new FileSystemError("That promotion request is no longer pending.");
  if (!approved) {
    await appendEvent(store, conversationId, {
      kind: "promotion_decision",
      requestId,
      status: "rejected",
      createdAt: Date.now()
    });
    return null;
  }
  const source = await readFileRecord(store, conversationId, request.sourcePath, request.sourceVersion);
  if (source.record.provenance.trust !== "untrusted-web") throw new FileSystemError("The source changed trust status; promotion was refused.");
  const body = approvedBody ?? request.proposedBody;
  validateBody(request.targetPath, body);
  const target = await readFileRecord(store, conversationId, request.targetPath).catch(() => null);
  if (target?.record.metadata?.requestId === request.id && target.record.body === body) {
    await appendEvent(store, conversationId, {
      kind: "promotion_decision",
      requestId,
      status: "approved",
      createdAt: Date.now()
    });
    return target.record;
  }
  const write = await writeFileRecord(store, conversationId, {
    path: request.targetPath,
    body,
    expectedVersion: request.targetVersion ?? target?.record.version ?? 0,
    actor: "user",
    source: "user_approved_transform",
    tags: ["user-approved"],
    metadata: { sourcePath: request.sourcePath, sourceVersion: request.sourceVersion, reason: request.reason, requestId: request.id },
    internal: true
  });
  if (!write.record) throw new FileSystemError(`The destination changed before approval was applied. ${write.conflict.diff}`);
  await appendEvent(store, conversationId, {
    kind: "promotion_decision",
    requestId,
    status: "approved",
    createdAt: Date.now()
  });
  return write.record;
}
async function snapshotPage(store, conversationId, input) {
  if (!/^https?:\/\//i.test(input.url)) throw new FileSystemError("Page snapshots require an http or https source URL.");
  const tab = input.tab.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "unknown";
  const slug = input.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "page";
  const path = `/pages/${tab}/${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}-${slug}.md`;
  const prefix = `# ${input.title.slice(0, 200)}

Source: ${input.url}

`;
  const all = await events(store, conversationId);
  const snapshots = [...currentRecords(all).values()].filter((record) => record.path.startsWith("/pages/") && !record.deleted).sort((a, b) => a.created.localeCompare(b.created));
  const evict = new Set(
    snapshots.filter((record) => record.path.startsWith(`/pages/${tab}/`)).slice(0, Math.max(0, snapshots.filter((record) => record.path.startsWith(`/pages/${tab}/`)).length - MAX_PAGE_SNAPSHOTS_PER_TAB + 1)).map((record) => record.path)
  );
  let remainingCount = snapshots.length - evict.size;
  for (const record of snapshots) {
    if (remainingCount < MAX_PAGE_SNAPSHOTS_TOTAL) break;
    if (evict.has(record.path)) continue;
    evict.add(record.path);
    remainingCount--;
  }
  for (const expiredPath of evict) await removeRecordVersions(store, conversationId, expiredPath);
  const write = await writeFileRecord(store, conversationId, {
    path,
    body: `${prefix}${truncateUtf8(input.text, MAX_DOCUMENT_BYTES - byteLength(prefix))}`,
    expectedVersion: 0,
    actor: "untrusted-web",
    source: "page_snapshot",
    tags: ["page-snapshot"],
    url: input.url.slice(0, 2e3),
    tab,
    toolCall: input.toolCall,
    expiresAt: Date.now() + PAGE_TTL_MS
  });
  if (!write.record) throw new FileSystemError(write.conflict.diff);
  return write.record;
}
async function writeJournal(store, conversationId, entry) {
  const id = randomUUID();
  const path = `/journal/${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}-${id.slice(0, 8)}.json`;
  const body = JSON.stringify(entry);
  const write = await writeFileRecord(store, conversationId, {
    path,
    body,
    expectedVersion: 0,
    actor: "system",
    source: "action_journal",
    tags: ["journal"],
    internal: true
  });
  if (!write.record) throw new FileSystemError(write.conflict.diff);
  return write.record;
}
async function finishJournal(store, conversationId, path, expectedVersion, entry) {
  const write = await writeFileRecord(store, conversationId, {
    path,
    body: JSON.stringify(entry),
    expectedVersion,
    actor: "system",
    source: "action_journal",
    tags: ["journal"],
    internal: true
  });
  if (!write.record) throw new FileSystemError(write.conflict.diff);
  return write.record;
}
async function removeRecordVersions(store, conversationId, path) {
  const all = await events(store, conversationId);
  const ids = historyFor(all, path).map((event) => event.messageId);
  await Promise.all(ids.map((messageId) => store.deleteMessage({ conversationId: bucket(conversationId), messageId })));
  return ids.length;
}
async function deleteFileRecord(store, conversationId, inputPath) {
  const path = normalizePath(inputPath);
  if (path.split("/")[1] === "journal" || path.split("/")[1] === "trash") {
    throw new FileSystemError("Journal entries and trash records are managed by retention and cannot be manually deleted.");
  }
  const current = await readFileRecord(store, conversationId, path);
  const trashPath = `/trash/${Date.now()}-${randomUUID().slice(0, 8)}.md`;
  const archived = await writeFileRecord(store, conversationId, {
    path: trashPath,
    body: current.record.body,
    expectedVersion: 0,
    actor: "system",
    source: "soft_delete",
    tags: ["trash", ...current.record.tags],
    expiresAt: Date.now() + TRASH_TTL_MS,
    metadata: {
      originalPath: path,
      originalVersion: current.record.version,
      originalTrust: current.record.provenance.trust,
      originalSource: current.record.provenance.source,
      ...current.record.provenance.url ? { originalUrl: current.record.provenance.url } : {},
      ...current.record.provenance.tab ? { originalTab: current.record.provenance.tab } : {}
    },
    internal: true,
    copyTrust: current.record.provenance.trust
  });
  if (!archived.record) throw new FileSystemError(archived.conflict.diff);
  const tombstone = await writeFileRecord(store, conversationId, {
    path,
    body: current.record.body,
    expectedVersion: current.record.version,
    actor: "system",
    source: "soft_delete",
    tags: current.record.tags,
    metadata: { deleted: true, trashPath },
    internal: true,
    deleted: true
  });
  if (!tombstone.record) throw new FileSystemError(tombstone.conflict.diff);
  return tombstone.record;
}
async function restoreFileRecord(store, conversationId, trashPath) {
  const archived = await readFileRecord(store, conversationId, trashPath);
  if (archived.record.path.split("/")[1] !== "trash") throw new FileSystemError("Restore requires a document from /trash.");
  const originalPath = archived.record.metadata?.originalPath;
  const originalTrust = archived.record.metadata?.originalTrust;
  if (typeof originalPath !== "string" || !["user", "system", "assistant", "untrusted-web"].includes(String(originalTrust))) {
    throw new FileSystemError("Trash metadata is incomplete; the record cannot be restored safely.");
  }
  const path = normalizePath(originalPath);
  if (path.split("/")[1] === "journal" || path.split("/")[1] === "trash") {
    throw new FileSystemError("Journal and trash records cannot be restored to writable paths.");
  }
  const all = await events(store, conversationId);
  const head = latestFor(historyFor(all, path));
  const restored = await writeFileRecord(store, conversationId, {
    path,
    body: archived.record.body,
    expectedVersion: head?.version ?? 0,
    actor: "system",
    source: "trash_restore",
    tags: archived.record.tags.filter((tag) => tag !== "trash"),
    metadata: { restoredFrom: trashPath },
    internal: true,
    copyTrust: originalTrust === "user" || originalTrust === "assistant" || originalTrust === "system" || originalTrust === "untrusted-web" ? originalTrust : "system"
  });
  if (!restored.record) throw new FileSystemError(`The destination changed before restore. ${restored.conflict.diff}`);
  return restored.record;
}
async function garbageCollect(store, conversationId, now = Date.now()) {
  const all = await events(store, conversationId);
  const current = currentRecords(all);
  const expiredPaths = /* @__PURE__ */ new Set();
  const expiredTrashPaths = /* @__PURE__ */ new Set();
  for (const record of current.values()) {
    if (record.deleted) continue;
    const mount = record.path.split("/")[1];
    const expired = recordExpired(record, now);
    if (expired) expiredPaths.add(record.path);
    if (expired && mount === "trash") expiredTrashPaths.add(record.path);
  }
  for (const path of expiredTrashPaths) {
    const trashRecord = current.get(path);
    const originalPath = trashRecord?.metadata?.originalPath;
    const original = typeof originalPath === "string" ? current.get(originalPath) : void 0;
    if (original?.deleted && original.metadata?.trashPath === path) expiredPaths.add(original.path);
  }
  let recordsRemoved = 0;
  for (const path of expiredPaths) recordsRemoved += await removeRecordVersions(store, conversationId, path);
  return { recordsRemoved };
}
async function expireScratchTask(store, conversationId, task) {
  const all = await events(store, conversationId);
  const current = [...currentRecords(all).values()].filter(
    (record) => record.path.startsWith("/scratch/") && !record.deleted && record.metadata?.task === task
  );
  let expired = 0;
  for (const record of current) {
    const write = await writeFileRecord(store, conversationId, {
      path: record.path,
      body: record.body,
      expectedVersion: record.version,
      actor: "system",
      source: "scratch_task_end",
      tags: record.tags,
      expiresAt: Date.now() + SCRATCH_TTL_MS,
      metadata: { ...record.metadata, taskEnded: true },
      internal: true
    });
    if (!write.record) throw new FileSystemError(`Scratch document ${record.path} changed while the task ended. ${write.conflict.diff}`);
    expired++;
  }
  return expired;
}
async function writeSessionDocuments(store, conversationId, session, expectedVersions) {
  const docs = [
    ["/session/task.md", session.task ? `# Current task

${session.task}` : ""],
    ["/session/steps.json", JSON.stringify(session.steps, null, 2)],
    ["/session/notes.json", JSON.stringify(session.notes, null, 2)],
    ["/session/open_questions.json", JSON.stringify(session.openQuestions, null, 2)],
    ["/session/pages.json", JSON.stringify(session.pages, null, 2)]
  ];
  const all = await events(store, conversationId);
  const prepared = docs.map(([path, body]) => {
    const head = latestFor(historyFor(all, path));
    const currentVersion = head?.version ?? 0;
    const expectedVersion = expectedVersions ? expectedVersions[path] ?? 0 : currentVersion;
    if (expectedVersion !== currentVersion) {
      throw new FileSystemError(`Session record ${path} changed while you were working (expected v${expectedVersion}, found v${currentVersion}). Reload session state before retrying.`);
    }
    return { path, body, head, expectedVersion };
  });
  const writtenVersions = {};
  for (const { path, body, head, expectedVersion } of prepared) {
    if (head && !head.deleted && !recordExpired(head) && head.body === body) {
      writtenVersions[path] = head.version;
      continue;
    }
    const result = await writeFileRecord(store, conversationId, {
      path,
      body,
      expectedVersion,
      actor: "assistant",
      source: "session_update",
      tags: ["session"],
      internal: true
    });
    if (!result.record) throw new FileSystemError(`Session record ${path} changed concurrently. ${result.conflict.diff}`);
    writtenVersions[path] = result.record.version;
  }
  return writtenVersions;
}
async function readSessionDocuments(store, conversationId) {
  const paths = [
    "/session/task.md",
    "/session/steps.json",
    "/session/notes.json",
    "/session/open_questions.json",
    "/session/pages.json"
  ];
  const all = await events(store, conversationId);
  const heads = paths.map((path) => latestFor(historyFor(all, path)));
  const [task, steps, notes, openQuestions, pages] = heads.map(
    (record) => record && !record.deleted && !recordExpired(record) ? { record } : null
  );
  if (![task, steps, notes, openQuestions, pages].some(Boolean)) return null;
  const parse = (record, fallback) => {
    if (!record) return fallback;
    try {
      return JSON.parse(record.record.body);
    } catch {
      return fallback;
    }
  };
  const legacyNotes = parse(notes, []);
  return {
    state: {
      task: task?.record.body.replace(/^# Current task\s*/, "").trim() ?? "",
      steps: parse(steps, []),
      notes: Array.isArray(legacyNotes) ? legacyNotes : [],
      openQuestions: parse(openQuestions, []),
      pages: parse(pages, []),
      updatedAt: Math.max(task?.record.provenance.createdAt ? Date.parse(task.record.provenance.createdAt) : 0, ...[steps, notes, openQuestions, pages].map((item) => item?.record.provenance.createdAt ? Date.parse(item.record.provenance.createdAt) : 0))
    },
    versions: Object.fromEntries(paths.map((path, index) => [path, heads[index]?.version ?? 0]))
  };
}
async function clearSessionDocuments(store, conversationId) {
  for (const path of ["/session/task.md", "/session/steps.json", "/session/notes.json", "/session/open_questions.json", "/session/pages.json"]) {
    const current = await readFileRecord(store, conversationId, path).catch(() => null);
    if (!current) continue;
    await writeFileRecord(store, conversationId, {
      path,
      body: path.endsWith(".json") ? "[]" : "",
      expectedVersion: current.record.version,
      actor: "system",
      source: "session_clear",
      tags: ["session"],
      metadata: { cleared: true },
      internal: true,
      deleted: true
    });
  }
}
async function clearSessionStore(store, conversationId) {
  const intent = await writeJournal(store, conversationId, {
    action: "session_clear",
    phase: "intent",
    at: (/* @__PURE__ */ new Date()).toISOString()
  });
  try {
    await clearSessionDocuments(store, conversationId);
    await store.state.delete("devon_session");
    await finishJournal(store, conversationId, intent.path, intent.version, {
      action: "session_clear",
      phase: "result",
      status: "success",
      whatChanged: "Session records were cleared.",
      at: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    try {
      await finishJournal(store, conversationId, intent.path, intent.version, {
        action: "session_clear",
        phase: "result",
        status: "error",
        result: error instanceof Error ? error.message : String(error),
        at: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch {
    }
    throw error;
  }
}
async function storeInboxUploads(store, conversationId, files) {
  for (const file of files) {
    const baseName = file.path.split("/").filter(Boolean).join("-").replace(/[^A-Za-z0-9._-]/g, "_").slice(-120) || file.name.replace(/[^A-Za-z0-9._-]/g, "_");
    const supported = /\.(md|json|csv|tsv)$/i.test(baseName);
    const path = `/inbox/${baseName}${supported ? "" : ".json"}`;
    const existing = await readFileRecord(store, conversationId, path).catch(() => null);
    const body = supported && byteLength(file.text) <= MAX_DOCUMENT_BYTES ? file.text : JSON.stringify({ attachment: true, name: file.name, path: file.path, mimeType: file.mimeType, size: file.size, note: "Opaque attachment metadata only; binary content is not stored." }, null, 2);
    if (existing?.record.body === body) continue;
    const head = await listFileVersions(store, conversationId, path);
    const currentVersion = head[head.length - 1]?.version ?? 0;
    const intent = await writeJournal(store, conversationId, {
      action: "inbox_upload",
      phase: "intent",
      path,
      name: file.name,
      size: file.size,
      at: (/* @__PURE__ */ new Date()).toISOString()
    });
    try {
      const write = await writeFileRecord(store, conversationId, {
        path,
        body,
        expectedVersion: currentVersion,
        actor: "user",
        source: "user_upload",
        tags: ["inbox", "upload"],
        metadata: { originalName: file.name, originalPath: file.path, mimeType: file.mimeType, size: file.size, opaqueAttachment: !supported || byteLength(file.text) > MAX_DOCUMENT_BYTES },
        internal: true
      });
      if (!write.record) throw new FileSystemError(`Inbox upload ${file.name} conflicted with another version. ${write.conflict.diff}`);
      await finishJournal(store, conversationId, intent.path, intent.version, {
        action: "inbox_upload",
        phase: "result",
        status: "success",
        whatChanged: { path: write.record.path, version: write.record.version, opaqueAttachment: write.record.metadata?.opaqueAttachment ?? false },
        at: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      try {
        await finishJournal(store, conversationId, intent.path, intent.version, {
          action: "inbox_upload",
          phase: "result",
          status: "error",
          result: error instanceof Error ? error.message : String(error),
          at: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch {
      }
      throw error;
    }
  }
}
function renderFileRecord(record) {
  const quote = (value) => JSON.stringify(value);
  const tags = record.tags.map(quote).join(", ");
  return [
    "---",
    `id: ${quote(record.id)}`,
    `path: ${quote(record.path)}`,
    `created: ${quote(record.created)}`,
    `version: ${record.version}`,
    `supersedes: ${quote(record.supersedes ?? "")}`,
    `format: ${record.format}`,
    `provenance:`,
    `  source: ${quote(record.provenance.source)}`,
    `  trust: ${record.provenance.trust}`,
    `  created_at: ${quote(record.provenance.createdAt)}`,
    ...record.provenance.tab ? [`  tab: ${quote(record.provenance.tab)}`] : [],
    ...record.provenance.url ? [`  url: ${quote(record.provenance.url)}`] : [],
    ...record.provenance.toolCall ? [`  tool_call: ${quote(record.provenance.toolCall)}`] : [],
    `tags: [${tags}]`,
    ...record.expiresAt ? [`expires_at: ${quote(new Date(record.expiresAt).toISOString())}`] : [],
    "---",
    record.body
  ].join("\n");
}

export {
  FileSystemError,
  listFileRecords,
  readFileRecord,
  listFileVersions,
  writeFileRecord,
  diffFileRecords,
  appendFileRecord,
  requestFilePromotion,
  listPromotionRequests,
  decideFilePromotion,
  snapshotPage,
  writeJournal,
  finishJournal,
  deleteFileRecord,
  restoreFileRecord,
  garbageCollect,
  expireScratchTask,
  writeSessionDocuments,
  readSessionDocuments,
  clearSessionStore,
  storeInboxUploads,
  renderFileRecord
};
