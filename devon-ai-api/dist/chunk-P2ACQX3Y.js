import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);

// agents/_redact.ts
var BASE64_IMAGE_REGEX = /"base64Image"\s*:\s*"[A-Za-z0-9+/=]{100,}"/g;
var IMAGE_PLACEHOLDER = "[screenshot image saved to client]";
function redactBase64InText(text, placeholder = IMAGE_PLACEHOLDER) {
  if (!text.includes("base64Image")) return text;
  return text.replace(BASE64_IMAGE_REGEX, `"base64Image":"${placeholder}"`);
}
function redactBase64Deep(value, placeholder = IMAGE_PLACEHOLDER) {
  if (typeof value === "string") {
    return redactBase64InText(value, placeholder);
  }
  if (Array.isArray(value)) {
    return value.map((v) => redactBase64Deep(v, placeholder));
  }
  if (value !== null && typeof value === "object") {
    const obj = value;
    const result = {};
    for (const [key, val] of Object.entries(obj)) {
      if (key === "base64Image" && typeof val === "string" && val.length > 100) {
        result[key] = placeholder;
      } else {
        result[key] = redactBase64Deep(val, placeholder);
      }
    }
    return result;
  }
  return value;
}

export {
  redactBase64InText,
  redactBase64Deep
};
