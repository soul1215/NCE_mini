/**
 * 鉴权模块：基于微信 openID 的真实登录态
 *
 * 流程：
 *  1. wx.login() 拿到临时 code
 *  2. code 发给自建后端，后端用 AppSecret 换取真实 openID 并签发令牌
 *  3. 前端只保存令牌与脱敏 openID；AppSecret / 完整 openID 都不落前端
 *  4. 进入受保护页面时用 verify 校验令牌有效性
 */
const api = require('./api.js');
const store = require('./store.js');

const TOKEN_KEY = 'nce_auth_token';

function getToken() {
  return store.getValue(TOKEN_KEY, '') || '';
}

function setToken(token) {
  store.setValue(TOKEN_KEY, token);
}

function clearToken() {
  store.setValue(TOKEN_KEY, '');
}

/** 是否处于已登录（仅需本地令牌判断，快速） */
function isLoggedIn() {
  return !!getToken();
}

/** 执行一次微信一键登录，成功写入令牌与用户资料 */
function signIn(profile) {
  return new Promise((resolve, reject) => {
    wx.login({
      success(loginRes) {
        const code = loginRes && loginRes.code;
        if (!code) {
          reject(new Error('微信登录失败，请重试'));
          return;
        }
        api.login(code)
          .then((data) => {
            if (!data || !data.token) {
              reject(new Error('服务端未返回有效登录态'));
              return;
            }
            setToken(data.token);
            const extra = profile || {};
            store.setUser({
              openidMask: data.openidMask || '',
              nickName: extra.nickName || '',
              avatarUrl: extra.avatarUrl || '',
              loginAt: Date.now(),
            });
            resolve(data);
          })
          .catch(reject);
      },
      fail() {
        reject(new Error('微信登录失败，请检查网络后重试'));
      },
    });
  });
}

/** 校验服务端登录态是否有效；令牌失效时清理本地登录态 */
function verify() {
  const token = getToken();
  if (!token) {
    return Promise.resolve(false);
  }
  return api.verify(token)
    .then(() => true)
    .catch(() => {
      // 无法区分网络问题与令牌失效时，保守处理：清掉本地登录态，让用户重新登录。
      clearToken();
      store.clearUser();
      return false;
    });
}

/** 退出登录：清除令牌与用户资料 */
function signOut() {
  clearToken();
  store.clearUser();
}

module.exports = { getToken, setToken, clearToken, isLoggedIn, signIn, verify, signOut };
