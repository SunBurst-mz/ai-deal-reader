"use strict";
// Vercel serverless: bundled sample texts (kept in sync with samples/*.txt).
const SAMPLES = [
  {
    "id": "sample1",
    "label": "样例 1 · 信息完整",
    "text": "XX云推出新人福利活动，注册即可免费领取100元云服务代金券和3个月会员体验。\n参加门槛：仅限年满18周岁、完成实名认证的新注册用户，每个账号限领一次。\n领取步骤：打开活动页面，点击立即领取，登录账号后代金券自动发放到账户余额中。\n活动截止时间为2026年12月31日23:59，逾期未领取视为放弃。\n本活动无需绑卡，不会开通自动续费，可随时在设置中取消会员体验。"
  },
  {
    "id": "sample2",
    "label": "样例 2 · 没写截止时间",
    "text": "学习平台推出老用户回馈活动，老用户登录即可领取50元课程优惠券和一节免费公开课。\n参加门槛：仅限注册满6个月的老用户，且账号需完成手机号验证。\n领取步骤：进入我的优惠券页面，点击领取按钮，优惠券会直接放入卡包，下单时自动抵扣。\n本活动无需绑卡，不涉及自动续费，领取后请在卡包中查看使用规则。"
  },
  {
    "id": "sample3",
    "label": "样例 3 · 需绑卡／自动续费",
    "text": "流媒体会员推出7天免费试用活动，试用期间可观看全部付费剧集并领取一张20元续费抵扣券。\n参加门槛：仅限从未订阅过该会员的新用户，需要完成手机号注册。\n领取步骤：打开会员开通页，选择7天免费试用，确认开通后即可立即开始观看。\n活动截止时间为2026年12月20日24:00，名额有限，先到先得。\n开通试用必须绑卡，试用结束后将自动续费，每月自动从绑定的银行卡扣费29元，可在试用期内随时取消自动续费。"
  }  ,
  {
    "id": "sample4",
    "label": "Sample 4 · English post",
    "text": "Get 3 months free Pro plus $20 in credits when you join this week.\nEligibility: new users only, and student verification is required, one per account.\nTo claim, click the Claim button, sign up, and activate your workspace.\nThis offer ends December 31, 2026, so redeem it before the deadline.\nA credit card is required and the plan auto-renews at $20/month unless you cancel anytime before renewal."
  }
];
module.exports = (req, res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.status(200).json({ samples: SAMPLES });
};
