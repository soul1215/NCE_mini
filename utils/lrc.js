/**
 * LRC 字幕解析：[mm:ss.xx]英文 | 中文
 * 与原网页版保持同一套时间偏移和句子边界规则。
 */

const TIME_REGEX = /^\[(\d{1,2}):(\d{2})\.(\d{1,3})\](.*)$/;

function parse(text, timeOffset = 0) {
  if (typeof text !== 'string' || !text) return [];

  const offset = Number.isFinite(timeOffset) ? timeOffset : 0;
  const result = [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line || line.charAt(0) === '#') continue;

    const match = line.match(TIME_REGEX);
    if (!match) continue;

    const minutes = Number(match[1]);
    const seconds = Number(match[2]);
    if (seconds >= 60) continue;

    const fraction = Number('0.' + match[3]);
    const rawTime = minutes * 60 + seconds + fraction - offset;
    const time = Math.round(rawTime * 1000) / 1000;

    const parts = match[4].split('|');
    const english = (parts[0] || '').trim();
    const chinese = (parts[1] || '').trim();
    if (!english) continue;

    result.push({ time, english, chinese });
  }

  return result.sort((a, b) => a.time - b.time);
}

function findIndexByTime(lyrics, currentTime) {
  if (!Array.isArray(lyrics) || lyrics.length === 0) return -1;
  if (!Number.isFinite(currentTime)) return -1;

  for (let i = lyrics.length - 1; i >= 0; i -= 1) {
    if (currentTime >= lyrics[i].time) return i;
  }
  return -1;
}

function getBoundaries(lyrics, index, duration = 0) {
  if (!Array.isArray(lyrics) || index < 0 || index >= lyrics.length) return null;

  const startTime = lyrics[index].time;
  const endTime = index < lyrics.length - 1
    ? lyrics[index + 1].time
    : Math.max(Number(duration) || 0, startTime + 0.1);

  return { startTime, endTime, index };
}

module.exports = { parse, findIndexByTime, getBoundaries };
