"use strict";

// Minimal server: Node.js built-in modules only, no npm dependencies.
// - Serves the static frontend in ./public
// - GET  /api/samples : returns the bundled sample texts (for 载入样例）
// - POST /api/analyze : one model call per request when OPENAI_API_KEY is set,
//   otherwise a clearly-labelled local demo mode (lib/extract.js).
// No crawler, no login, no database. The API key is read only here on the
// server from the environment and is never sent to the frontend.

const http = require("http");
const fs = require("fs");
const path = require("path");
const { analyzeLocally, FIELDS } = require("./lib/extract");

const PORT = Number(process.env.PORT || 3000);
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

// Input limits (documented in README): pasted text at most 20000 characters.
const MAX_TEXT_LENGTH = 20000;
// Raw JSON body cap: generous headroom over the text limit (JSON escaping
// and multibyte characters), anything beyond this is rejected with 413.
const MAX_BODY_BYTES = MAX_TEXT_LENGTH * 4 + 4096;
// Single model call timeout.
const MODEL_TIMEOUT_MS = 30000;

const PUBLIC_DIR = path.join(__dirname, "public");
const SAMPLES_DIR = path.join(__dirname, "samples");
const SAMPLES = [
  { id: "sample1", file: "sample1.txt", label: "样例 1 · 信息完整" },
  { id: "sample2", file: "sample2.txt", label: "样例 2 · 没写截止时间" },
  { id: "sample3", file: "sample3.txt", label: "样例 3 · 需绑卡／自动续费" },
  { id: "sample4", file: "sample4.txt", label: "Sample 4 · English post" },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'",
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    ...SECURITY_HEADERS,
  });
  res.end(body);
}

function serveStatic(req, res) {
  let urlPath = req.url.split("?")[0];
  if (urlPath === "/") urlPath = "/index.html";
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    res.writeHead(400, SECURITY_HEADERS);
    return res.end("Bad Request");
  }
  const filePath = path.join(PUBLIC_DIR, path.normalize(decoded));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, SECURITY_HEADERS);
    return res.end("Forbidden");
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, SECURITY_HEADERS);
      return res.end("Not Found");
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
      ...SECURITY_HEADERS,
    });
    res.end(data);
  });
}

function handleSamples(req, res) {
  const samples = [];
  for (const sample of SAMPLES) {
    let text = "";
    try {
      text = fs.readFileSync(path.join(SAMPLES_DIR, sample.file), "utf8").trim();
    } catch {
      return sendJson(res, 500, { error: "样例读取失败，请稍后再试" });
    }
    samples.push({ id: sample.id, label: sample.label, text });
  }
  return sendJson(res, 200, { samples });
}

// Validate model output against the original text: any field whose value is
// missing, or whose quote is not a verbatim substring of the original, is
// forced back to 未说明 with an empty quote. The model is never trusted to
// invent a quote.
function sanitizeModelResult(parsed, originalText) {
  const result = {};
  for (const field of FIELDS) {
    const item = parsed && parsed[field.key];
    const value = item && typeof item.value === "string" ? item.value.trim() : "";
    const quote = item && typeof item.quote === "string" ? item.quote.trim() : "";
    if (!value || value === "未说明" || !quote || !originalText.includes(quote)) {
      result[field.key] = { value: "未说明", quote: "" };
    } else {
      result[field.key] = { value, quote };
    }
  }
  return result;
}

function parseModelContent(content) {
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("model returned empty content");
  }
  const trimmed = content.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Tolerate a ```json fence or stray prose around the JSON object:
    // extract the outermost {...} block and try once more. This is local
    // parsing only — it never triggers another model call.
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("model returned non-JSON content");
  }
}

async function analyzeWithModel(text) {
  const system =
    "你是一个严格的信息摘录工具。只根据用户给出的活动原文摘录信息，绝不猜测、推断或补充原文没有写的内容。" +
    "对每个字段：如果原文没有写，value 必须设为「未说明」、quote 必须设为空字符串。" +
    "如果原文写了，quote 必须是原文中一字不差的连续原文片段（不得改写、不得拼接），value 是对该字段的简短概括。" +
    "只输出一个 JSON 对象，不要输出 Markdown 代码块、解释或任何其他文字。格式为：" +
    '{"benefits":{"value":"","quote":""},"eligibility":{"value":"","quote":""},' +
    '"steps":{"value":"","quote":""},"deadline":{"value":"","quote":""},' +
    '"cardRenewal":{"value":"","quote":""}}' +
    "字段含义：benefits=活动福利，eligibility=参加门槛，steps=领取步骤，deadline=截止时间，cardRenewal=绑卡／续费条件。";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
  let response;
  try {
    // Exactly ONE API call — no retries.
    response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        temperature: 0,
        messages: [
          { role: "system", content: system },
          { role: "user", content: text },
        ],
      }),
    });
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error(`模型调用超时（${MODEL_TIMEOUT_MS / 1000} 秒）`);
    }
    throw new Error("模型请求网络失败");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`model request failed: ${response.status}`);
  }
  const data = await response.json();
  const content =
    data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content
      : "";
  const parsed = parseModelContent(content);
  return sanitizeModelResult(parsed, text);
}

function handleAnalyze(req, res) {
  let body = "";
  let tooLarge = false;
  req.on("data", (chunk) => {
    body += chunk;
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) tooLarge = true;
  });
  req.on("error", () => {
    if (!res.headersSent) sendJson(res, 400, { error: "请求读取失败，请重试" });
  });
  req.on("end", async () => {
    if (tooLarge) {
      return sendJson(res, 413, {
        error: `原文过长，最多 ${MAX_TEXT_LENGTH} 字，请删减后再试`,
      });
    }
    let payload;
    try {
      payload = JSON.parse(body || "{}");
    } catch {
      return sendJson(res, 400, { error: "请求体不是有效的 JSON，请刷新页面后重试" });
    }
    const text = typeof payload.text === "string" ? payload.text.trim() : "";
    if (!text) return sendJson(res, 400, { error: "请先粘贴活动原文，内容不能为空" });
    if (text.length > MAX_TEXT_LENGTH) {
      return sendJson(res, 400, {
        error: `原文过长，最多 ${MAX_TEXT_LENGTH} 字（当前 ${text.length} 字），请删减后再试`,
      });
    }

    if (!OPENAI_API_KEY) {
      // Demo / offline mode: deterministic local extractor, no paid service.
      return sendJson(res, 200, { mode: "demo", results: analyzeLocally(text) });
    }

    try {
      const results = await analyzeWithModel(text);
      return sendJson(res, 200, { mode: "model", results });
    } catch (err) {
      // Graceful failure: JSON error for the frontend, server stays up.
      // Never leak the API key or upstream response bodies here.
      return sendJson(res, 502, {
        error: "模型调用失败，请稍后再试",
        detail: String((err && err.message) || err),
      });
    }
  });
}

const server = http.createServer((req, res) => {
  const route = req.url.split("?")[0];
  if (req.method === "POST" && route === "/api/analyze") {
    return handleAnalyze(req, res);
  }
  if (req.method === "GET" && route === "/api/samples") {
    return handleSamples(req, res);
  }
  if (req.method === "GET") return serveStatic(req, res);
  res.writeHead(405, SECURITY_HEADERS);
  res.end("Method Not Allowed");
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`AI 优惠帖速读 running at http://localhost:${PORT}`);
    console.log(
      OPENAI_API_KEY
        ? `Mode: model (${OPENAI_MODEL}), one call per analysis`
        : "Mode: demo (OPENAI_API_KEY not set, local extractor, no paid service)"
    );
  });
}

// Default export is the HTTP server itself so Vercel (which treats a root
// server.js as the function entry) can invoke it; helpers ride along as
// properties for api/analyze.js.
module.exports = server;
module.exports.sanitizeModelResult = sanitizeModelResult;
module.exports.parseModelContent = parseModelContent;
module.exports.MAX_TEXT_LENGTH = MAX_TEXT_LENGTH;
module.exports.analyzeWithModel = analyzeWithModel;
