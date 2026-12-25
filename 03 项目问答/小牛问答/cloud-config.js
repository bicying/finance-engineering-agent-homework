/* WorkBuddy 云服务公开配置（publicConfig，可随前端发布，不含任何密钥）
 * 来源：workbuddy_cloud_service 为应用「金融工程智能体」开通云服务后返回的 publicConfig。
 * 当前大模型访问模式为 anonymous（允许所有访客免登录调用），每次调用消耗应用所有者的账号额度。
 * 仅用于初始化 @tencent-ai/workbuddy-cloud-sdk 客户端；不要向其中加入其它凭据。
 */
window.FINANCE_CLOUD_CONFIG = {
  endpoint: 'https://finance-engineering-agent.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_VCzS3M6Kc4aYtX53RnOYny_40T6KWNaduYqSPqY65OzG5qHE3z7ksHK',
};
