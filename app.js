// 打包工具注入的统计模块：applicationId 为占位符，对点读功能无作用。
// 调试期间先禁用，避免其阻塞启动；需要统计时取消注释并填入真实 applicationId。
// try {
//   require('@tencent-ai/workbuddy-analytics').init({ applicationId: '__WORKBUDDY_APPLICATION_ID__' });
// } catch (_) {}

App({
  globalData: {
    appName: '新概念英语点读',
  },
});
