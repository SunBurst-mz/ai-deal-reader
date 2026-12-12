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

if (failures > 0) {
  console.log(`FAILED: ${failures} test(s) did not pass`);
  process.exit(1);
}
console.log("All samples passed");
