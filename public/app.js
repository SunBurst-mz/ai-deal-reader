"use strict";

const MAX_LENGTH = 20000;

const FIELD_META = [
  ["benefits", "活动福利", "🎁"],
  ["eligibility", "参加门槛", "🔑"],
  ["steps", "领取步骤", "🧭"],
  ["deadline", "截止时间", "⏰"],
  ["cardRenewal", "绑卡／续费条件", "💳"],
];

// Phrases that mean the text explicitly says NO card binding / NO renewal.
// Those are reassurance, not risk, so they must not trigger the warning.
const NO_RISK_RE = /无需绑卡|不需要绑卡|不用绑卡|无须绑卡|不会.*续费|不涉及.*续费|不会开通.*续费|无自动续费|不.*自动续费|no card required|no credit card|does not auto-?renew|won't auto-?renew/i;
const RISK_RE = /绑卡|绑定银行卡|绑定信用卡|自动续费|自动扣费|续费|扣费|credit card|card (is )?required|auto-?renew|charged/i;

const inputEl = document.getElementById("input");
const buttonEl = document.getElementById("analyze");
const clearEl = document.getElementById("clear");
const copyEl = document.getElementById("copy");
const exportEl = document.getElementById("export");
const calendarEl = document.getElementById("calendar");
const calendarPickEl = document.getElementById("calendar-pick");
const calendarDateEl = document.getElementById("calendar-date");
const calendarNoteEl = document.getElementById("calendar-note");
const statusEl = document.getElementById("status");
const countEl = document.getElementById("char-count");
const resultsEl = document.getElementById("results");
const emptyEl = document.getElementById("empty-state");
const modeEl = document.getElementById("mode");
const summaryEl = document.getElementById("summary");
const riskEl = document.getElementById("risk-banner");
const fieldsEl = document.getElementById("fields");
const sampleWrap = document.getElementById("sample-buttons");
const spinnerEl = buttonEl.querySelector(".btn-spinner");
const btnTextEl = buttonEl.querySelector(".btn-text");

let lastResults = null;
let lastMode = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function isMissing(item) {
  return !item || !item.value || item.value === "未说明";
}

function hasCardRisk(results) {
  const item = results && results.cardRenewal;
  if (isMissing(item)) return false;
  const text = `${item.value} ${item.quote || ""}`;
  if (NO_RISK_RE.test(text)) return false;
  return RISK_RE.test(text);
}

function updateCount() {
  const len = inputEl.value.length;
  countEl.textContent = `${len} / ${MAX_LENGTH} 字`;
  countEl.classList.toggle("over", len > MAX_LENGTH);
}
inputEl.addEventListener("input", updateCount);
updateCount();

function setLoading(loading) {
  buttonEl.disabled = loading;
  buttonEl.setAttribute("aria-busy", loading ? "true" : "false");
  spinnerEl.hidden = !loading;
  btnTextEl.textContent = loading ? "分析中…" : "分析";
}

function render(results, mode) {
  lastResults = results;
  lastMode = mode;
  fieldsEl.textContent = "";
  summaryEl.textContent = "";
  riskEl.textContent = "";

  let present = 0;
  for (const [key, label, icon] of FIELD_META) {
    const item = results[key] || { value: "未说明", quote: "" };
    const missing = isMissing(item);
    if (!missing) present += 1;

    const card = el("article", "field" + (missing ? " is-missing" : ""));
    if (key === "cardRenewal" && hasCardRisk(results)) card.classList.add("is-risk");
    card.appendChild(el("h3", null, `${icon} ${label}`));
    card.appendChild(el("p", "value", missing ? "未说明" : item.value));
    if (!missing && item.quote) {
      const quote = el("blockquote", "quote");
      quote.appendChild(el("span", "quote-label", "原文摘录："));
      quote.appendChild(document.createTextNode(item.quote));
      card.appendChild(quote);
    }
    fieldsEl.appendChild(card);
  }

  // Summary strip — derived only from the returned fields, no extra call.
  const missingCount = FIELD_META.length - present;
  summaryEl.appendChild(el("span", "chip", `已识别 ${present} 项`));
  summaryEl.appendChild(el("span", "chip", `未说明 ${missingCount} 项`));
  const risk = hasCardRisk(results);
  summaryEl.appendChild(
    el("span", "chip " + (risk ? "risk" : "safe"), risk ? "⚠️ 有绑卡／续费风险" : "未发现绑卡／续费风险")
  );

  // Risk / notice banners — also derived only from the returned fields.
  if (risk) {
    riskEl.appendChild(
      el("div", "banner warn", "⚠️ 注意：原文涉及绑卡 / 自动续费，请看清试用结束后的扣费和取消方式，再决定是否开通。")
    );
  }
  if (isMissing(results.deadline)) {
    riskEl.appendChild(
      el("div", "banner note", "ℹ️ 截止时间未说明，请回原文或官方活动页确认活动是否还在有效期内。")
    );
  }

  updateCalendarAction(results);

  modeEl.textContent =
    mode === "demo"
      ? "当前为演示模式（未配置 API Key，使用本地规则摘录，结果仅供本地测试）"
      : "已使用模型分析（每次分析只调用一次模型）";
  modeEl.className = "mode" + (mode === "demo" ? "" : " model");
  emptyEl.hidden = true;
  resultsEl.hidden = false;
}

// Calendar reminder: only dates explicitly written in the source.
// If there is card/renewal risk but no explicit date, ask the user to
// pick their cancel date rather than guessing from "7天试用" etc.
let calendarEvents = [];
function updateCalendarAction(results) {
  calendarEvents = window.DealCalendar ? DealCalendar.buildReminderEvents(results) : [];
  calendarDateEl.value = "";
  const hasCancelDate = calendarEvents.some((ev) => ev.kind === "cancel");
  if (calendarEvents.length > 0) {
    calendarEl.hidden = false;
    calendarEl.disabled = false;
    // Deadline is written but the cancel date is not: still offer the
    // picker so the cancel reminder (the one people forget) is covered.
    calendarPickEl.hidden = !(hasCardRisk(results) && !hasCancelDate);
    calendarNoteEl.textContent =
      "📅 原文写明了日期（" +
      calendarEvents.map((ev) => ev.matched).join("、") +
      "），点「加入日历提醒」下载 .ics，导入日历后会提前 1 天和 1 小时提醒你。" +
      (calendarPickEl.hidden ? "" : "取消日期原文没写，可在下面选一个，一并生成取消提醒。");
  } else if (hasCardRisk(results)) {
    calendarEl.hidden = false;
    calendarEl.disabled = true;
    calendarPickEl.hidden = false;
    calendarNoteEl.textContent =
      "⚠️ 有绑卡／自动续费，但原文没写具体取消日期。选一个你打算取消的日期，就能生成日历提醒。";
  } else {
    calendarEl.hidden = true;
    calendarPickEl.hidden = true;
    calendarNoteEl.textContent = "";
  }
}

calendarDateEl.addEventListener("change", () => {
  calendarEl.disabled = calendarEvents.length === 0 && !calendarDateEl.value;
});

calendarEl.addEventListener("click", () => {
  let events = calendarEvents.slice();
  if (calendarDateEl.value && !calendarPickEl.hidden) {
    const [y, mo, d] = calendarDateEl.value.split("-").map(Number);
    events.push({
      kind: "cancel",
      date: new Date(y, mo - 1, d, 9, 0, 0, 0),
      matched: calendarDateEl.value + "（你选的取消日）",
      quote: lastResults && lastResults.cardRenewal ? lastResults.cardRenewal.quote : "",
    });
  }
  if (events.length === 0 || !window.DealCalendar) return;
  const ics = DealCalendar.buildIcs(events, resultsToText());
  const blob = new Blob([ics], { type: "text/calendar; charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ai-deal-reminder.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  statusEl.textContent = "日历提醒文件已下载，打开它导入你的日历即可。";
});

function resultsToText() {
  if (!lastResults) return "";
  const lines = ["AI 优惠帖速读 — 分析结果", ""];
  for (const [key, label] of FIELD_META) {
    const item = lastResults[key] || { value: "未说明", quote: "" };
    lines.push("【" + label + "】" + (item.value || "未说明"));
    if (item.quote) lines.push(`原文摘录：${item.quote}`);
    lines.push("");
  }
  lines.push(lastMode === "demo" ? "（演示模式：本地规则摘录）" : "（模型分析：每次分析只调用一次模型）");
  return lines.join("\n");
}

function resultsToMarkdown() {
  if (!lastResults) return "";
  const lines = ["# AI 优惠帖速读 — 分析结果", ""];
  for (const [key, label, icon] of FIELD_META) {
    const item = lastResults[key] || { value: "未说明", quote: "" };
    lines.push(`## ${icon} ${label}`, "", item.value || "未说明", "");
    if (item.quote) lines.push(`> 原文摘录：${item.quote}`, "");
  }
  lines.push("---", lastMode === "demo" ? "_演示模式：本地规则摘录_" : "_模型分析：每次分析只调用一次模型_");
  return lines.join("\n");
}

buttonEl.addEventListener("click", async () => {
  const text = inputEl.value.trim();
  if (!text) {
    statusEl.textContent = "请先粘贴活动原文，内容不能为空。";
    inputEl.focus();
    return;
  }
  if (inputEl.value.length > MAX_LENGTH) {
    statusEl.textContent = `原文过长，最多 ${MAX_LENGTH} 字，请删减后再试。`;
    return;
  }
  setLoading(true);
  statusEl.textContent = "";
  try {
    const resp = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    let data = null;
    try {
      data = await resp.json();
    } catch {
      throw new Error("服务器返回异常，请稍后再试");
    }
    if (!resp.ok) throw new Error((data && data.error) || "分析失败，请稍后再试");
    render(data.results, data.mode);
    statusEl.textContent = "";
  } catch (err) {
    statusEl.textContent = `分析失败：${err.message}`;
  } finally {
    setLoading(false);
  }
});

clearEl.addEventListener("click", () => {
  inputEl.value = "";
  updateCount();
  statusEl.textContent = "";
  lastResults = null;
  calendarEvents = [];
  calendarNoteEl.textContent = "";
  resultsEl.hidden = true;
  emptyEl.hidden = false;
  inputEl.focus();
});

copyEl.addEventListener("click", async () => {
  const text = resultsToText();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    statusEl.textContent = "结果已复制，可以粘贴到任何地方。";
  } catch {
    const tmp = document.createElement("textarea");
    tmp.value = text;
    document.body.appendChild(tmp);
    tmp.select();
    try {
      document.execCommand("copy");
      statusEl.textContent = "结果已复制，可以粘贴到任何地方。";
    } catch {
      statusEl.textContent = "复制失败，请手动选中结果复制。";
    }
    tmp.remove();
  }
});

exportEl.addEventListener("click", () => {
  const md = resultsToMarkdown();
  if (!md) return;
  const blob = new Blob([md], { type: "text/markdown; charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ai-deal-summary.md";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

// Load the bundled samples as one-click fillers (auxiliary; core flow stays
// paste + analyze).
(async () => {
  try {
    const resp = await fetch("/api/samples");
    if (!resp.ok) return;
    const data = await resp.json();
    for (const sample of data.samples || []) {
      const btn = el("button", "sample-btn", sample.label);
      btn.type = "button";
      btn.addEventListener("click", () => {
        inputEl.value = sample.text;
        updateCount();
        statusEl.textContent = "";
        inputEl.focus();
      });
      sampleWrap.appendChild(btn);
    }
  } catch {
    // Samples are a convenience only — failing to load them changes nothing.
  }
})();
