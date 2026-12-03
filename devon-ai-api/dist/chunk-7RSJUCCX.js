import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);

// agents/_logger.ts
function createLogger(tag) {
  return {
    log(...args) {
      console.log(`[${tag}][${(/* @__PURE__ */ new Date()).toISOString()}]`, ...args);
    },
    error(...args) {
      console.error(`[${tag}][${(/* @__PURE__ */ new Date()).toISOString()}]`, ...args);
    }
  };
}

export {
  createLogger
};
