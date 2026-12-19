"use strict";

// Tests for the local deterministic extractor (lib/extract.js).
// Run: node test/run-tests.js
// No network, no API key needed.

const fs = require("fs");
const path = require("path");
const { analyzeLocally, FIELDS } = require("../lib/extract");

const SAMPLES_DIR = path.join(__dirname, "..", "samples");

function readSample(name) {
  return fs.readFileSync(path.join(SAMPLES_DIR, name), "utf8");
}

function presentCount(results) {
  return FIELDS.filter((f) => results[f.key].value !== "未说明").length;
}

function quotesAreSubstrings(results, original) {
  return FIELDS.every((f) => {
    const q = results[f.key].quote;
    return q === "" || original.includes(q);
  });
}

let failures = 0;

function check(sampleName, conditions) {
  const failed = conditions.filter((c) => !c.ok).map((c) => c.name);
  if (failed.length === 0) {
    console.log(`PASS ${sampleName}`);
  } else {
    failures += 1;
    console.log(`FAIL ${sampleName} (${failed.join("; ")})`);
  }
}

// Sample 1: complete info — most/all fields present, quotes verbatim.
{
  const text = readSample("sample1.txt");
  const r = analyzeLocally(text);
  check("sample1", [
    { name: "most fields present", ok: presentCount(r) >= 4 },
    { name: "quotes are substrings", ok: quotesAreSubstrings(r, text) },
    { name: "deadline present", ok: r.deadline.value !== "未说明" },
  ]);
}

// Sample 2: no deadline stated — deadline must be 未说明 with empty quote.
{
  const text = readSample("sample2.txt");
  const r = analyzeLocally(text);
  check("sample2", [
    { name: "deadline is 未说明", ok: r.deadline.value === "未说明" },
    { name: "deadline quote empty", ok: r.deadline.quote === "" },
    { name: "quotes are substrings", ok: quotesAreSubstrings(r, text) },
  ]);
}

// Sample 3: card binding / auto-renewal required.
{
  const text = readSample("sample3.txt");
  const r = analyzeLocally(text);
  check("sample3", [
    { name: "cardRenewal present", ok: r.cardRenewal.value !== "未说明" },
    {
      name: "cardRenewal quote mentions 绑卡 or 自动续费/续费",
      ok: /绑卡|自动续费|续费/.test(r.cardRenewal.quote),
    },
    { name: "quotes are substrings", ok: quotesAreSubstrings(r, text) },
  ]);
}


// Sample 4: English promo post — demo extractor must handle English too,
// since the submission copy promises Chinese or English input.
{
  const text = readSample("sample4.txt");
  const r = analyzeLocally(text);
  check("sample4-english", [
    { name: "most fields present", ok: presentCount(r) >= 4 },
    { name: "deadline present", ok: r.deadline.value !== "未说明" },
    {
      name: "cardRenewal mentions card or auto-renew",
      ok: /credit card|auto-renews/i.test(r.cardRenewal.quote),
    },
    { name: "quotes are substrings", ok: quotesAreSubstrings(r, text) },
  ]);
}

// Real-offer phrasing (free first month, cancel-anytime subscription):
// eligibility must come from the 资格要求 line, not the 仅限首月 price line,
// and cardRenewal must surface the cancel-subscription line.
{
  const text =
    "限时优惠：免费试用 Plus 一个月。US$20 US$0 USD/月（仅限首月）。" +
    "设置便捷，计费清晰，还可随时取消订阅。须符合资格要求，并受防滥用规则约束。";
  const r = analyzeLocally(text);
  check("free-first-month-offer", [
    { name: "benefits present", ok: /免费试用/.test(r.benefits.quote) },
    { name: "eligibility is 资格要求 line", ok: /资格要求/.test(r.eligibility.quote) },
    { name: "cardRenewal is cancel line", ok: /取消订阅/.test(r.cardRenewal.quote) },
    { name: "deadline is 未说明", ok: r.deadline.value === "未说明" },
    { name: "quotes are substrings", ok: quotesAreSubstrings(r, text) },
  ]);
}

// Empty / whitespace-only input: every field must be 未说明 with empty quote.
{
  for (const [name, text] of [["empty", ""], ["whitespace", "  \n  "]]) {
    const r = analyzeLocally(text);
    check(name, [
      {
        name: "all fields 未说明",
        ok: FIELDS.every((f) => r[f.key].value === "未说明"),
      },
      {
        name: "all quotes empty",
        ok: FIELDS.every((f) => r[f.key].quote === ""),
      },
    ]);
  }
}

// Sample 1 quotes: every non-empty quote must appear verbatim in the source.
{
  const text = readSample("sample1.txt");
  const r = analyzeLocally(text);
  check("sample1-quotes-verbatim", [
    {
      name: "every quote is a substring of sample1",
      ok: FIELDS.every((f) => {
        const q = r[f.key].quote;
        return q === "" || text.includes(q);
      }),
    },
    {
      name: "at least one quote present",
      ok: FIELDS.some((f) => r[f.key].quote !== ""),
    },
  ]);
}

// Calendar reminder: explicit dates only, never guessed from durations.
{
  const { parseExplicitDates, buildReminderEvents, buildIcs } = require("../public/calendar");
  const cn = parseExplicitDates("活动截止时间为2026年12月31日23:59");
  const en = parseExplicitDates("This offer ends December 31, 2026");
  const none = parseExplicitDates("7天免费试用，可在试用期内随时取消");
  const bad = parseExplicitDates("2026年2月31日截止");
  const r3 = analyzeLocally(readSample("sample3.txt"));
  const events3 = buildReminderEvents(r3);
  const ics = buildIcs(events3, "summary", new Date(2026, 11, 17, 23, 0, 0));
  check("calendar-reminder", [
    { name: "cn date+time parsed", ok: cn.length === 1 && cn[0].date.getHours() === 23 && cn[0].date.getMinutes() === 59 },
    { name: "english date parsed", ok: en.length === 1 && en[0].date.getMonth() === 11 && en[0].date.getDate() === 31 },
    { name: "duration is not a date", ok: none.length === 0 },
    { name: "invalid date rejected", ok: bad.length === 0 },
    { name: "sample3 gives deadline event (24:00 -> 23:59)", ok: events3.length === 1 && events3[0].kind === "deadline" && events3[0].date.getHours() === 23 },
    { name: "ics has event + alarms", ok: /BEGIN:VEVENT/.test(ics) && /TRIGGER:-P1D/.test(ics) && /TRIGGER:-PT1H/.test(ics) && /END:VCALENDAR/.test(ics) },
  ]);
}

if (failures > 0) {
  console.log(`FAILED: ${failures} test(s) did not pass`);
  process.exit(1);
}
console.log("All samples passed");
