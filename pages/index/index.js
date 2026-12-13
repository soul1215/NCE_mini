const { BOOKS, CONFIG, fileUrl, GITHUB_BASE, FALLBACK_BASE } = require('../../utils/catalog.js');
const LOCAL = require('../../utils/localCatalog.js');
const LRC = require('../../utils/lrc.js');
const store = require('../../utils/store.js');
const auth = require('../../utils/auth.js');

const LOOP_ITEMS = CONFIG.LOOP_MODES.map((mode) => CONFIG.LOOP_LABELS[mode]);
const SPEED_ITEMS = CONFIG.SPEEDS.map((rate) => rate.toFixed(1) + 'x');
const TRANSLATION_ITEMS = CONFIG.TRANSLATION_MODES.map((mode) => CONFIG.TRANSLATION_LABELS[mode]);

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes + ':' + (rest < 10 ? '0' : '') + rest;
}

function normalize(mode, allowed, fallback) {
  return allowed.indexOf(mode) >= 0 ? mode : fallback;
}

Page({
  data: {
    theme: 'light',
    loginEnabled: CONFIG.LOGIN_ENABLED,
    userNickName: '',
    userAvatar: '',
    userInitial: '学',
    viewState: 'loading',
    errorText: '',
    books: BOOKS,
    bookIndex: 0,
    bookKey: CONFIG.DEFAULT_BOOK_KEY,
    bookOptions: BOOKS.map((book) => book.key.replace('NCE', '第').replace('(85)', '册·85版').replace(/^(第\d+)$/, '$1册')),
    bookName: '选择课本',
    bookLevel: '',
    coverUrl: '',
    units: [],
    unitOptions: [],
    unitIndex: 0,
    unitTitle: '选择课程',
    showUnitDrawer: false,
    lyrics: [],
    activeIndex: -1,
    activeLyricId: '',
    loopMode: 'default',
    loopLabel: CONFIG.LOOP_LABELS.default,
    translationMode: 'show',
    translationShort: CONFIG.TRANSLATION_SHORT.show,
    playbackRate: 1,
    speedText: '1.0x',
    speedOptions: SPEED_ITEMS,
    showSpeedSheet: false,
    isPlaying: false,
    isWaiting: false,
    playDisabled: true,
    currentTimeText: '0:00',
    durationText: '0:00',
    progressPercent: 0,
  },

  onLoad() {
    // 登录门禁：由 CONFIG.LOGIN_ENABLED 控制。
    // 关闭时直接放行（后端未部署阶段）；开启后必须有本地令牌且通过服务端校验。
    if (CONFIG.LOGIN_ENABLED) {
      if (!auth.isLoggedIn()) {
        wx.reLaunch({ url: '/pages/login/login' });
        return;
      }
      // 静默校验服务端令牌：失效则清除登录态并退回登录页
      auth.verify().then((valid) => {
        if (!valid) {
          wx.reLaunch({ url: '/pages/login/login' });
        }
      });
    }

    const user = store.getUser() || {};
    this.userProfile = user;
    this.setData({
      userNickName: user.nickName || user.openidMask || '学习者',
      userAvatar: user.avatarUrl || '',
      userInitial: (user.nickName || '学').charAt(0),
    });

    const savedBookKey = store.getValue(CONFIG.STORAGE_KEYS.BOOK, CONFIG.DEFAULT_BOOK_KEY);
    let bookIndex = BOOKS.findIndex((book) => book.key === savedBookKey);
    if (bookIndex < 0) bookIndex = 0;

    const loopMode = normalize(
      store.getValue(CONFIG.STORAGE_KEYS.LOOP, 'default'),
      CONFIG.LOOP_MODES,
      'default'
    );
    const savedRate = Number(store.getValue(CONFIG.STORAGE_KEYS.SPEED, 1));
    const playbackRate = normalize(savedRate, CONFIG.SPEEDS, 1);
    const translationMode = normalize(
      store.getValue(CONFIG.STORAGE_KEYS.TRANSLATION, 'show'),
      CONFIG.TRANSLATION_MODES,
      'show'
    );
    const theme = store.getValue(CONFIG.STORAGE_KEYS.THEME, 'light') === 'dark' ? 'dark' : 'light';

    this.lrcCache = {};
    this.ready = false;
    this.seeking = false;
    this.pendingSeek = 0;
    this.loadId = 0;
    this.lockedIndex = -1;
    this.followSentenceIndex = -1;
    this.followWaitIndex = -1;
    this.followTimer = null;
    this.lastSaveAt = 0;
    this.pendingAutoPlay = false;

    this.setData({
      theme,
      bookIndex,
      bookKey: BOOKS[bookIndex].key,
      loopMode,
      loopLabel: CONFIG.LOOP_LABELS[loopMode],
      playbackRate,
      speedText: playbackRate.toFixed(1) + 'x',
      translationMode,
      translationShort: CONFIG.TRANSLATION_SHORT[translationMode],
    });

    this.initAudio();
    this.applyBookChange(BOOKS[bookIndex].key, true);
  },

  onHide() {
    this.saveProgress(this.audio ? this.audio.currentTime : 0);
    if (this.audio) this.audio.pause();
  },

  onUnload() {
    this.destroyAudio();
  },

  // 幂等应用倍速：多处回调都调用，读回不一致才赋值，避免真机上被基础库重置为 1。
  applyPlaybackRate(audio) {
    const target = this.data.playbackRate;
    const player = audio || this.audio;
    if (!player || !Number.isFinite(target)) return false;
    try {
      if (player.playbackRate !== target) player.playbackRate = target;
      return player.playbackRate === target;
    } catch (error) {
      return false;
    }
  },

  initAudio() {
    const audio = wx.createInnerAudioContext();
    audio.obeyMuteSwitch = false;
    audio.loop = this.data.loopMode === 'list';
    this.applyPlaybackRate(audio);

    audio.onCanplay(() => {
      this.applyPlaybackRate();
      // canplay 会被基础库高频重复触发。若在此回调里同步 setData + seek，
      // 会形成递归更新（Maximum call stack size exceeded），导致 JS 线程卡死、
      // 所有按钮点击失效。这里改为：一次性、延时、回调内不做任何 setData。
      if (this.didRestoreSeek) return;
      this.didRestoreSeek = true;
      const duration = Number(audio.duration) || 0;
      const target = this.pendingSeek;
      this.pendingSeek = 0;
      setTimeout(() => {
        if (target > 0 && duration > 0) {
          try {
            audio.seek(Math.min(target, Math.max(0, duration - 0.05)));
          } catch (error) {
            // 忽略未就绪的 seek
          }
        }
        const text = formatTime(duration);
        if (duration > 0 && this.data.durationText !== text) {
          this.setData({ durationText: text });
        }
      }, 80);
    });

    audio.onTimeUpdate(() => {
      if (!this.ready) return;
      // 每次时间更新幂等校正一次：部分基础库在切 src / 播放中会把倍速重置为 1。
      this.applyPlaybackRate();
      this.handleTick(audio.currentTime || 0, audio.duration || 0);
    });

    audio.onPlay(() => {
      // 切换 src 后部分基础库会把 playbackRate 重置为 1，播放时重新应用一次
      this.applyPlaybackRate();
      // 真机上 onCanplay 可能晚于 onPlay 或根本不触发，这里补一次时长刷新
      const duration = Number(audio.duration) || 0;
      this.setData({
        isPlaying: true,
        durationText: duration > 0 ? formatTime(duration) : this.data.durationText,
      });
    });

    audio.onPause(() => {
      this.setData({ isPlaying: false });
      this.saveProgress(audio.currentTime || 0);
    });

    audio.onEnded(() => {
      this.handleEnded();
    });

    audio.onError((error) => {
      // 不要把 playDisabled 永久置为 true：否则本次加载失败后按钮再也点不动。
      // 保留可点状态，让用户能重试播放或切换课程。
      this.setData({ isPlaying: false });
      console.warn('inner audio error', error);

      // 主线路不通时自动切到备用 CDN（需后台把该域名加入 downloadFile 合法域名）。
      if (this.audioBaseIndex === 0 && this.currentUnit) {
        this.audioBaseIndex = 1;
        const alt = FALLBACK_BASE + this.currentUnit.audio.slice(GITHUB_BASE.length);
        this.currentUnit = Object.assign({}, this.currentUnit, { audio: alt });
        this.audio.src = alt;
        this.audio.play();
        wx.showToast({ title: '已切换备用线路', icon: 'none' });
        return;
      }
      wx.showToast({ title: '音频加载失败，请重试', icon: 'none' });
    });

    this.audio = audio;
  },

  destroyAudio() {
    this.clearFollow();
    this.saveProgress(this.audio ? this.audio.currentTime : 0);
    if (this.audio) {
      this.audio.destroy();
      this.audio = null;
    }
  },

  applyBookChange(bookKey, restoreUnit) {
    const bookIndex = BOOKS.findIndex((item) => item.key === bookKey);
    if (bookIndex < 0) return;
    const book = BOOKS[bookIndex];

    this.ready = false;
    this.loadId += 1;
    this.clearFollow();
    this.lockedIndex = -1;
    if (this.audio) {
      this.audio.stop();
    }

    store.setValue(CONFIG.STORAGE_KEYS.BOOK, bookKey);
    this.setData({
      viewState: 'loading',
      errorText: '',
      bookIndex,
      bookKey,
      units: [],
      unitOptions: [],
      unitIndex: 0,
      unitTitle: '选择课程',
      lyrics: [],
      activeIndex: -1,
      activeLyricId: '',
      coverUrl: '',
      bookName: book.title,
      bookLevel: book.key,
      playDisabled: true,
      isPlaying: false,
      currentTimeText: '0:00',
      durationText: '0:00',
      progressPercent: 0,
    });

    // 课程目录与字幕已内置到小程序包，首页不再依赖 wx.request。
    // 只有音频仍从 GitHub（jsDelivr）远程加载，真机上不再依赖 request 合法域名。
    const data = LOCAL.books[bookKey];
    if (!data || !Array.isArray(data.units)) {
      this.setData({ viewState: 'error', errorText: '课本配置缺失' });
      return;
    }

    const units = data.units
      .filter((unit) => unit && unit.filename)
      .map((unit, index) => ({
        filename: unit.filename,
        title: unit.title || 'Unit ' + (index + 1),
        audio: fileUrl(book.path, unit.filename, '.mp3'),
        lrc: fileUrl(book.path, unit.filename, '.lrc'),
      }));

    if (!units.length) {
      this.setData({ viewState: 'empty' });
      return;
    }

    this.bookPath = book.path;
    this.setData({
      viewState: 'ready',
      units,
      unitOptions: units.map((unit) => unit.title),
      bookName: data.name || book.title,
      bookLevel: data.level || book.key,
      coverUrl: data.cover ? fileUrl(book.path, data.cover) : '',
    });

    const savedIndex = Number(store.getValue('nce_unit_' + bookKey, 0)) || 0;
    const safeIndex = Math.min(Math.max(savedIndex, 0), units.length - 1);
    this.loadUnit(restoreUnit ? safeIndex : 0);
  },

  loadUnit(index) {
    const units = this.data.units;
    if (index < 0 || index >= units.length) return;

    const unit = units[index];
    this.loadId += 1;
    const loadId = this.loadId;
    this.ready = false;
    this.didRestoreSeek = false;
    this.clearFollow();
    this.lockedIndex = -1;
    if (this.audio) this.audio.stop();

    store.setValue('nce_unit_' + this.data.bookKey, index);
    this.setData({
      showUnitDrawer: false,
      unitIndex: index,
      unitTitle: unit.title,
      lyrics: [],
      activeIndex: -1,
      activeLyricId: '',
      playDisabled: true,
      isPlaying: false,
      currentTimeText: '0:00',
      durationText: '0:00',
      progressPercent: 0,
    });

    const cached = this.lrcCache[unit.lrc];
    if (cached) {
      this.applyLyrics(cached, index, unit, loadId);
      return;
    }

    // 内置字幕：命中即直接解析，完全不发网络请求。
    const localKey = this.data.bookKey + '/' + unit.filename;
    const localLrc = LOCAL.lrc[localKey];
    if (localLrc) {
      const lyrics = LRC.parse(localLrc, CONFIG.TIME_OFFSET);
      this.lrcCache[unit.lrc] = lyrics;
      this.applyLyrics(lyrics, index, unit, loadId);
      return;
    }

    // 兜底：万一内置数据缺失，仍可远程拉取；失败也必须放行播放按钮。
    wx.request({
      url: unit.lrc,
      method: 'GET',
      responseType: 'text',
      timeout: 15000,
      success: (res) => {
        if (loadId !== this.loadId) return;
        const text = res.statusCode === 200 && typeof res.data === 'string' ? res.data : '';
        const lyrics = text ? LRC.parse(text, CONFIG.TIME_OFFSET) : [];
        this.lrcCache[unit.lrc] = lyrics;
        this.applyLyrics(lyrics, index, unit, loadId);
      },
      fail: () => {
        if (loadId !== this.loadId) return;
        this.applyLyrics([], index, unit, loadId);
      },
    });
  },

  applyLyrics(lyrics, index, unit, loadId) {
    if (loadId !== this.loadId) return;

    this.pendingSeek = store.getProgress(this.data.bookKey, index);
    // 字幕就绪即视为可播放：不再依赖 onCanplay 解锁按钮，
    // 这样即使真机上音频元数据迟迟不来，点读和播放也能立即响应。
    this.setData({ lyrics, playDisabled: false });
    this.currentUnit = unit;
    this.audioBaseIndex = 0;
    this.audio.src = unit.audio;
    this.applyPlaybackRate();
    this.ready = true;
    this.syncHighlight(0);

    if (this.pendingAutoPlay) {
      this.pendingAutoPlay = false;
      this.audio.play();
    }
  },

  handleTick(currentTime, duration) {
    if (this.seeking) return;

    const safeDuration = Number.isFinite(duration) ? duration : 0;
    const percent = safeDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / safeDuration) * 100))
      : 0;

    this.setData({
      currentTimeText: formatTime(currentTime),
      durationText: formatTime(safeDuration),
      progressPercent: Math.round(percent * 10) / 10,
    });

    if (this.data.loopMode === 'follow') {
      this.handleFollow(currentTime, safeDuration);
    } else if (this.data.loopMode === 'click' || this.data.loopMode === 'one') {
      this.handleLocked(currentTime, safeDuration);
    } else {
      this.syncHighlight(currentTime);
    }

    const now = Date.now();
    if (!this.lastSaveAt || now - this.lastSaveAt > 3000) {
      this.lastSaveAt = now;
      this.saveProgress(currentTime);
    }
  },

  handleLocked(currentTime, duration) {
    if (this.lockedIndex < 0) return;
    const boundaries = LRC.getBoundaries(this.data.lyrics, this.lockedIndex, duration);
    if (!boundaries) return;

    if (currentTime + 0.08 >= boundaries.endTime) {
      this.audio.seek(boundaries.startTime);
      if (this.data.loopMode === 'click') this.audio.pause();
      this.syncHighlight(boundaries.startTime);
    }
  },

  handleFollow(currentTime, duration) {
    if (!Number.isFinite(currentTime)) return;
    if (this.followTimer !== null || this.followWaitIndex >= 0) return;

    const lyrics = this.data.lyrics;
    if (!lyrics.length) return;

    const index = LRC.findIndexByTime(lyrics, currentTime);
    if (this.followSentenceIndex < 0 || index < this.followSentenceIndex) {
      this.followSentenceIndex = index;
      return;
    }
    if (index === this.followSentenceIndex) return;

    const endedIndex = this.followSentenceIndex;
    const boundaries = LRC.getBoundaries(lyrics, endedIndex, duration);
    const next = lyrics[index];
    if (!boundaries || !next) {
      this.followSentenceIndex = index;
      return;
    }

    const sentenceDuration = Math.max(0.1, boundaries.endTime - boundaries.startTime);
    const waitMs = (sentenceDuration * CONFIG.FOLLOW_WAIT_RATIO * 1000) / this.data.playbackRate;

    this.audio.pause();
    this.audio.seek(next.time);
    this.followSentenceIndex = index;
    this.followWaitIndex = endedIndex;
    this.syncHighlight(0);
    this.setData({ isWaiting: true });

    this.followTimer = setTimeout(() => {
      this.followTimer = null;
      this.followWaitIndex = -1;
      this.setData({ isWaiting: false });
      if (this.data.loopMode === 'follow') this.audio.play();
    }, waitMs);
  },

  clearFollow() {
    if (this.followTimer !== null) {
      clearTimeout(this.followTimer);
      this.followTimer = null;
    }
    this.followWaitIndex = -1;
    this.followSentenceIndex = -1;
    if (this.data) this.setData({ isWaiting: false });
  },

  syncHighlight(currentTime) {
    const lyrics = this.data.lyrics;
    let index = -1;

    if (this.data.loopMode === 'click' || this.data.loopMode === 'one') {
      index = this.lockedIndex;
    } else if (this.followWaitIndex >= 0) {
      index = this.followWaitIndex;
    } else {
      index = LRC.findIndexByTime(lyrics, currentTime);
    }

    if (index !== this.data.activeIndex) {
      this.setData({
        activeIndex: index,
        activeLyricId: index >= 0 ? 'lyric-' + index : '',
      });
    }
  },

  saveProgress(time) {
    if (!this.ready || !this.data.bookKey || this.data.unitIndex < 0) return;
    store.saveProgress(this.data.bookKey, this.data.unitIndex, time);
  },

  handleEnded() {
    this.saveProgress(this.audio ? this.audio.currentTime : 0);
    this.clearFollow();

    if (this.data.loopMode === 'book' && this.data.units.length > 1) {
      const nextIndex = (this.data.unitIndex + 1) % this.data.units.length;
      this.pendingAutoPlay = true;
      this.loadUnit(nextIndex);
      return;
    }

    this.setData({ isPlaying: false });
  },

  togglePlay() {
    if (!this.ready || this.data.playDisabled || !this.audio) return;

    if (this.followTimer !== null) {
      this.clearFollow();
      this.audio.play();
      return;
    }

    if (this.data.isPlaying) {
      this.audio.pause();
      return;
    }

    if (this.data.loopMode === 'follow' && this.followSentenceIndex < 0) {
      this.followSentenceIndex = LRC.findIndexByTime(this.data.lyrics, this.audio.currentTime || 0);
    }
    this.audio.play();
  },

  onLyricTap(event) {
    if (!this.ready || this.data.playDisabled) {
      wx.showToast({ title: '音频加载中', icon: 'none' });
      return;
    }

    const index = Number(event.currentTarget.dataset.index);
    const lyric = this.data.lyrics[index];
    if (!lyric) return;

    this.clearFollow();
    if (this.data.loopMode === 'click' || this.data.loopMode === 'one') {
      this.lockedIndex = index;
    }
    if (this.data.loopMode === 'follow') {
      this.followSentenceIndex = index;
    }

    this.audio.seek(lyric.time);
    this.syncHighlight(lyric.time);
    this.audio.play();
    this.saveProgress(lyric.time);
  },

  onProgressChanging() {
    this.seeking = true;
  },

  onProgressChange(event) {
    this.seeking = false;
    if (!this.ready || !this.audio || !(Number(this.audio.duration) > 0)) return;

    const time = (Number(event.detail.value) / 100) * Number(this.audio.duration);
    this.clearFollow();
    this.lockedIndex = -1;
    this.audio.seek(time);
    const index = LRC.findIndexByTime(this.data.lyrics, time);
    if (this.data.loopMode === 'click' || this.data.loopMode === 'one') {
      this.lockedIndex = index;
    }
    if (this.data.loopMode === 'follow') {
      this.followSentenceIndex = index;
    }
    this.syncHighlight(time);
    this.saveProgress(time);
  },

  onPrev() {
    if (this.data.unitIndex <= 0) return;
    this.loadUnit(this.data.unitIndex - 1);
  },

  onNext() {
    if (this.data.unitIndex >= this.data.units.length - 1) return;
    this.loadUnit(this.data.unitIndex + 1);
  },

  onBookPick(event) {
    const index = Number(event.detail.value);
    const book = BOOKS[index];
    if (!book || book.key === this.data.bookKey) return;
    this.applyBookChange(book.key, true);
  },

  onUnitPick(event) {
    const index = Number(event.detail.value);
    if (index !== this.data.unitIndex) this.loadUnit(index);
  },

  openUnitDrawer() {
    this.setData({ showUnitDrawer: true });
  },

  closeUnitDrawer() {
    this.setData({ showUnitDrawer: false });
  },

  onUnitItemTap(event) {
    const index = Number(event.currentTarget.dataset.index);
    if (index !== this.data.unitIndex) this.loadUnit(index);
  },

  showLoopMenu() {
    wx.showActionSheet({
      itemList: LOOP_ITEMS,
      success: (res) => {
        if (res.tapIndex < 0) return;
        this.setLoopMode(CONFIG.LOOP_MODES[res.tapIndex]);
      },
    });
  },

  setLoopMode(mode) {
    if (CONFIG.LOOP_MODES.indexOf(mode) < 0) return;

    this.clearFollow();
    if (mode === 'click' || mode === 'one') {
      this.lockedIndex = this.data.activeIndex >= 0
        ? this.data.activeIndex
        : LRC.findIndexByTime(this.data.lyrics, this.audio ? this.audio.currentTime || 0 : 0);
    } else {
      this.lockedIndex = -1;
    }

    if (this.audio) this.audio.loop = mode === 'list';
    store.setValue(CONFIG.STORAGE_KEYS.LOOP, mode);
    this.setData({ loopMode: mode, loopLabel: CONFIG.LOOP_LABELS[mode] });
    this.syncHighlight(this.audio ? this.audio.currentTime || 0 : 0);
    wx.showToast({ title: CONFIG.LOOP_LABELS[mode], icon: 'none' });
  },

  showTranslationMenu() {
    wx.showActionSheet({
      itemList: TRANSLATION_ITEMS,
      success: (res) => {
        if (res.tapIndex < 0) return;
        const mode = CONFIG.TRANSLATION_MODES[res.tapIndex];
        store.setValue(CONFIG.STORAGE_KEYS.TRANSLATION, mode);
        this.setData({
          translationMode: mode,
          translationShort: CONFIG.TRANSLATION_SHORT[mode],
        });
      },
    });
  },

  openSpeedSheet() {
    this.setData({ showSpeedSheet: true });
  },

  closeSpeedSheet() {
    this.setData({ showSpeedSheet: false });
  },

  onSpeedTap(event) {
    const rate = parseFloat(event.currentTarget.dataset.rate);
    if (!Number.isFinite(rate) || CONFIG.SPEEDS.indexOf(rate) < 0) return;

    // 先更新 data，后续各回调按新值幂等校正
    store.setValue(CONFIG.STORAGE_KEYS.SPEED, rate);
    this.setData({
      playbackRate: rate,
      speedText: rate.toFixed(1) + 'x',
      showSpeedSheet: false,
    });

    const audio = this.audio;
    let ok = true;
    if (audio) {
      // 播放中直接改 playbackRate 在部分机型/基础库不生效：
      // 暂停 → 重设倍速 → 回到原位置 → 重新 play，触发 onPlay 再应用一次。
      const wasPlaying = this.data.isPlaying;
      const pos = audio.currentTime || 0;
      try {
        if (wasPlaying) audio.pause();
        ok = this.applyPlaybackRate(audio);
        if (wasPlaying) {
          audio.seek(pos);
          audio.play();
        }
      } catch (error) {
        ok = false;
      }
    }
    wx.showToast({
      title: ok ? '倍速 ' + rate.toFixed(1) + 'x' : '当前微信版本不支持倍速',
      icon: 'none',
    });
  },

  toggleTheme() {
    const theme = this.data.theme === 'dark' ? 'light' : 'dark';
    store.setValue(CONFIG.STORAGE_KEYS.THEME, theme);
    this.setData({ theme });
  },

  handleRetry() {
    this.applyBookChange(this.data.bookKey, true);
  },

  onLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后需要重新用微信登录才能进入，确定要退出吗？',
      confirmText: '退出',
      confirmColor: '#e05a5a',
      success: (res) => {
        if (!res.confirm) return;
        this.saveProgress(this.audio ? this.audio.currentTime : 0);
        this.destroyAudio();
        auth.signOut();
        wx.reLaunch({ url: '/pages/login/login' });
      },
    });
  },
});
