"use strict";

// Deterministic local extractor — used for demo/offline mode and for tests.
// It never invents information: a field with no matching sentence in the
// original text returns { value: "未说明", quote: "" }.
// Every quote returned here is a single sentence taken verbatim from the
// input, so it is always a substring of the original text.

const FIELDS = [
  { key: "benefits", label: "活动福利" },
  { key: "eligibility", label: "参加门槛" },
  { key: "steps", label: "领取步骤" },
  { key: "deadline", label: "截止时间" },
  { key: "cardRenewal", label: "绑卡／续费条件" },
];

// Weighted keyword patterns per field. Higher score wins; ties go to the
// earliest sentence.
const PATTERNS = {
  benefits: [
    [/福利/, 3],
    [/免费领取/, 3],
    [/赠送/, 3],
    [/立减/, 3],
    [/返现/, 3],
    [/红包/, 2],
    [/代金券/, 2],
    [/优惠券/, 2],
    [/抵扣券/, 2],
    [/折扣/, 2],
    [/买一送一/, 3],
    [/0\s?元(购|领|体验)?/, 2],
    [/免费试用/, 2],
    [/免费/, 1],
    [/领取/, 1],
    [/额度/, 2],
    [/体验/, 1],
  ],
  eligibility: [
    [/参加门槛/, 4],
    [/门槛/, 3],
    [/仅限/, 3],
    [/限新客/, 3],
    [/实名认证/, 2],
    [/学生认证/, 2],
    [/注册满/, 2],
    [/需要完成/, 2],
    [/从未订阅/, 2],
    [/新注册用户/, 2],
    [/首单/, 2],
    [/邀请码/, 2],
    [/新用户/, 1],
    [/老用户/, 1],
    [/每个账号限领/, 2],
    [/手机号验证/, 1],
  ],
  steps: [
    [/领取步骤/, 4],
    [/步骤/, 3],
    [/点击/, 2],
    [/领取按钮/, 2],
    [/填写(信息|资料|表单)?/, 1],
    [/提交申请/, 2],
    [/复制口令/, 2],
    [/下载\s?App/i, 1],
    [/打开/, 1],
    [/进入/, 1],
    [/选择/, 1],
    [/确认开通/, 1],
  ],
  deadline: [
    [/截止时间/, 4],
    [/截止/, 4],
    [/有效期至/, 3],
    [/报名至/, 3],
    [/即日起至/, 3],
    [/结束时间/, 3],
    [/活动期间/, 2],
    [/活动至/, 2],
    [/逾期/, 1],
  ],
  cardRenewal: [
    [/绑卡/, 4],
    [/绑定银行卡/, 4],
    [/绑定信用卡/, 4],
    [/绑定.*支付/, 3],
    [/自动续费/, 4],
    [/无需绑卡/, 4],
    [/续费/, 2],
    [/扣费/, 2],
    [/到期后(将|会)?按月/, 2],
    [/试用结束后/, 1],
    [/取消.*续费/, 2],
  ],
};

function splitSentences(text) {
  // Split on sentence-ending punctuation and line breaks. Sentences are
  // only trimmed (never re-spaced), so every returned sentence stays a
  // verbatim substring of the original text.
  const raw = String(text || "").match(/[^。！？；;.!?\n]+[。！？；;.!?]?/g) || [];
  return raw.map((s) => s.trim()).filter((s) => s.length > 0);
}

function scoreSentence(sentence, patterns) {
  let score = 0;
  for (const [re, weight] of patterns) {
    if (re.test(sentence)) score += weight;
  }
  return score;
}

function pickBest(sentences, patterns) {
  let best = null;
  let bestScore = 0;
  for (const sentence of sentences) {
    const score = scoreSentence(sentence, patterns);
    if (score > bestScore) {
      bestScore = score;
      best = sentence;
    }
  }
  return best;
}

function analyzeLocally(text) {
  const sentences = splitSentences(text);
  const result = {};
  for (const field of FIELDS) {
    const sentence = pickBest(sentences, PATTERNS[field.key]);
    if (sentence) {
      result[field.key] = { value: sentence, quote: sentence };
    } else {
      result[field.key] = { value: "未说明", quote: "" };
    }
  }
  return result;
}

module.exports = { analyzeLocally, splitSentences, FIELDS };
