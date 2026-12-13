/**
 * 后端接口封装
 *
 * API_BASE：后端站点根地址（末尾不要带斜杠）。
 * 当前按自有域名 mleo.site 推断为 api.mleo.site，与资源站 nce/85 并列。
 * 若你的实际部署域名不同，只改下面这一行即可。
 * 要求：HTTPS，且已在微信公众平台配置为 request 合法域名。
 */
const API_BASE = 'https://api.mleo.site';

function isConfigured() {
  return /^https:\/\/\S+$/.test(API_BASE);
}

function request(action, data) {
  return new Promise((resolve, reject) => {
    if (!isConfigured()) {
      reject(new Error('尚未配置服务器地址，请在 utils/api.js 填写 API_BASE'));
      return;
    }
    wx.request({
      url: API_BASE + '/index.php',
      method: 'POST',
      header: { 'content-type': 'application/json' },
      timeout: 15000,
      data: Object.assign({ action }, data || {}),
      success(res) {
        const body = res.data;
        if (res.statusCode !== 200 || !body || typeof body !== 'object') {
          reject(new Error('服务暂时不可用，请稍后重试'));
          return;
        }
        if (body.code === 0) {
          resolve(body.data || {});
          return;
        }
        reject(new Error(body.msg || '请求失败，请重试'));
      },
      fail() {
        reject(new Error('网络连接失败，请检查网络后重试'));
      },
    });
  });
}

function login(code) {
  return request('login', { code });
}

function verify(token) {
  return request('verify', { token });
}

module.exports = { API_BASE, isConfigured, login, verify };
