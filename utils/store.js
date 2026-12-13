/**
 * 本地偏好与学习进度存储
 */

function getValue(key, fallback) {
  try {
    const value = wx.getStorageSync(key);
    if (value === '' || value === null || value === undefined) return fallback;
    return value;
  } catch (error) {
    return fallback;
  }
}

function setValue(key, value) {
  try {
    wx.setStorageSync(key, value);
  } catch (error) {
    // 存储不可用时静默降级，不影响播放
  }
}

function progressKey(bookKey, unitIndex) {
  return 'nce_progress_' + bookKey + '_' + unitIndex;
}

function getProgress(bookKey, unitIndex) {
  const value = Number(getValue(progressKey(bookKey, unitIndex), 0));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function saveProgress(bookKey, unitIndex, time) {
  if (!bookKey || unitIndex < 0 || !Number.isFinite(time) || time < 0) return;
  setValue(progressKey(bookKey, unitIndex), time);
}

const USER_KEY = 'nce_user_profile';

function getUser() {
  const value = getValue(USER_KEY, null);
  if (!value || typeof value !== 'object') return null;
  // 兼容旧版本地头像昵称资料，以及新版本 openID 登录资料
  if (!value.nickName && !value.avatarUrl && !value.openidMask) return null;
  return value;
}

function setUser(profile) {
  if (!profile || typeof profile !== 'object') return;
  setValue(USER_KEY, {
    openidMask: profile.openidMask || '',
    nickName: profile.nickName || '',
    avatarUrl: profile.avatarUrl || '',
    loginAt: profile.loginAt || Date.now(),
  });
}

function clearUser() {
  setValue(USER_KEY, null);
}

module.exports = { getValue, setValue, getProgress, saveProgress, getUser, setUser, clearUser };
