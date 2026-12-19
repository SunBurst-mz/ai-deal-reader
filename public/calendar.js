"use strict";

// One-click calendar reminder (.ics), built only from dates explicitly
// written in the extracted fields. No date in the source = no guessed
// date here; the UI asks the user to pick one instead.
// Works in the browser (window.DealCalendar) and in Node tests.

(function (global) {
  const MONTHS = {
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
    july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
    jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7,
    sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
  };

  function makeDate(year, month, day, hour, minute) {
    year = Number(year); month = Number(month); day = Number(day);
    hour = hour == null ? 9 : Number(hour);
    minute = minute == null ? 0 : Number(minute);
    if (!(year >= 2000 && year <= 2100)) return null;
    if (hour === 24 && minute === 0) { hour = 23; minute = 59; }
    if (hour > 23 || minute > 59) return null;
    const d = new Date(year, month, day, hour, minute, 0, 0);
    // Reject overflow dates like Feb 31 rolling into March.
    if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) return null;
    return d;
  }

  // Find explicit calendar dates in text. Relative phrases ("7天试用",
  // "cancel within 30 days") are deliberately NOT parsed: without a
  // known start date they would be a guess.
  function parseExplicitDates(text) {
    const src = String(text || "");
    const found = [];
    const seen = new Set();
    function add(date, matched, hasTime) {
      if (!date) return;
      const key = date.getTime() + "|" + matched;
      if (seen.has(key)) return;
      seen.add(key);
      found.push({ date, matched, hasTime: !!hasTime });
    }
    let m;
    // 2026年12月31日 23:59 / 2026年12月31日
    const reCn = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日(?:\s*(\d{1,2})[:：](\d{2}))?/g;
    while ((m = reCn.exec(src))) add(makeDate(m[1], m[2] - 1, m[3], m[4], m[5]), m[0], m[4] != null);
    // 2026-12-31 / 2026/12/31 (optional time)
    const reIso = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/g;
    while ((m = reIso.exec(src))) add(makeDate(m[1], m[2] - 1, m[3], m[4], m[5]), m[0], m[4] != null);
    // December 31, 2026 / Dec 31 2026
    const reEn1 = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi;
    while ((m = reEn1.exec(src))) add(makeDate(m[3], MONTHS[m[1].toLowerCase()], m[2]), m[0], false);
    // 31 December 2026
    const reEn2 = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\.?,?\s+(\d{4})\b/gi;
    while ((m = reEn2.exec(src))) add(makeDate(m[3], MONTHS[m[2].toLowerCase()], m[1]), m[0], false);
    return found.sort((a, b) => a.date - b.date);
  }

  function fieldText(item) {
    if (!item || !item.value || item.value === "未说明") return "";
    return item.quote || item.value;
  }

  // Events from the 5-field result: deadline dates, plus any explicit
  // date in the card/renewal field (treated as cancel/renewal date).
  function buildReminderEvents(results) {
    const events = [];
    for (const hit of parseExplicitDates(fieldText(results && results.deadline))) {
      events.push({ kind: "deadline", date: hit.date, matched: hit.matched, quote: fieldText(results.deadline) });
    }
    for (const hit of parseExplicitDates(fieldText(results && results.cardRenewal))) {
      events.push({ kind: "cancel", date: hit.date, matched: hit.matched, quote: fieldText(results.cardRenewal) });
    }
    // Same instant twice: keep the cancel one, it is the actionable one.
    const byTime = new Map();
    for (const ev of events) {
      const prev = byTime.get(ev.date.getTime());
      if (!prev || (prev.kind !== "cancel" && ev.kind === "cancel")) byTime.set(ev.date.getTime(), ev);
    }
    return [...byTime.values()].sort((a, b) => a.date - b.date);
  }

  function pad(n) { return String(n).padStart(2, "0"); }
  function icsUtc(d) {
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) +
      "T" + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + "Z";
  }
  function escapeIcs(text) {
    return String(text || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;")
      .replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  }
  // Fold long lines at 73 chars (ICS limit is 75 octets; keep it simple
  // and safe for CJK by folding earlier).
  function fold(line) {
    if (line.length <= 60) return line;
    const parts = [];
    let rest = line;
    parts.push(rest.slice(0, 60)); rest = rest.slice(60);
    while (rest.length > 59) { parts.push(" " + rest.slice(0, 59)); rest = rest.slice(59); }
    if (rest) parts.push(" " + rest);
    return parts.join("\r\n");
  }

  function buildIcs(events, summaryText, now) {
    const stamp = icsUtc(now || new Date());
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AI Deal Reader//Reminder//CN", "CALSCALE:GREGORIAN"];
    events.forEach((ev, i) => {
      const end = new Date(ev.date.getTime() + 30 * 60 * 1000);
      const title = ev.kind === "cancel"
        ? "取消提醒：在自动续费/扣费前决定是否取消"
        : "活动截止提醒：优惠活动即将截止";
      const desc = [
        "由「AI 优惠帖速读」根据原文写明的日期生成（原文日期：" + ev.matched + "）。",
        ev.quote ? "原文摘录：" + ev.quote : "",
        summaryText || "",
        "请回原文或官方页面再次核对日期和取消方式。",
      ].filter(Boolean).join("\n");
      lines.push(
        "BEGIN:VEVENT",
        "UID:ai-deal-reader-" + ev.date.getTime() + "-" + i + "@ai-deal-reader",
        "DTSTAMP:" + stamp,
        "DTSTART:" + icsUtc(ev.date),
        "DTEND:" + icsUtc(end),
        "SUMMARY:" + escapeIcs(title),
        "DESCRIPTION:" + escapeIcs(desc),
        "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY",
        "DESCRIPTION:" + escapeIcs(title + "（提前1天）"), "END:VALARM",
        "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY",
        "DESCRIPTION:" + escapeIcs(title + "（提前1小时）"), "END:VALARM",
        "END:VEVENT"
      );
    });
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  const api = { parseExplicitDates, buildReminderEvents, buildIcs };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.DealCalendar = api;
})(typeof window !== "undefined" ? window : globalThis);
