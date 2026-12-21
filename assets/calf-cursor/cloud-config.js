/* WorkBuddy 云服务公开配置（publicConfig，可随前端发布，不含任何密钥）
 * 来源：workbuddy_cloud_service 为应用「金融工程智能体」开通云服务后返回的 publicConfig。
 * 当前大模型访问模式为 anonymous（允许所有访客免登录调用），每次调用消耗应用所有者的账号额度。
 * 仅用于初始化 @tencent-ai/workbuddy-cloud-sdk 客户端；不要向其中加入其它凭据。
 */
window.FINANCE_CLOUD_CONFIG = {
  endpoint: 'https://finance-engineering-agent.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_VCzS3M6Kc4aYtX53RnOYny_40T6KWNaduYqSPqY65OzG5qHE3z7ksHK',
  // 云端回答字数上限（按字符计，含标点与换行；仅写入提示词，要求模型在上限内写完完整回答，前端不截取）
  maxAnswerChars: 300,
  // 单次请求的 max_tokens：需同时容纳模型的隐藏思考 token（reasoning_content）与回答正文。
  // auto 会路由到 hy4-flash-free 等推理模型，思考约 300–1000 tokens，预算过小会导致空回复或回答被截短。
  maxOutputTokens: 2400
};
