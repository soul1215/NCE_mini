/**
 * 课本目录与播放器常量
 * 目录来自原项目 data.json；音频与字幕从 GITHUB_BASE 指向的仓库加载。
 */

// ===== 音频 / 字幕资源根地址（只需改这一行）=====
// 指向你 GitHub 仓库里 NCE-audio 目录，末尾不要带斜杠。
//   raw 写法：      https://raw.githubusercontent.com/用户名/仓库名/main/NCE-audio
//   jsDelivr 写法： https://cdn.jsdelivr.net/gh/用户名/仓库名@main/NCE-audio
// 国内推荐 jsDelivr（更稳）；分支不是 main 就把 main 换成实际分支名（如 master）。
// 你的 GitHub 仓库音频根地址（jsDelivr CDN 形式，指向 NCE-audio 目录）
// 原地址：https://github.com/soul1215/NCE/tree/main/NCE-audio
// 注意：cdn.jsdelivr.net 主域名国内不稳；fastly/originfastly 节点对 mp3 会 301 跳到 raw.githubusercontent.com。
// 只有 gcore.jsdelivr.net 对 mp3 直接返回 200 不跳转，故统一用它，全部资源同域。
// 后台合法域名只需：https://gcore.jsdelivr.net（request 与 downloadFile 两栏都加）
const GITHUB_BASE = 'https://gcore.jsdelivr.net/gh/soul1215/NCE@main/NCE-audio';
// 备用线路：同样直出 mp3、不 301 跳转。真机上 gcore 不可达时自动切换。
// 后台 downloadFile 合法域名需要把这两个域名都加上。
const FALLBACK_BASE = 'https://testingcf.jsdelivr.net/gh/soul1215/NCE@main/NCE-audio';

// key 同时用作仓库中的课本目录名（与原项目 NCE-audio 目录一致）
const BOOKS = [
  { key: 'NCE1', title: '新概念英语 第一册', path: GITHUB_BASE + '/NCE1' },
  { key: 'NCE2', title: '新概念英语 第二册', path: GITHUB_BASE + '/NCE2' },
  { key: 'NCE3', title: '新概念英语 第三册', path: GITHUB_BASE + '/NCE3' },
  { key: 'NCE4', title: '新概念英语 第四册', path: GITHUB_BASE + '/NCE4' },
  { key: 'NCE1(85)', title: '新概念英语 第一册（85版）', path: GITHUB_BASE + '/NCE1(85)' },
  { key: 'NCE2(85)', title: '新概念英语 第二册（85版）', path: GITHUB_BASE + '/NCE2(85)' },
  { key: 'NCE3(85)', title: '新概念英语 第三册（85版）', path: GITHUB_BASE + '/NCE3(85)' },
  { key: 'NCE4(85)', title: '新概念英语 第四册（85版）', path: GITHUB_BASE + '/NCE4(85)' },
];

const SPEEDS = [0.5, 0.8, 1.0, 1.2, 1.5, 1.8, 2.0];

const LOOP_MODES = ['default', 'click', 'follow', 'one', 'list', 'book'];

const TRANSLATION_MODES = ['show', 'english', 'chinese', 'blur'];

const CONFIG = {
  // 登录门禁开关：false = 暂时跳过登录（后端未部署时用）；true = 启用 openID 登录门禁
  LOGIN_ENABLED: false,
  DEFAULT_BOOK_KEY: 'NCE1',
  SPEEDS,
  LOOP_MODES,
  TRANSLATION_MODES,
  LOOP_LABELS: {
    default: '默认模式',
    click: '点读模式',
    follow: '跟读模式',
    one: '单句循环',
    list: '本课循环',
    book: '本书循环',
  },
  TRANSLATION_LABELS: {
    show: '显示双语',
    english: '显示英文',
    chinese: '显示中文',
    blur: '模糊内容',
  },
  TRANSLATION_SHORT: {
    show: '双',
    english: '英',
    chinese: '中',
    blur: '糊',
  },
  TIME_OFFSET: 0.3,
  FOLLOW_WAIT_RATIO: 1.2,
  STORAGE_KEYS: {
    BOOK: 'nce_book_key',
    LOOP: 'nce_loop_mode',
    SPEED: 'nce_playback_rate',
    TRANSLATION: 'nce_translation_mode',
    THEME: 'nce_theme',
  },
};

// 逐段编码 URL：课程文件名含空格与 &（如 "001&002.Excuse Me"），
// GitHub raw / jsDelivr 不做容错，必须 encodeURIComponent 后才能访问。
function fileUrl(dir, filename, ext) {
  return dir + '/' + encodeURIComponent(filename) + (ext || '');
}

module.exports = { BOOKS, CONFIG, GITHUB_BASE, FALLBACK_BASE, fileUrl };
