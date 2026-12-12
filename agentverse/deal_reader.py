"""Deal Post Reader — self-contained extractor for an Agentverse hosted agent.

Prepared 2026-12-11, before the Merry Shipmas sprint and before the Fetch.ai
brief unlocks (2026-12-12 11:00 Beijing time). This is prior work and must be
disclosed as such on submission, like the web draft.

This module is a faithful Python port of lib/extract.js: deterministic,
zero-dependency, never invents information. A field with no matching sentence
in the original text returns value "未说明" with an empty quote; every quote
is a single sentence taken verbatim from the input.

Deliberately NOT included yet (waits for the Dec 12 brief + Mason's track
decision): Agent Chat Protocol wiring, Agentverse registration, any account,
API key, or seed phrase. When wiring it up as a hosted agent, paste this file
into the Agentverse editor and add the chat-protocol handler per the official
docs cited in FETCHAI-PREP.md; hosted agents must not call agent.run().
"""

import re

FIELDS = [
    ("benefits", "活动福利"),
    ("eligibility", "参加门槛"),
    ("steps", "领取步骤"),
    ("deadline", "截止时间"),
    ("cardRenewal", "绑卡／续费条件"),
]

# Weighted keyword patterns per field, identical to lib/extract.js.
# Higher score wins; ties go to the earliest sentence.
_PATTERNS = {
    "benefits": [
        (r"福利", 3), (r"免费领取", 3), (r"赠送", 3), (r"立减", 3),
        (r"返现", 3), (r"红包", 2), (r"代金券", 2), (r"优惠券", 2),
        (r"抵扣券", 2), (r"折扣", 2), (r"买一送一", 3),
        (r"0\s?元(购|领|体验)?", 2), (r"免费试用", 2), (r"免费", 1),
        (r"领取", 1), (r"额度", 2), (r"体验", 1),
    ],
    "eligibility": [
        (r"参加门槛", 4), (r"门槛", 3), (r"仅限", 3), (r"限新客", 3),
        (r"实名认证", 2), (r"学生认证", 2), (r"注册满", 2),
        (r"需要完成", 2), (r"从未订阅", 2), (r"新注册用户", 2),
        (r"首单", 2), (r"邀请码", 2), (r"新用户", 1), (r"老用户", 1),
        (r"每个账号限领", 2), (r"手机号验证", 1),
    ],
    "steps": [
        (r"领取步骤", 4), (r"步骤", 3), (r"点击", 2), (r"领取按钮", 2),
        (r"填写(信息|资料|表单)?", 1), (r"提交申请", 2), (r"复制口令", 2),
        (r"下载\s?App", 1), (r"打开", 1), (r"进入", 1), (r"选择", 1),
        (r"确认开通", 1),
    ],
    "deadline": [
        (r"截止时间", 4), (r"截止", 4), (r"有效期至", 3), (r"报名至", 3),
        (r"即日起至", 3), (r"结束时间", 3), (r"活动期间", 2),
        (r"活动至", 2), (r"逾期", 1),
    ],
    "cardRenewal": [
        (r"绑卡", 4), (r"绑定银行卡", 4), (r"绑定信用卡", 4),
        (r"绑定.*支付", 3), (r"自动续费", 4), (r"无需绑卡", 4),
        (r"续费", 2), (r"扣费", 2), (r"到期后(将|会)?按月", 2),
        (r"试用结束后", 1), (r"取消.*续费", 2),
    ],
}

_COMPILED = {
    key: [(re.compile(pat, re.IGNORECASE), weight) for pat, weight in pats]
    for key, pats in _PATTERNS.items()
}

_SENTENCE_RE = re.compile(r"[^。！？；;.!?\n]+[。！？；;.!?]?")


def split_sentences(text):
    """Split on sentence-ending punctuation and line breaks.

    Sentences are only trimmed (never re-spaced), so every returned sentence
    stays a verbatim substring of the original text.
    """
    raw = _SENTENCE_RE.findall(str(text or ""))
    return [s.strip() for s in raw if s.strip()]


def _pick_best(sentences, patterns):
    best, best_score = None, 0
    for sentence in sentences:
        score = sum(w for rx, w in patterns if rx.search(sentence))
        if score > best_score:
            best, best_score = sentence, score
    return best


def analyze_locally(text):
    """Return {field_key: {"value": ..., "quote": ...}} for every field."""
    sentences = split_sentences(text)
    result = {}
    for key, _label in FIELDS:
        sentence = _pick_best(sentences, _COMPILED[key])
        if sentence:
            result[key] = {"value": sentence, "quote": sentence}
        else:
            result[key] = {"value": "未说明", "quote": ""}
    return result


def format_reply(text):
    """Render the structured read-out an ASI:One user would receive."""
    if not str(text or "").strip():
        return ("把优惠/活动帖的原文粘贴给我，我会逐项拆出活动福利、参加门槛、"
                "领取步骤、截止时间和绑卡／续费条件，每项附原文引句；"
                "原文没写的我会标「未说明」，不会替你猜。")
    result = analyze_locally(text)
    lines = ["优惠帖速读（每项均附原文，原文未写明的标「未说明」）：", ""]
    for key, label in FIELDS:
        value = result[key]["value"]
        lines.append(f"- {label}：{value}")
    card = result["cardRenewal"]["quote"]
    if card and "无需绑卡" not in card and re.search(r"绑卡|自动续费", card):
        lines += ["", "⚠️ 注意：原文提到绑卡／自动续费，开通前先确认取消方式。"]
    return "\n".join(lines)
