import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);

// agents/_model.ts
var GATEWAY_DEFAULT_MODEL = "@makers/deepseek-v4-flash";
var ANTHROPIC_DEFAULT_MODEL = "claude-haiku-5-5";
function clean(value) {
  return (value ?? "").trim();
}
function hasAnthropicKey(env) {
  return Boolean(clean(env.ANTHROPIC_API_KEY));
}
function usesGateway(env) {
  if (hasAnthropicKey(env)) return false;
  return Boolean(clean(env.AI_GATEWAY_API_KEY) && clean(env.AI_GATEWAY_BASE_URL));
}
function modelConfigured(env) {
  return hasAnthropicKey(env) || usesGateway(env);
}
function fccConfigured(env) {
  return Boolean(clean(env.DEVON_FCC_BASE_URL));
}
function resolveFccModelName(env) {
  return clean(env.DEVON_FCC_MODEL) || resolveModelName(env);
}
function buildFccSdkEnv(env) {
  const out = {};
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith("DEVON_")) continue;
    out[key] = value;
  }
  out.ANTHROPIC_BASE_URL = clean(env.DEVON_FCC_BASE_URL);
  out.ANTHROPIC_API_KEY = clean(env.DEVON_FCC_API_KEY) || "free-claude-code";
  const model = resolveFccModelName(env);
  out.ANTHROPIC_SMALL_FAST_MODEL = clean(env.DEVON_FCC_SMALL_MODEL) || model;
  if (clean(env.ANTHROPIC_CUSTOM_HEADERS)) out.ANTHROPIC_CUSTOM_HEADERS = env.ANTHROPIC_CUSTOM_HEADERS;
  out.CLAUDE_CONFIG_DIR = "/tmp/claude-agent-sdk".slice(0);
  out.CLAUDE_CODE_TMPDIR = "/tmp".slice(0);
  return out;
}
function resolveModelName(env) {
  return clean(env.AI_GATEWAY_MODEL) || clean(env.CLAUDE_MODEL) || (usesGateway(env) ? GATEWAY_DEFAULT_MODEL : hasAnthropicKey(env) ? ANTHROPIC_DEFAULT_MODEL : GATEWAY_DEFAULT_MODEL);
}
function buildSdkEnv(env) {
  const out = {};
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith("DEVON_")) continue;
    out[key] = value;
  }
  if (usesGateway(env)) {
    out.ANTHROPIC_BASE_URL = clean(env.AI_GATEWAY_BASE_URL);
    out.ANTHROPIC_API_KEY = clean(env.AI_GATEWAY_API_KEY);
  } else if (hasAnthropicKey(env)) {
    out.ANTHROPIC_API_KEY = clean(env.ANTHROPIC_API_KEY);
    delete out.AI_GATEWAY_BASE_URL;
    delete out.ANTHROPIC_BASE_URL;
  }
  const model = resolveModelName(env);
  out.ANTHROPIC_SMALL_FAST_MODEL = clean(env.AI_GATEWAY_SMALL_MODEL) || clean(env.ANTHROPIC_SMALL_FAST_MODEL) || model;
  if (clean(env.ANTHROPIC_CUSTOM_HEADERS)) out.ANTHROPIC_CUSTOM_HEADERS = env.ANTHROPIC_CUSTOM_HEADERS;
  out.CLAUDE_CONFIG_DIR = "/tmp/claude-agent-sdk".slice(0);
  out.CLAUDE_CODE_TMPDIR = "/tmp".slice(0);
  return out;
}

export {
  modelConfigured,
  fccConfigured,
  resolveFccModelName,
  buildFccSdkEnv,
  resolveModelName,
  buildSdkEnv
};
