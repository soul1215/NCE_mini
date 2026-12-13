const auth = require('../../utils/auth.js');
const store = require('../../utils/store.js');
const api = require('../../utils/api.js');

const THEME_KEY = 'nce_theme';

Page({
  data: {
    avatarUrl: '',
    nickName: '',
    agreeTerms: false,
    theme: 'light',
    loggingIn: false,
    loginError: '',
    configured: true,
  },

  onLoad() {
    const configured = api.isConfigured();
    this.setData({ configured });

    // 已登录用户直接进入主页：本地有令牌则先做一次服务端校验
    if (auth.isLoggedIn()) {
      wx.showLoading({ title: '正在进入', mask: true });
      auth.verify().then((valid) => {
        wx.hideLoading();
        if (valid) {
          wx.reLaunch({ url: '/pages/index/index' });
        }
      });
      return;
    }
    const theme = store.getValue(THEME_KEY, 'light') === 'dark' ? 'dark' : 'light';
    this.setData({ theme });
  },

  onChooseAvatar(event) {
    const url = event.detail && event.detail.avatarUrl;
    if (!url) return;
    this.setData({ avatarUrl: url });
  },

  onNicknameInput(event) {
    const value = (event.detail && event.detail.value) || '';
    this.setData({ nickName: value });
  },

  onAgreeToggle() {
    this.setData({ agreeTerms: !this.data.agreeTerms });
  },

  onLogin() {
    if (this.data.loggingIn) return;
    if (!this.data.configured) {
      wx.showModal({
        title: '尚未配置服务器',
        content: '请先在 utils/api.js 填写 API_BASE（你的 HTTPS 服务器地址），并在服务端 config.php 填写 AppSecret 后，才能使用微信登录。',
        showCancel: false,
      });
      return;
    }
    if (!this.data.agreeTerms) {
      this.setData({ loginError: '请先阅读并同意《隐私说明》' });
      return;
    }

    this.setData({ loggingIn: true, loginError: '' });
    wx.showLoading({ title: '正在登录', mask: true });

    auth.signIn({
      nickName: this.data.nickName.trim(),
      avatarUrl: this.data.avatarUrl,
    })
      .then(() => {
        wx.hideLoading();
        this.setData({ loggingIn: false });
        wx.showToast({ title: '登录成功', icon: 'success' });
        setTimeout(() => {
          wx.reLaunch({ url: '/pages/index/index' });
        }, 500);
      })
      .catch((error) => {
        wx.hideLoading();
        this.setData({
          loggingIn: false,
          loginError: (error && error.message) || '登录失败，请重试',
        });
      });
  },

  onOpenPrivacy() {
    wx.showModal({
      title: '隐私说明',
      content: '本小程序使用微信官方登录能力识别你的身份（openID），登录凭证由你自己的服务器安全保存。头像、昵称为选填，仅用于本机个性化展示。我们不会收集或上传你的个人资料，你可以随时在课程列表中退出登录。',
      showCancel: false,
      confirmText: '我知道了',
    });
  },
});
