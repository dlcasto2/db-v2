import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import {
  redis
} from "./chunk-C4WWB2SW.js";

// lib/devon-ai/server/store.ts
var QUOTA_TTL_SECONDS = 2 * 24 * 60 * 60;
var MAILBOX_TTL_SECONDS = 15 * 60;
function ephemeralTtl(conversationId) {
  if (conversationId.startsWith("dq-")) return QUOTA_TTL_SECONDS;
  if (conversationId.startsWith("dt-")) return MAILBOX_TTL_SECONDS;
  return null;
}
function msgsKey(conversationId) {
  return `devon:conv:${conversationId}:msgs`;
}
function orderKey(conversationId) {
  return `devon:conv:${conversationId}:order`;
}
function metaKey(conversationId) {
  return `devon:conv:${conversationId}:meta`;
}
function stateKey(conversationId, key) {
  return `devon:conv:${conversationId}:state:${key}`;
}
function userConvsKey(userId) {
  return `devon:user:${userId}:convs`;
}
function exclusive(score) {
  return `(${score}`;
}
function createAiStore(boundConversationId) {
  return {
    async appendMessage(input) {
      const r = redis();
      const messageId = input.messageId || crypto.randomUUID();
      if (!r) return messageId;
      const createdAt = Date.now();
      const stored = {
        messageId,
        role: input.role,
        content: input.content,
        createdAt,
        ...input.metadata ? { metadata: input.metadata } : {},
        ...input.userId ? { userId: input.userId } : {}
      };
      const mKey = msgsKey(input.conversationId);
      const oKey = orderKey(input.conversationId);
      await Promise.all([
        r.hset(mKey, { [messageId]: JSON.stringify(stored) }),
        r.zadd(oKey, { score: createdAt, member: messageId })
      ]);
      const ttl = ephemeralTtl(input.conversationId);
      if (ttl) await Promise.all([r.expire(mKey, ttl), r.expire(oKey, ttl)]);
      else if (input.userId) {
        await r.zadd(userConvsKey(input.userId), { score: createdAt, member: input.conversationId });
        await r.hset(metaKey(input.conversationId), {
          userId: input.userId,
          createdAt: String(await r.hget(metaKey(input.conversationId), "createdAt") || createdAt)
        });
      }
      return messageId;
    },
    async getMessages(input) {
      const r = redis();
      if (!r) return [];
      const oKey = orderKey(input.conversationId);
      const limit = Math.min(Math.max(input.limit ?? 50, 1), 500);
      const ids = input.order === "asc" ? await r.zrange(oKey, 0, limit - 1) : await r.zrange(oKey, 0, limit - 1, { rev: true });
      if (!ids.length) return [];
      const raw = await r.hmget(msgsKey(input.conversationId), ...ids);
      const out = [];
      for (const id of ids) {
        const json = raw?.[id];
        if (!json) continue;
        try {
          const msg = JSON.parse(json);
          if (input.userId && msg.userId && msg.userId !== input.userId) continue;
          out.push(msg);
        } catch {
        }
      }
      return out;
    },
    async deleteMessage(input) {
      const r = redis();
      if (!r) return;
      await Promise.all([
        r.hdel(msgsKey(input.conversationId), input.messageId),
        r.zrem(orderKey(input.conversationId), input.messageId)
      ]);
    },
    async clearMessages(input) {
      const r = redis();
      if (!r) return;
      await Promise.all([r.del(msgsKey(input.conversationId)), r.del(orderKey(input.conversationId))]);
    },
    async deleteConversation(input) {
      const r = redis();
      if (!r) return;
      const owner = input.userId || await r.hget(metaKey(input.conversationId), "userId") || void 0;
      await Promise.all([
        r.del(msgsKey(input.conversationId)),
        r.del(orderKey(input.conversationId)),
        r.del(metaKey(input.conversationId)),
        owner ? r.zrem(userConvsKey(owner), input.conversationId) : Promise.resolve()
      ]);
    },
    async listConversations(input) {
      const r = redis();
      if (!r) return { items: [] };
      const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
      const key = userConvsKey(input.userId);
      const desc = input.order !== "asc";
      const afterScore = input.after ? Number(input.after) : void 0;
      const beforeScore = input.before ? Number(input.before) : void 0;
      let ids;
      if (desc) {
        const max = beforeScore !== void 0 ? exclusive(beforeScore) : "+inf";
        const min = afterScore !== void 0 ? exclusive(afterScore) : "-inf";
        ids = await r.zrange(key, max, min, { byScore: true, rev: true, offset: 0, count: limit + 1 });
      } else {
        const min = afterScore !== void 0 ? exclusive(afterScore) : "-inf";
        const max = beforeScore !== void 0 ? exclusive(beforeScore) : "+inf";
        ids = await r.zrange(key, min, max, { byScore: true, offset: 0, count: limit + 1 });
      }
      const hasMore = ids.length > limit;
      const page = hasMore ? ids.slice(0, limit) : ids;
      if (!page.length) return { items: [] };
      const scores = await Promise.all(page.map((id) => r.zscore(key, id)));
      const metas = await Promise.all(page.map((id) => r.hgetall(metaKey(id))));
      const items = await Promise.all(
        page.map(async (id, i) => {
          const firstIds = await r.zrange(orderKey(id), 0, 0);
          let firstUserMessage;
          if (firstIds[0]) {
            const json = await r.hget(msgsKey(id), firstIds[0]);
            if (json) {
              try {
                const msg = JSON.parse(json);
                if (msg.role === "user" && typeof msg.content === "string") firstUserMessage = msg.content;
              } catch {
              }
            }
          }
          const meta = metas[i];
          return {
            id,
            lastMessageAt: Number(scores[i]) || void 0,
            createdAt: meta?.createdAt ? Number(meta.createdAt) : void 0,
            userId: meta?.userId || input.userId,
            firstUserMessage
          };
        })
      );
      return {
        items,
        nextCursor: hasMore ? String(scores[scores.length - 1]) : void 0
      };
    },
    state: {
      async get(key) {
        const r = redis();
        if (!r) return null;
        const value = await r.get(stateKey(boundConversationId, key));
        return value ?? null;
      },
      async set(key, value) {
        const r = redis();
        if (!r) return;
        await r.set(stateKey(boundConversationId, key), value);
      },
      async delete(key) {
        const r = redis();
        if (!r) return;
        await r.del(stateKey(boundConversationId, key));
      }
    }
  };
}

export {
  createAiStore
};
