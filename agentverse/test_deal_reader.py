"""Parity tests for the Python port, mirroring test/run-tests.js.

Run from the project root: python3 agentverse/test_deal_reader.py
No network, no API key needed.
"""

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from deal_reader import FIELDS, analyze_locally, format_reply  # noqa: E402

SAMPLES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "samples")
failures = 0


def read_sample(name):
    with open(os.path.join(SAMPLES, name), encoding="utf-8") as f:
        return f.read()


def check(name, conditions):
    global failures
    failed = [label for label, ok in conditions if not ok]
    if failed:
        failures += 1
        print(f"FAIL {name} ({'; '.join(failed)})")
    else:
        print(f"PASS {name}")


def present_count(r):
    return sum(1 for key, _ in FIELDS if r[key]["value"] != "未说明")


def quotes_are_substrings(r, original):
    return all(r[key]["quote"] == "" or r[key]["quote"] in original
               for key, _ in FIELDS)


text1 = read_sample("sample1.txt")
r1 = analyze_locally(text1)
check("sample1", [
    ("most fields present", present_count(r1) >= 4),
    ("quotes are substrings", quotes_are_substrings(r1, text1)),
    ("deadline present", r1["deadline"]["value"] != "未说明"),
    ("no false card warning", "⚠️" not in format_reply(text1)),
])

text2 = read_sample("sample2.txt")
r2 = analyze_locally(text2)
check("sample2", [
    ("deadline is 未说明", r2["deadline"]["value"] == "未说明"),
    ("deadline quote empty", r2["deadline"]["quote"] == ""),
    ("quotes are substrings", quotes_are_substrings(r2, text2)),
])

text3 = read_sample("sample3.txt")
r3 = analyze_locally(text3)
check("sample3", [
    ("cardRenewal present", r3["cardRenewal"]["value"] != "未说明"),
    ("cardRenewal quote mentions 绑卡/自动续费/续费",
     bool(re.search(r"绑卡|自动续费|续费", r3["cardRenewal"]["quote"]))),
    ("quotes are substrings", quotes_are_substrings(r3, text3)),
    ("card warning shown", "⚠️" in format_reply(text3)),
])

for name, text in [("empty", ""), ("whitespace", "  \n  ")]:
    r = analyze_locally(text)
    check(name, [
        ("all fields 未说明",
         all(r[key]["value"] == "未说明" for key, _ in FIELDS)),
        ("all quotes empty", all(r[key]["quote"] == "" for key, _ in FIELDS)),
        ("reply asks for the post", "粘贴" in format_reply(text)),
    ])

check("sample1-quotes-verbatim", [
    ("every quote is a substring of sample1", quotes_are_substrings(r1, text1)),
    ("at least one quote present",
     any(r1[key]["quote"] for key, _ in FIELDS)),
])

if failures:
    print(f"FAILED: {failures} test(s) did not pass")
    sys.exit(1)
print("All samples passed")
