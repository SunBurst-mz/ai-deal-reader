"use strict";

// Vercel serverless version of POST /api/analyze (same behavior as server.js):
// one model call per request when OPENAI_API_KEY is set in the Vercel project
// environment, otherwise clearly-labelled local demo mode. No crawler, no
// login, no database. The API key never reaches the frontend.

const { analyzeLocally } = require("../lib/extract");
const { analyzeWithModel, MAX_TEXT_LENGTH } = require("../server");

module.exports = async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  let payload = req.body;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload || "{}");
    } catch {
      return res.status(400).json({ error: "请求体不是有效的 JSON，请刷新页面后重试" });
    }
  }
  const text =
    payload && typeof payload.text === "string" ? payload.text.trim() : "";
  if (!text) {
    return res.status(400).json({ error: "请先粘贴活动原文，内容不能为空" });
  }
  if (text.length > MAX_TEXT_LENGTH) {
    return res.status(400).json({
      error: `原文过长，最多 ${MAX_TEXT_LENGTH} 字（当前 ${text.length} 字），请删减后再试`,
    });
  }
  if (!process.env.OPENAI_API_KEY) {
    return res.status(200).json({ mode: "demo", results: analyzeLocally(text) });
  }
  try {
    const results = await analyzeWithModel(text);
    return res.status(200).json({ mode: "model", results });
  } catch (err) {
    return res.status(502).json({
      error: "模型调用失败，请稍后再试",
      detail: String((err && err.message) || err),
    });
  }
};
