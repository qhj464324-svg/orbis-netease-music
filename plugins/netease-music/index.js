// 网易云音乐 Orbis 0.1 音频连接器。
// 约束：仅使用标准 ECMAScript 与宿主注入的 host.* 能力；无 Node / DOM / 第三方依赖。
// 所有请求都经 host.request，由宿主按 manifest.permissions.network.origins 授权并管理会话 Cookie。
/** @param {import('../../sdk/fanfan.d.ts').Host} host */
export default function createPlugin(host) {
  const ORIGIN = 'https://music.163.com';
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  const HEADERS = {
    Referer: ORIGIN + '/',
    'User-Agent': UA,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9',
  };
  // 搜索每页条数（网易云 cloudsearch 的 limit 上限为 30）。
  const PAGE_SIZE = 30;
  // 歌单/专辑/歌手的曲目每页条数；单次 song/detail 批量请求最多 100 个 ID。
  const TRACK_PAGE_SIZE = 100;
  const SEARCH_TYPES = {song: '单曲', artist: '歌手', album: '专辑', playlist: '歌单'};
  const LEVELS = {
    standard: '标准音质',
    higher: '较高音质',
    exhigh: '极高音质',
    lossless: '无损音质',
  };
  const LEVEL_NAMES = {
    ...LEVELS,
    hires: '高解析无损',
    jyeffect: '高清臻音',
    sky: '沉浸环绕声',
    jymaster: '超清母带',
    master: '超清母带',
  };
  const QUALITY_RANK = {
    standard: 1, higher: 2, exhigh: 3, lossless: 4,
    hires: 5, jyeffect: 6, sky: 7, master: 8, jymaster: 8,
  };
  const LEVEL_ENCODE = {standard: 'mp3', higher: 'mp3', exhigh: 'mp3', lossless: 'flac'};
  const MIME = {
    mp3: 'audio/mpeg',
    flac: 'audio/flac',
    wav: 'audio/wav',
    aac: 'audio/aac',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    opus: 'audio/ogg',
  };
  const EM_API_BASE = 'https://api.guazi.fun/lx';
  const EM_API_UA = 'lx-music-request/2.11.0';
  const EM_QUALITY = {standard: '128k', higher: '192k', exhigh: '320k', lossless: 'flac'};
  const EM_LABELS = {
    '128k': 'EM 标准音质 128K',
    '192k': 'EM 较高音质 192K',
    '320k': 'EM 极高音质 320K',
    flac: 'EM 无损音质 FLAC',
    flac24bit: 'EM 高解析无损',
    hires: 'EM 高解析无损',
    master: 'EM 超清母带',
    jyeffect: 'EM 高清臻音',
    sky: 'EM 沉浸环绕声',
  };
  // EM 音源 key 不随插件分发；每位用户在扩展设置里填写自己的 key 或订阅链接。
  const EM_DEFAULT_KEY = '';
  const WAPI_IV = '0102030405060708';
  const WAPI_PRESET_KEY = '0CoJUm6Qyw8W8jud';
  const WAPI_BASE62 = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const WAPI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0';
  const WAPI_MODULUS_HEX = 'e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7';
  const WAPI_EXPONENT_HEX = '010001';
  const HOT_COMMENT_LIMIT = 50;
  const CURATED_COMMENT_LIMIT = 30;
  const SINGER_TAG_PREFIX = '【歌手评论】\n';
  const MAX_ARTIST_CANDIDATES = 12;
  const ARTIST_PROFILE_CACHE_KEY = 'netease.artist.profiles.v1';
  const SPAM_COMMENT_RE = /(?:https?:\/\/|www\.|(?:加|私)(?:我|你)?(?:微信|vx|v信)|互粉|互赞|互关|抽奖|中奖|领红包|优惠券|刷单|兼职|返利|代购|淘宝|闲鱼|微商|qq群)/i;
  const PLATFORM_NAMES = {netease: '网易云音乐', qq: 'QQ音乐', soda: '汽水音乐'};
  const PLATFORM_ORDER = ['netease', 'qq', 'soda'];
  const SUB_SOURCES = [
    {id: 'netease', label: '网易云音乐', scopeKey: 'platform', origin: 'https://music.163.com', webLoginUrl: 'https://music.163.com/#/login'},
    {id: 'qq', label: 'QQ音乐', scopeKey: 'platform', origin: 'https://y.qq.com', webLoginUrl: 'https://y.qq.com/'},
    {id: 'soda', label: '汽水音乐', scopeKey: 'platform', origin: 'https://api.qishui.com'},
  ];
  const SEARCH_SCOPES = {
    all: '三平台聚合',
    lx: '仅LX音源',
    netease: '仅网易云音乐',
    qq: '仅QQ音乐',
    soda: '仅汽水音乐',
  };
  const QQ_ORIGIN = 'https://y.qq.com';
  const QQ_API = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
  const QQ_MUSICS = 'https://u.y.qq.com/cgi-bin/musics.fcg';
  const QQ_SEARCH_API = 'https://c.y.qq.com/soso/fcgi-bin/client_search_cp';
  const QQ_WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36';
  const QQ_MOBILE_UA = 'QQMusic 14090008(android 10)';
  const QQ_GUID = 'ABCDEF1234567890ABCDEF1234567890';
  const QQ_COVER_BASE = 'https://y.qq.com/music/photo_new/';
  const SODA_API = 'https://api.qishui.com';
  const SODA_SEARCH_API = 'https://open.douyin.com/api/luna/v1/platform/search/';
  const SODA_WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';
  const SODA_PC_UA = 'LunaPC/3.7.0(official)';
  const SODA_CAR_UA = 'com.luna.music.car/1.1.33';
  const SODA_APP_UA = 'com.luna.music/100221030 (Linux; U; Android 15; zh_CN_#Hans; AOSP on Intel Platform; Build/SQ1A.220205.002;tt-ok/3.12.13.19)';
  const SODA_SEARCH_PAGE_SIZE = 20;
  const QQ_SEARCH_PAGE_SIZE = 20;
  const QQ_COVER_MARKERS = /(?:翻唱|cover|原版|伴奏|纯音乐|钢琴版|吉他版|dj版|remix|热歌版|热播版|女声版|男声版|烟嗓版|完整版|片段|铃声)/i;

  // ---------- 文本与 URL 工具 ----------

  function clean(value) {
    return typeof value === 'string'
      ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n').trim()
      : '';
  }
  function oneLine(value, max = 1024) {
    const text = clean(value).replace(/\s+/g, ' ').trim();
    return text.length > max ? text.slice(0, max) : text;
  }
  function blockText(value, max = 65536) {
    const text = clean(value);
    return text.length > max ? text.slice(0, max) : text;
  }
  function httpsUrl(raw) {
    if (typeof raw !== 'string') return '';
    let url = raw.trim();
    if (!url) return '';
    if (url.startsWith('//')) url = 'https:' + url;
    else if (/^http:\/\//i.test(url)) url = 'https://' + url.slice(7);
    else if (!/^https:\/\//i.test(url)) return '';
    // 拒绝空白、反斜杠与控制字符，避免把非法地址交给宿主校验。
    if (/[\x00-\x20\x7f\\]/.test(url)) return '';
    return url;
  }
  function hostOf(url) {
    const match = /^https:\/\/([^/?#]+)/i.exec(url);
    return match ? match[1].toLowerCase() : '';
  }
  function declaredHost(url) {
    const host = hostOf(url);
    if (!host || host.includes('@') || host.includes(':')) return false;
    return host === 'music.163.com' || host.endsWith('.music.163.com')
      || host.endsWith('.music.126.net') || host === 'api.guazi.fun'
      || host === 'y.qq.com' || host.endsWith('.qq.com') || host.endsWith('.gtimg.cn')
      || host === 'api.qishui.com' || host.endsWith('.qishui.com')
      || host === 'open.douyin.com' || host.endsWith('.douyin.com')
      || host.endsWith('.douyinpic.com') || host.endsWith('.douyinvod.com')
      || host.endsWith('.bytecdn.cn') || host.endsWith('.bytecdntp.com')
      || host.endsWith('.snssdk.com') || host.endsWith('.bytedance.com')
      || host.endsWith('.bytedance.net') || host.endsWith('.byted.org')
      || host.endsWith('.kugou.com') || host.endsWith('.kgimg.com')
      || host.endsWith('.kuwo.cn') || host.endsWith('.kwimg.cn')
      || host.endsWith('.migu.cn') || host.endsWith('.migu.com')
      || host.endsWith('.bilibili.com') || host.endsWith('.biliapi.net')
      || host.endsWith('.biliapi.com') || host.endsWith('.hdslb.com')
      || host.endsWith('.bilivideo.com') || host.endsWith('.akamaized.net');
  }
  function imageResource(raw) {
    const url = httpsUrl(raw);
    if (!url || !declaredHost(url)) return undefined;
    return {url};
  }
  function safeId(raw) {
    let text = raw;
    if (typeof raw === 'number' && Number.isSafeInteger(raw)) text = String(raw);
    else if (typeof raw === 'string') text = raw.trim();
    return typeof text === 'string' && /^[0-9]{1,20}$/.test(text) ? text : '';
  }
  function pageOf(input) {
    const page = input && input.page !== undefined ? input.page : 1;
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) {
      throw host.error('BAD_INPUT', '页码必须是从 1 开始的整数');
    }
    return page;
  }
  function itemIdError(raw) {
    const shown = oneLine(raw, 80);
    return host.error('BAD_INPUT', '作品标识无效' + (shown ? '：' + shown : ''));
  }
  function inputItemIdRaw(input) {
    if (!input || typeof input !== 'object') return '';
    if (input.itemId !== undefined && input.itemId !== null && input.itemId !== '') return input.itemId;
    if (input.chapterId !== undefined && input.chapterId !== null && input.chapterId !== '') return input.chapterId;
    if (input.trackId !== undefined && input.trackId !== null && input.trackId !== '') return input.trackId;
    return '';
  }
  function withOriginalItemId(item, raw) {
    if (!item) return item;
    let original = '';
    if (typeof raw === 'string') original = raw.trim();
    else if (typeof raw === 'number' && Number.isSafeInteger(raw)) original = String(raw);
    if (!original || item.id === original) return item;
    return {...item, id: original};
  }
  function parseItemId(raw) {
    const text = typeof raw === 'string' ? raw.trim()
      : typeof raw === 'number' && Number.isSafeInteger(raw) ? String(raw) : '';
    if (!text) throw itemIdError(raw);
    const compact = text.replace(/\s+/g, '');
    // 兼容收藏/音库/外部链接里可能出现的命名空间、URL、别名与裸曲目 ID。
    if (/^https?:\/\/(?:[a-z0-9-]+\.)*music\.163\.com\//i.test(compact)) {
      const kindMatch = /\/(?:#\/)?(?:m\/)?(song|playlist|album|artist)(?:[/?#]|$)/i.exec(compact);
      const idMatch = /(?:[?&#](?:id|rid)=|\/)([0-9]{1,20})(?=[&#/]|$)/i.exec(compact);
      if (kindMatch && idMatch) return {kind: kindMatch[1].toLowerCase(), id: idMatch[1]};
    }
    const match = /(?:^|[^A-Za-z0-9])(song|playlist|album|artist|chapter|track)[:\/_-]([0-9]{1,20})$/i.exec(compact);
    if (match) {
      let kind = match[1].toLowerCase();
      if (kind === 'chapter' || kind === 'track') kind = 'song';
      return {kind, id: match[2]};
    }
    // 收藏/音库可能只回传本作品内部的曲目 ID（例如历史收藏的单曲）。
    if (/^[0-9]{1,20}$/.test(compact)) return {kind: 'song', id: compact};
    throw itemIdError(raw);
  }
  function parseSongId(raw) {
    let id = safeId(raw);
    // 宿主直接播放单曲条目时可能把 itemId（song:<id>）或 track:/chapter: 原样传回 chapterId。
    if (!id && typeof raw === 'string') {
      const compact = raw.trim().replace(/\s+/g, '');
      const match = /^(?:[A-Za-z][A-Za-z0-9_.-]*:)*(?:song|track|chapter):([0-9]{1,20})$/i.exec(compact);
      if (match) id = match[1];
    }
    if (!id) throw host.error('BAD_INPUT', '曲目标识无效');
    return id;
  }
  function resolveSongId(input, item) {
    const raw = input && input.chapterId;
    if (raw !== undefined && raw !== null && raw !== '') return parseSongId(raw);
    // 单曲条目本身只有一首歌：宿主未传 chapterId 时回落到 itemId 内的歌曲 ID。
    if (item.kind === 'song') return item.id;
    throw host.error('BAD_INPUT', '曲目标识无效');
  }
  function platformOfInput(input, fallback = 'netease') {
    const sub = input && input.subSourceId;
    if (typeof sub === 'string' && Object.hasOwn(PLATFORM_NAMES, sub)) return sub;
    const raw = input && input.settings && typeof input.settings === 'object'
      ? input.settings.platform : '';
    return typeof raw === 'string' && Object.hasOwn(PLATFORM_NAMES, raw) ? raw : fallback;
  }
  function searchScopeOf(input) {
    const raw = input && input.settings && typeof input.settings === 'object'
      ? input.settings.searchScope : '';
    return typeof raw === 'string' && Object.hasOwn(SEARCH_SCOPES, raw) ? raw : 'all';
  }
  function parseQqItemId(raw) {
    const text = typeof raw === 'string' ? raw.trim() : '';
    const compact = text.replace(/\s+/g, '');
    if (/^https?:\/\/(?:[a-z0-9-]+\.)*y\.qq\.com\//i.test(compact)) {
      const path = /\/(?:n\/ryqq\/)?(songDetail|albumDetail|playlist|singer|artist)\/([A-Za-z0-9]{1,32})(?:[/?#]|$)/i.exec(compact);
      if (path) {
        const kind = path[1].toLowerCase();
        return {
          platform: 'qq',
          kind: kind === 'songdetail' ? 'song' : kind === 'albumdetail' ? 'album'
            : kind === 'singer' || kind === 'artist' ? 'artist' : 'playlist',
          id: path[2],
        };
      }
    }
    const match = /^qq:(?:(song|track|album|artist|singer|playlist):)?([A-Za-z0-9]{1,32})$/i.exec(compact);
    if (!match) throw itemIdError(raw);
    let kind = (match[1] || 'song').toLowerCase();
    if (kind === 'track') kind = 'song';
    if (kind === 'singer') kind = 'artist';
    const id = match[2];
    if (kind === 'playlist' && !/^[0-9]{1,20}$/.test(id)) throw itemIdError(raw);
    if (kind !== 'playlist' && !/^[A-Za-z0-9]{6,32}$/.test(id)) throw itemIdError(raw);
    return {platform: 'qq', kind, id};
  }
  function parseSodaItemId(raw) {
    const text = typeof raw === 'string' ? raw.trim() : '';
    const compact = text.replace(/\s+/g, '');
    if (/^https?:\/\/(?:[a-z0-9-]+\.)*(?:qishui\.com|douyin\.com)\//i.test(compact)) {
      const query = /(?:[?&#](?:track_id|playlist_id|album_id|artist_id)=|\/)([0-9]{1,25})(?=[&#/]|$)/i.exec(compact);
      const pathKind = /\/(track|playlist|album|artist)(?:[/?#]|$)/i.exec(compact);
      if (query) {
        const kind = pathKind ? pathKind[1].toLowerCase() : 'song';
        return {platform: 'soda', kind: kind === 'track' ? 'song' : kind, id: query[1]};
      }
    }
    const match = /^soda:(?:(song|track|album|artist|playlist):)?([0-9]{1,25})$/i.exec(compact);
    if (!match) throw itemIdError(raw);
    let kind = (match[1] || 'song').toLowerCase();
    if (kind === 'track') kind = 'song';
    return {platform: 'soda', kind, id: match[2]};
  }
  function parseAnyItemId(raw) {
    const text = typeof raw === 'string' ? raw.trim()
      : typeof raw === 'number' && Number.isSafeInteger(raw) ? String(raw) : '';
    if (!text) throw itemIdError(raw);
    if (/^lx:/i.test(text)) {
      const inner = text.slice(3);
      if (!inner) throw itemIdError(raw);
      const parsed = parseAnyItemId(inner);
      return {...parsed, lxItem: true, lxOriginalId: inner};
    }
    if (/^qq:/i.test(text) || /^https?:\/\/(?:[a-z0-9-]+\.)*y\.qq\.com\//i.test(text)) {
      return parseQqItemId(text);
    }
    if (/^soda:/i.test(text) || /^https?:\/\/(?:[a-z0-9-]+\.)*(?:qishui\.com|douyin\.com)\//i.test(text)) {
      return parseSodaItemId(text);
    }
    const parsed = parseItemId(text);
    return {platform: 'netease', ...parsed};
  }
  function parseQqSongRef(raw, item) {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) {
      if (item.kind === 'song') return item.id;
      throw host.error('BAD_INPUT', '曲目标识无效');
    }
    if (/^qq:/i.test(text) || /^https?:\/\//i.test(text)) {
      const parsed = parseQqItemId(text);
      if (parsed.kind !== 'song') throw host.error('BAD_INPUT', '曲目标识无效');
      return parsed.id;
    }
    const stripped = text.replace(/^(?:song|track|chapter):/i, '').trim();
    if (/^[A-Za-z0-9]{6,32}$/.test(stripped)) return stripped;
    throw host.error('BAD_INPUT', 'QQ音乐曲目标识无效');
  }
  function parseSodaSongRef(raw, item) {
    const text = typeof raw === 'string' ? raw.trim()
      : typeof raw === 'number' && Number.isSafeInteger(raw) ? String(raw) : '';
    if (!text) {
      if (item.kind === 'song') return item.id;
      throw host.error('BAD_INPUT', '曲目标识无效');
    }
    if (/^soda:/i.test(text) || /^https?:\/\//i.test(text)) {
      const parsed = parseSodaItemId(text);
      if (parsed.kind !== 'song') throw host.error('BAD_INPUT', '曲目标识无效');
      return parsed.id;
    }
    const stripped = text.replace(/^(?:song|track|chapter):/i, '').trim();
    if (/^[0-9]{1,25}$/.test(stripped)) return stripped;
    throw host.error('BAD_INPUT', '汽水音乐曲目标识无效');
  }
  function uniqueItems(items) {
    const seen = new Set();
    const out = [];
    for (const item of items) {
      if (!item || !item.id || !item.title || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }

  // ---------- 请求层 ----------

  function encodeForm(fields) {
    return Object.entries(fields)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(String(value)))
      .join('&');
  }
  function retryAfterMs(headers) {
    const raw = headers && headers['retry-after'];
    if (typeof raw === 'string' && /^[0-9]{1,6}$/.test(raw.trim())) {
      const ms = Number(raw.trim()) * 1000;
      if (Number.isSafeInteger(ms) && ms > 0) return ms;
    }
    return undefined;
  }
  async function requestRaw(path, options = {}) {
    const method = options.method || 'GET';
    const headers = {...HEADERS};
    if (options.headers && typeof options.headers === 'object') {
      for (const [key, value] of Object.entries(options.headers)) {
        if (typeof value === 'string') headers[key] = value;
      }
    }
    let body;
    if (options.form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = encodeForm(options.form);
    }
    let response;
    try {
      response = await host.request({
        url: ORIGIN + path,
        method,
        headers,
        ...(body !== undefined ? {body} : {}),
      });
    } catch (error) {
      if (error && typeof error.code === 'string') throw error;
      throw host.error('NETWORK_ERROR', '连接网易云音乐失败，请检查网络后重试');
    }
    if (response.status === 401) throw host.error('AUTH_REQUIRED', '请先登录网易云音乐账号');
    if (response.status === 403) {
      throw host.error('ACCESS_DENIED', '网易云拒绝了本次请求，可在内置网页完成验证后重试', {verifyUrl: ORIGIN + '/'});
    }
    if (response.status === 404) throw host.error('NOT_FOUND', '网易云上没有找到该内容');
    if (response.status === 429) {
      const wait = retryAfterMs(response.headers);
      throw host.error('RATE_LIMITED', '请求过于频繁，请稍后重试', wait ? {retryAfterMs: wait} : undefined);
    }
    if (response.status < 200 || response.status >= 300) {
      throw host.error('HTTP_ERROR', '网易云服务暂时不可用（HTTP ' + response.status + '）');
    }
    try {
      return JSON.parse(response.body);
    } catch {
      throw host.error('PARSE_ERROR', '网易云返回的内容不是有效 JSON');
    }
  }
  function throwForCode(data) {
    if (!data || data.code === undefined || data.code === null) return;
    const code = Number(data.code);
    if (code === 200) return;
    if (code === 301) throw host.error('AUTH_REQUIRED', '请先登录网易云音乐账号');
    if (code === 400) throw host.error('BAD_INPUT', oneLine(data.message || data.msg, 200) || '网易云请求参数无效');
    if (code === 403) throw host.error('ACCESS_DENIED', '网易云拒绝访问该资源');
    if (code === 404) throw host.error('NOT_FOUND', '网易云上没有找到该内容');
    if (code === 429) throw host.error('RATE_LIMITED', '请求过于频繁，请稍后重试');
    if (code === -460) {
      throw host.error('ACCESS_DENIED', '网易云限制了当前网络访问，请稍后再试', {verifyUrl: ORIGIN + '/'});
    }
    if (code === -462) {
      const verify = data && data.data && typeof data.data.url === 'string'
        ? data.data.url.trim()
        : '';
      const verifyUrl = /^https:\/\/st\.music\.163\.com\/[^\s]*$/i.test(verify) ? verify : ORIGIN + '/';
      throw host.error('CAPTCHA_REQUIRED',
        oneLine(data.message || data.msg, 200) || '网易云需要完成安全验证',
        {verifyUrl});
    }
    throw host.error('HTTP_ERROR', oneLine(data.message || data.msg, 200) || ('网易云接口返回错误（代码 ' + code + '）'));
  }
  async function api(path, options) {
    const data = await requestRaw(path, options);
    throwForCode(data);
    return data;
  }

  // ---------- 通用 JSON / Cookie 工具（QQ 音乐、汽水音乐） ----------

  function cookieMap(header) {
    const map = new Map();
    if (typeof header !== 'string') return map;
    for (const part of header.split(';')) {
      const index = part.indexOf('=');
      if (index <= 0) continue;
      const name = part.slice(0, index).trim();
      const value = part.slice(index + 1).trim();
      if (name) map.set(name, value);
    }
    return map;
  }
  function cookieHeader(map) {
    return [...map.entries()].filter(([, value]) => value !== '').map(([name, value]) => name + '=' + value).join('; ');
  }
  function mergeSetCookies(base, response) {
    const map = cookieMap(base);
    const values = [];
    if (Array.isArray(response && response.setCookies)) {
      for (const value of response.setCookies) values.push(value);
    }
    const header = response && response.headers && response.headers['set-cookie'];
    if (typeof header === 'string') values.push(header);
    else if (Array.isArray(header)) for (const value of header) values.push(value);
    for (const raw of values) {
      const first = String(raw || '').split(';')[0];
      const index = first.indexOf('=');
      if (index <= 0) continue;
      const name = first.slice(0, index).trim();
      const value = first.slice(index + 1).trim();
      if (!name) continue;
      if (value) map.set(name, value);
      else map.delete(name);
    }
    return cookieHeader(map);
  }
  async function cookieOf(origin) {
    try {
      return await host.cookies.get(origin);
    } catch {
      return '';
    }
  }
  async function setCookie(origin, value) {
    if (!value) return;
    try { await host.cookies.set(origin, value); } catch { /* 宿主会继续用请求头里的 Cookie。 */ }
  }
  async function requestHost(url, options = {}) {
    const headers = {...(options.headers || {})};
    let body = options.body;
    if (body !== undefined && typeof body !== 'string') {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json; charset=utf-8';
      body = JSON.stringify(body);
    }
    try {
      return await host.request({
        url,
        method: options.method || (body === undefined ? 'GET' : 'POST'),
        headers,
        ...(body !== undefined ? {body} : {}),
        ...(options.responseEncoding ? {responseEncoding: options.responseEncoding} : {}),
        ...(options.followRedirects !== undefined ? {followRedirects: options.followRedirects} : {}),
      });
    } catch (error) {
      if (error && typeof error.code === 'string') throw error;
      throw host.error('NETWORK_ERROR', '连接音乐服务失败，请检查网络后重试');
    }
  }
  function jsonOfResponse(response, label) {
    if (response.status === 401) throw host.error('AUTH_REQUIRED', '请先登录' + label + '账号');
    if (response.status === 403) throw host.error('ACCESS_DENIED', label + '拒绝了本次请求');
    if (response.status === 404) throw host.error('NOT_FOUND', label + '上没有找到该内容');
    if (response.status === 429) {
      const wait = retryAfterMs(response.headers);
      throw host.error('RATE_LIMITED', '请求过于频繁，请稍后重试', wait ? {retryAfterMs: wait} : undefined);
    }
    if (response.status < 200 || response.status >= 300) {
      throw host.error('HTTP_ERROR', label + '服务暂时不可用（HTTP ' + response.status + '）');
    }
    try {
      return JSON.parse(response.body);
    } catch {
      throw host.error('PARSE_ERROR', label + '返回的内容不是有效 JSON');
    }
  }
  async function getJson(url, headers, label) {
    const response = await requestHost(url, {method: 'GET', headers});
    return jsonOfResponse(response, label);
  }

  // ---------- LX 音源兼容层 ----------

  const LX_STATE_KEY = 'lx.state.v1';
  const LX_PLATFORM_KEYS = {netease: 'wy', qq: 'tx'};
  let lxRuntimeCache = null;
  let lxEnsurePromise = null;
  let lxAesSbox = null;

  function lxMeta(script) {
    const text = String(script || '');
    const read = key => {
      const match = new RegExp('@' + key + '[ \\t]+([^\\r\\n]+)').exec(text);
      return match ? oneLine(match[1], 160) : '';
    };
    return {
      name: read('name') || 'LX音源',
      description: read('description'),
      version: read('version') || '1.0.0',
      author: read('author'),
      homepage: read('homepage'),
      rawScript: text,
    };
  }
  function lxMetaStored(meta) {
    return {
      name: meta.name,
      description: meta.description,
      version: meta.version,
      author: meta.author,
      homepage: meta.homepage,
    };
  }
  function lxUtf8Bytes(text) {
    const source = String(text);
    const out = [];
    for (let i = 0; i < source.length; i += 1) {
      let code = source.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < source.length) {
        const low = source.charCodeAt(i + 1);
        if (low >= 0xDC00 && low <= 0xDFFF) {
          code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
          i += 1;
        }
      }
      if (code < 0x80) out.push(code);
      else if (code < 0x800) out.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
      else if (code < 0x10000) out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      else out.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
    }
    return new Uint8Array(out);
  }
  function lxUtf8Text(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length;) {
      const first = bytes[i++];
      if (first < 0x80) { out += String.fromCharCode(first); continue; }
      let code = 0;
      let need = 0;
      if ((first & 0xE0) === 0xC0) { code = first & 0x1F; need = 1; }
      else if ((first & 0xF0) === 0xE0) { code = first & 0x0F; need = 2; }
      else if ((first & 0xF8) === 0xF0) { code = first & 0x07; need = 3; }
      else { out += '\uFFFD'; continue; }
      if (i + need > bytes.length) { out += '\uFFFD'; break; }
      let valid = true;
      for (let j = 0; j < need; j += 1) {
        const next = bytes[i + j];
        if ((next & 0xC0) !== 0x80) { valid = false; break; }
        code = (code << 6) | (next & 0x3F);
      }
      if (!valid) { out += '\uFFFD'; continue; }
      i += need;
      if (code <= 0xFFFF) out += String.fromCharCode(code);
      else {
        code -= 0x10000;
        out += String.fromCharCode(0xD800 + (code >> 10), 0xDC00 + (code & 0x3FF));
      }
    }
    return out;
  }
  function lxBase64Encode(bytes) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const a = bytes[i];
      const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
      const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)];
      out += i + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=';
      out += i + 2 < bytes.length ? alphabet[c & 63] : '=';
    }
    return out;
  }
  function lxBase64Decode(text) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const clean = String(text).replace(/[^A-Za-z0-9+/=_-]/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const out = [];
    let buffer = 0;
    let bits = 0;
    for (let i = 0; i < clean.length; i += 1) {
      const ch = clean[i];
      if (ch === '=') break;
      const value = alphabet.indexOf(ch);
      if (value < 0) continue;
      buffer = (buffer << 6) | value;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((buffer >> bits) & 0xFF);
      }
    }
    return new Uint8Array(out);
  }
  function lxHexEncode(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  }
  function lxHexDecode(text) {
    const clean = String(text).replace(/[^0-9A-Fa-f]/g, '');
    const out = new Uint8Array(Math.floor(clean.length / 2));
    for (let i = 0; i < out.length; i += 1) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  function lxBytes(input, format = 'utf8') {
    if (input instanceof Uint8Array) return new Uint8Array(input);
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (Array.isArray(input)) return Uint8Array.from(input);
    if (typeof input === 'string') {
      const encoding = String(format || 'utf8').toLowerCase();
      if (encoding === 'base64') return lxBase64Decode(input);
      if (encoding === 'hex') return lxHexDecode(input);
      return lxUtf8Bytes(input);
    }
    if (input === undefined || input === null) return new Uint8Array();
    return lxUtf8Bytes(String(input));
  }
  function lxMakeBuffer(input) {
    const bytes = lxBytes(input);
    bytes.toString = function toString(format) {
      const encoding = String(format || 'utf8').toLowerCase();
      if (encoding === 'base64') return lxBase64Encode(this);
      if (encoding === 'hex') return lxHexEncode(this);
      return lxUtf8Text(this);
    };
    return bytes;
  }
  function lxBufferToString(input, format) {
    return lxMakeBuffer(input).toString(format || 'utf8');
  }
  function lxRotl8(value, shift) {
    return ((value << shift) | (value >> (8 - shift))) & 0xFF;
  }
  function lxGfMul(a, b) {
    let result = 0;
    let x = a;
    let y = b;
    for (let i = 0; i < 8; i += 1) {
      if (y & 1) result ^= x;
      const high = x & 0x80;
      x = (x << 1) & 0xFF;
      if (high) x ^= 0x1B;
      y >>= 1;
    }
    return result;
  }
  function lxAesTables() {
    if (lxAesSbox) return lxAesSbox;
    const sbox = new Uint8Array(256);
    for (let i = 0; i < 256; i += 1) {
      let inverse = 0;
      if (i) {
        let base = i;
        let power = 254;
        let result = 1;
        while (power) {
          if (power & 1) result = lxGfMul(result, base);
          base = lxGfMul(base, base);
          power >>= 1;
        }
        inverse = result;
      }
      sbox[i] = inverse ^ lxRotl8(inverse, 1) ^ lxRotl8(inverse, 2)
        ^ lxRotl8(inverse, 3) ^ lxRotl8(inverse, 4) ^ 0x63;
    }
    lxAesSbox = sbox;
    return sbox;
  }
  function lxAesExpandKey(key) {
    const sbox = lxAesTables();
    const expanded = new Uint8Array(176);
    expanded.set(key);
    let generated = 16;
    let rcon = 1;
    while (generated < 176) {
      const temp = [
        expanded[generated - 4], expanded[generated - 3],
        expanded[generated - 2], expanded[generated - 1],
      ];
      if (generated % 16 === 0) {
        const first = temp[0];
        temp[0] = sbox[temp[1]] ^ rcon;
        temp[1] = sbox[temp[2]];
        temp[2] = sbox[temp[3]];
        temp[3] = sbox[first];
        rcon = lxGfMul(rcon, 2);
      }
      for (let i = 0; i < 4; i += 1) expanded[generated + i] = expanded[generated - 16 + i] ^ temp[i];
      generated += 4;
    }
    return expanded;
  }
  function lxAesAddRoundKey(state, key, offset) {
    for (let i = 0; i < 16; i += 1) state[i] ^= key[offset + i];
  }
  function lxAesSubBytes(state) {
    const sbox = lxAesTables();
    for (let i = 0; i < 16; i += 1) state[i] = sbox[state[i]];
  }
  function lxAesShiftRows(state) {
    const copy = new Uint8Array(state);
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) state[row + 4 * col] = copy[row + 4 * ((col + row) & 3)];
    }
  }
  function lxAesMixColumns(state) {
    for (let col = 0; col < 4; col += 1) {
      const index = 4 * col;
      const a0 = state[index];
      const a1 = state[index + 1];
      const a2 = state[index + 2];
      const a3 = state[index + 3];
      state[index] = lxGfMul(a0, 2) ^ lxGfMul(a1, 3) ^ a2 ^ a3;
      state[index + 1] = a0 ^ lxGfMul(a1, 2) ^ lxGfMul(a2, 3) ^ a3;
      state[index + 2] = a0 ^ a1 ^ lxGfMul(a2, 2) ^ lxGfMul(a3, 3);
      state[index + 3] = lxGfMul(a0, 3) ^ a1 ^ a2 ^ lxGfMul(a3, 2);
    }
  }
  function lxAesEncryptBlock(block, expanded) {
    const state = new Uint8Array(block);
    lxAesAddRoundKey(state, expanded, 0);
    for (let round = 1; round < 10; round += 1) {
      lxAesSubBytes(state);
      lxAesShiftRows(state);
      lxAesMixColumns(state);
      lxAesAddRoundKey(state, expanded, round * 16);
    }
    lxAesSubBytes(state);
    lxAesShiftRows(state);
    lxAesAddRoundKey(state, expanded, 160);
    return state;
  }
  function lxAesEncrypt(buffer, mode, key, iv) {
    const keyBytes = lxBytes(key, typeof key === 'string' ? 'utf8' : 'utf8');
    if (keyBytes.length < 16) throw host.error('BAD_INPUT', 'LX AES key 至少需要 16 字节');
    const key16 = keyBytes.slice(0, 16);
    const expanded = lxAesExpandKey(key16);
    const input = lxBytes(buffer);
    const padding = 16 - (input.length % 16);
    const padded = new Uint8Array(input.length + padding);
    padded.set(input);
    padded.fill(padding, input.length);
    const useCbc = /cbc/i.test(String(mode || ''));
    const vector = useCbc ? lxBytes(iv) : null;
    if (useCbc && vector.length < 16) throw host.error('BAD_INPUT', 'LX AES CBC iv 至少需要 16 字节');
    let previous = useCbc ? vector.slice(0, 16) : null;
    const output = new Uint8Array(padded.length);
    for (let offset = 0; offset < padded.length; offset += 16) {
      const block = padded.slice(offset, offset + 16);
      if (useCbc) for (let i = 0; i < 16; i += 1) block[i] ^= previous[i];
      const encrypted = lxAesEncryptBlock(block, expanded);
      output.set(encrypted, offset);
      if (useCbc) previous = encrypted;
    }
    return lxMakeBuffer(output);
  }
  function lxMd5(input) {
    const bytes = lxBytes(input);
    const paddedLength = (((bytes.length + 8) >> 6) + 1) << 6;
    const padded = new Uint8Array(paddedLength);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const bitLength = bytes.length * 8;
    padded[paddedLength - 8] = bitLength & 0xFF;
    padded[paddedLength - 7] = (bitLength >>> 8) & 0xFF;
    padded[paddedLength - 6] = (bitLength >>> 16) & 0xFF;
    padded[paddedLength - 5] = (bitLength >>> 24) & 0xFF;
    const shifts = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    const constants = [];
    for (let i = 0; i < 64; i += 1) {
      constants.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
    }
    let a0 = 0x67452301;
    let b0 = 0xEFCDAB89;
    let c0 = 0x98BADCFE;
    let d0 = 0x10325476;
    for (let offset = 0; offset < padded.length; offset += 64) {
      const words = new Uint32Array(16);
      for (let i = 0; i < 16; i += 1) {
        const p = offset + i * 4;
        words[i] = (padded[p] | (padded[p + 1] << 8) | (padded[p + 2] << 16) | (padded[p + 3] << 24)) >>> 0;
      }
      let a = a0;
      let b = b0;
      let c = c0;
      let d = d0;
      for (let i = 0; i < 64; i += 1) {
        let f;
        let g;
        if (i < 16) { f = (b & c) | (~b & d); g = i; }
        else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) & 15; }
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) & 15; }
        else { f = c ^ (b | ~d); g = (7 * i) & 15; }
        const sum = (a + (f >>> 0) + constants[i] + words[g]) >>> 0;
        const rotated = ((sum << shifts[i]) | (sum >>> (32 - shifts[i]))) >>> 0;
        a = d;
        d = c;
        c = b;
        b = (b + rotated) >>> 0;
      }
      a0 = (a0 + a) >>> 0;
      b0 = (b0 + b) >>> 0;
      c0 = (c0 + c) >>> 0;
      d0 = (d0 + d) >>> 0;
    }
    const result = new Uint8Array(16);
    const values = [a0, b0, c0, d0];
    for (let i = 0; i < 4; i += 1) {
      result[i * 4] = values[i] & 0xFF;
      result[i * 4 + 1] = (values[i] >>> 8) & 0xFF;
      result[i * 4 + 2] = (values[i] >>> 16) & 0xFF;
      result[i * 4 + 3] = (values[i] >>> 24) & 0xFF;
    }
    return lxHexEncode(result);
  }
  function lxDerValue(bytes, position) {
    if (position >= bytes.length) return null;
    const tag = bytes[position];
    let length = bytes[position + 1];
    let cursor = position + 2;
    if (length & 0x80) {
      const count = length & 0x7F;
      length = 0;
      for (let i = 0; i < count; i += 1) length = (length << 8) | bytes[cursor + i];
      cursor += count;
    }
    return {tag, start: cursor, length, end: cursor + length};
  }
  function lxDerInteger(bytes, value) {
    let offset = value.start;
    while (offset < value.end && bytes[offset] === 0) offset += 1;
    return BigInt('0x' + (lxHexEncode(bytes.slice(offset, value.end)) || '0'));
  }
  function lxRsaEncrypt(buffer, key) {
    if (typeof BigInt !== 'function') throw host.error('UNSUPPORTED_METHOD', '当前运行时缺少 BigInt，LX RSA 不可用');
    const pem = String(key || '');
    const match = /-----BEGIN (RSA PUBLIC KEY|PUBLIC KEY)-----([\s\S]+?)-----END \1-----/.exec(pem);
    if (!match) throw host.error('BAD_INPUT', 'LX RSA 公钥格式无法识别');
    const der = lxBase64Decode(match[2].replace(/\s+/g, ''));
    const root = lxDerValue(der, 0);
    if (!root || root.tag !== 0x30) throw host.error('BAD_INPUT', 'LX RSA 公钥 DER 无效');
    let rsa;
    if (match[1] === 'RSA PUBLIC KEY') {
      rsa = root;
    } else {
      const algorithm = lxDerValue(der, root.start);
      const bitString = algorithm ? lxDerValue(der, algorithm.end) : null;
      if (!bitString || bitString.tag !== 0x03) throw host.error('BAD_INPUT', 'LX RSA 公钥缺少 BIT STRING');
      rsa = lxDerValue(der, bitString.start + 1);
    }
    if (!rsa || rsa.tag !== 0x30) throw host.error('BAD_INPUT', 'LX RSA 公钥缺少 RSAPublicKey');
    const modulusValue = lxDerValue(der, rsa.start);
    const exponentValue = modulusValue ? lxDerValue(der, modulusValue.end) : null;
    if (!modulusValue || !exponentValue) throw host.error('BAD_INPUT', 'LX RSA 公钥缺少模数');
    const modulus = lxDerInteger(der, modulusValue);
    const exponent = lxDerInteger(der, exponentValue);
    const size = Math.ceil(modulus.toString(16).length / 2);
    const input = lxBytes(buffer);
    if (input.length > size) throw host.error('BAD_INPUT', 'LX RSA 输入过长');
    const block = new Uint8Array(size);
    block.set(input, size - input.length);
    let value = BigInt(0);
    for (let i = 0; i < block.length; i += 1) value = (value << BigInt(8)) | BigInt(block[i]);
    let result = BigInt(1);
    let base = value % modulus;
    let power = exponent;
    while (power > BigInt(0)) {
      if (power & BigInt(1)) result = (result * base) % modulus;
      base = (base * base) % modulus;
      power >>= BigInt(1);
    }
    const output = new Uint8Array(size);
    let remaining = result;
    for (let i = size - 1; i >= 0; i -= 1) {
      output[i] = Number(remaining & BigInt(0xFF));
      remaining >>= BigInt(8);
    }
    return lxMakeBuffer(output);
  }
  function lxRequestShim(url, options = {}, callback) {
    const method = String(options.method || 'GET').toUpperCase();
    const headers = { ...(options.headers || {}) };
    if (!Object.keys(headers).some(key => key.toLowerCase() === 'user-agent')) {
      headers['User-Agent'] = QQ_WEB_UA;
    }
    let body;
    const form = options.form !== undefined ? options.form : options.formData;
    if (form !== undefined) {
      body = typeof form === 'string' ? form : form instanceof Uint8Array ? lxUtf8Text(form) : encodeForm(form);
      if (!Object.keys(headers).some(key => key.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    } else if (options.body !== undefined) {
      body = typeof options.body === 'string' ? options.body
        : options.body instanceof Uint8Array ? lxUtf8Text(options.body) : JSON.stringify(options.body);
    }
    let cancelled = false;
    let done = false;
    const finish = (error, response, parsed) => {
      if (done || cancelled) return;
      done = true;
      if (typeof callback === 'function') callback(error, response, parsed);
    };
    const timeout = Number(options.timeout);
    if (Number.isFinite(timeout) && timeout > 0) {
      const deadline = Date.now() + Math.min(30000, Math.max(1000, timeout));
      const watchdog = async () => {
        while (!done && Date.now() < deadline) await host.sleep(200);
        if (!done) finish(new Error('LX request timeout'), null, null);
      };
      watchdog().catch(() => {});
    }
    const requestOptions = {
      method,
      headers,
      ...(body !== undefined && method !== 'GET' && method !== 'HEAD' ? {body} : {}),
    };
    Promise.resolve(requestHost(url, requestOptions)).then(response => {
      const raw = typeof response.body === 'string' ? response.body : '';
      let parsed = raw;
      try { parsed = JSON.parse(raw); } catch { /* 保持原始文本。 */ }
      const result = {
        statusCode: response.status,
        statusMessage: '',
        headers: response.headers || {},
        bytes: raw.length,
        raw,
        body: parsed,
      };
      finish(null, result, parsed);
    }).catch(error => {
      const denied = error && error.code === 'PERMISSION_DENIED';
      finish(denied
        ? host.error('PERMISSION_DENIED', 'LX 音源请求的域名或请求头未获授权，请在插件详情开启「单插件信任 / 宽松网络模式」后重试')
        : error, null, null);
    });
    return () => {
      cancelled = true;
      done = true;
    };
  }
  function lxRandomBytes(size) {
    const length = Math.max(0, Math.floor(Number(size) || 0));
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    return lxMakeBuffer(bytes);
  }
  async function lxCreateRuntime(script) {
    const meta = lxMeta(script);
    let requestHandler = null;
    let initedReady = false;
    let initedData = null;
    let initedError = null;
    const timers = new Map();
    let timerId = 0;
    const setTimeoutShim = (fn, ms, ...args) => {
      const id = ++timerId;
      const entry = {cancelled: false};
      timers.set(id, entry);
      Promise.resolve(host.sleep(Math.min(10000, Math.max(0, Number(ms) || 0)))).then(() => {
        if (entry.cancelled) return;
        timers.delete(id);
        try { if (typeof fn === 'function') fn(...args); } catch { /* 脚本定时器异常不影响主流程。 */ }
      }).catch(() => { timers.delete(id); });
      return id;
    };
    const clearTimeoutShim = id => {
      const entry = timers.get(id);
      if (entry) {
        entry.cancelled = true;
        timers.delete(id);
      }
    };
    const lxConsole = {log() {}, info() {}, warn() {}, error() {}, debug() {}};
    const lx = {
      EVENT_NAMES: {
        request: 'request',
        inited: 'inited',
        updateAlert: 'updateAlert',
        updateInfo: 'updateInfo',
      },
      version: '2.0.0',
      env: 'mobile',
      currentScriptInfo: meta,
      on(eventName, handler) {
        if (eventName === 'request' && typeof handler === 'function') requestHandler = handler;
      },
      send(eventName, data) {
        if (eventName === 'inited') {
          const payload = data && typeof data === 'object' ? data : {};
          if (payload.status === false) {
            initedError = host.error('SOURCE_ERROR', oneLine(payload.message, 160) || 'LX 音源初始化失败');
            initedReady = true;
          } else {
            initedData = payload;
            initedReady = true;
          }
        }
      },
      request: lxRequestShim,
      utils: {
        buffer: {
          from: (input, format) => lxMakeBuffer(lxBytes(input, format)),
          bufToString: (input, format) => lxBufferToString(input, format),
        },
        crypto: {
          aesEncrypt: (buffer, mode, key, iv) => lxAesEncrypt(buffer, mode, key, iv),
          rsaEncrypt: (buffer, key) => lxRsaEncrypt(buffer, key),
          randomBytes: size => lxRandomBytes(size),
          md5: input => lxMd5(input),
        },
        zlib: {
          inflate: async input => {
            const encoded = lxBase64Encode(lxBytes(input));
            const inflated = await host.crypto.zlibInflate(encoded, 'base64');
            return lxMakeBuffer(lxBase64Decode(inflated));
          },
          deflate: async input => {
            const encoded = lxBase64Encode(lxBytes(input));
            const deflated = await host.crypto.zlibDeflate(encoded, 'base64');
            return lxMakeBuffer(lxBase64Decode(deflated));
          },
        },
      },
    };
    const realGlobal = typeof globalThis !== 'undefined' ? globalThis : {};
    let scope;
    if (typeof Proxy === 'function') {
      scope = new Proxy(realGlobal, {
        get(target, property) {
          if (property === 'lx') return lx;
          if (property === 'globalThis' || property === 'window' || property === 'self') return scope;
          if (property === 'setTimeout') return setTimeoutShim;
          if (property === 'clearTimeout') return clearTimeoutShim;
          if (property === 'console') return lxConsole;
          const value = target[property];
          return typeof value === 'function' ? value.bind(target) : value;
        },
        set(target, property, value) {
          if (property === 'lx') return true;
          target[property] = value;
          return true;
        },
      });
    } else {
      scope = {
        lx,
        globalThis: null,
        window: null,
        self: null,
        setTimeout: setTimeoutShim,
        clearTimeout: clearTimeoutShim,
        console: lxConsole,
      };
      scope.globalThis = scope;
      scope.window = scope;
      scope.self = scope;
    }
    try {
      const runner = new Function('globalThis', 'window', 'self', script + '\n//# sourceURL=lx-source.js');
      runner.call(scope, scope, scope, scope);
    } catch (error) {
      throw host.error('SOURCE_ERROR', 'LX 音源脚本执行失败：' + oneLine(error && error.message || String(error), 200));
    }
    for (let attempt = 0; attempt < 50 && !initedReady; attempt += 1) {
      await host.sleep(100);
    }
    if (initedError) throw initedError;
    if (!initedReady) throw host.error('SOURCE_ERROR', 'LX 音源初始化超时（没有收到 inited 事件）');
    const inited = initedData;
    if (!requestHandler) throw host.error('SOURCE_ERROR', 'LX 音源没有注册 request 事件');
    const sources = inited && inited.sources && typeof inited.sources === 'object' ? inited.sources : null;
    if (!sources || !Object.keys(sources).length) throw host.error('SOURCE_ERROR', 'LX 音源初始化没有声明 sources');
    return {handler: requestHandler, sources, meta, inited, timers};
  }
  function lxQualitysOf(sourceInfo) {
    const qualitys = sourceInfo && Array.isArray(sourceInfo.qualitys) ? sourceInfo.qualitys : [];
    return qualitys.filter(value => ['128k', '320k', 'flac', 'flac24bit'].includes(value));
  }
  function lxPickQuality(available, level) {
    const preferences = {
      standard: ['128k'],
      higher: ['320k', '128k'],
      exhigh: ['320k', 'flac', '128k'],
      lossless: ['flac', 'flac24bit', '320k', '128k'],
    };
    const wanted = preferences[level] || preferences.standard;
    for (const quality of wanted) {
      if (available.includes(quality)) return quality;
    }
    return available[0] || '128k';
  }
  function lxSupports(runtime, platform) {
    const key = LX_PLATFORM_KEYS[platform];
    if (!key || !runtime || !runtime.sources) return false;
    const info = runtime.sources[key];
    if (!info || !Array.isArray(info.actions) || !info.actions.includes('musicUrl')) return false;
    return lxQualitysOf(info).length > 0;
  }
  function lxResultUrl(result) {
    if (typeof result === 'string') return result;
    if (result && typeof result === 'object' && typeof result.url === 'string') return result.url;
    return '';
  }
  function lxAllowedUrl(raw) {
    const url = httpsUrl(raw);
    if (!url || !/^https:\/\//i.test(url)) throw host.error('SOURCE_ERROR', 'LX 音源没有返回有效的 HTTPS 播放地址');
    if (!host.runtime.unrestricted && !declaredHost(url)) {
      throw host.error('PERMISSION_DENIED', 'LX 音源返回的域名不在插件权限内，请在插件详情开启「单插件信任 / 宽松网络模式」后重试');
    }
    return url;
  }
  function lxSettingsOf(input) {
    return input && input.settings && typeof input.settings === 'object' ? input.settings : {};
  }
  function lxModeOf(input) {
    const raw = lxSettingsOf(input).lxMode;
    return raw === 'prefer' || raw === 'off' ? raw : 'fallback';
  }
  function lxSelfTestEnabled(input) {
    const raw = lxSettingsOf(input).lxSelfTest;
    return raw !== false && raw !== 'false' && raw !== '0';
  }
  function lxMusicInfo(platform, rawSong, item) {
    const key = LX_PLATFORM_KEYS[platform];
    const durationMs = platform === 'netease'
      ? Number(rawSong && rawSong.dt) || 0
      : (qqDuration(rawSong) || 0);
    const mid = platform === 'netease'
      ? String(rawSong && rawSong.id)
      : (qqSongMid(rawSong) || String(rawSong && rawSong.mid) || '');
    const numericId = platform === 'netease'
      ? String(rawSong && rawSong.id)
      : String(qqSongId(rawSong) || '');
    const albumName = platform === 'netease' ? albumOf(rawSong) : qqAlbumName(rawSong);
    const albumId = platform === 'netease'
      ? String(rawSong && rawSong.al && rawSong.al.id || '')
      : String(rawSong && rawSong.album && rawSong.album.id || '');
    const albumMid = platform === 'netease'
      ? albumId
      : String(rawSong && rawSong.album && (rawSong.album.mid || rawSong.album.albumMID) || '');
    const mediaMid = platform === 'qq'
      ? (oneLine(rawSong && rawSong.file && rawSong.file.media_mid, 80) || mid)
      : mid;
    return {
      id: mid,
      songmid: mid,
      songid: numericId,
      songId: numericId,
      source: key,
      name: item && item.title || '',
      singer: item && Array.isArray(item.authors) ? item.authors.join(' / ') : '',
      albumName,
      albumId,
      albumMid,
      strMediaMid: mediaMid,
      duration: Math.round(durationMs / 1000),
      interval: Math.round(durationMs / 1000),
      ...(platform === 'qq' ? {copyrightId: numericId} : {}),
      meta: {songId: numericId, albumId, strMediaMid: mediaMid},
    };
  }
  async function lxSelfTest(runtime, input) {
    const query = oneLine(lxSettingsOf(input).lxTestQuery, 100) || '周杰伦';
    let lastError = null;
    for (const platform of ['netease', 'qq']) {
      if (!lxSupports(runtime, platform)) continue;
      let searchResult;
      try {
        searchResult = platform === 'netease'
          ? await searchNetease({...input, filter: {type: 'song'}}, query, 1, '')
          : await searchQqPlatform({...input, filter: {type: 'song'}}, query, 1, 'song', '');
      } catch (error) {
        lastError = error;
        continue;
      }
      const items = (searchResult.items || [])
        .filter(item => item && item.kind === 'song')
        .slice(0, 3);
      if (!items.length) {
        lastError = host.error('NOT_FOUND', 'LX 自测搜索没有返回歌曲');
        continue;
      }
      for (const item of items) {
        try {
          let raw;
          let full;
          if (platform === 'netease') {
            const parsed = parseAnyItemId(item.id);
            const songs = await songDetails([String(parsed.id)]);
            raw = songs.find(row => row && String(row.id) === String(parsed.id));
            if (!raw) throw host.error('NOT_FOUND', 'LX 自测歌曲详情为空');
            full = songItem(raw, item.cover && item.cover.url);
            const lyricsData = await api('/api/song/lyric?id=' + parsed.id + '&lv=-1&kv=-1&tv=-1&rv=-1');
            const lyric = lyricsData && lyricsData.lrc && typeof lyricsData.lrc.lyric === 'string' ? lyricsData.lrc.lyric : '';
            if (!lyric.trim()) throw host.error('NOT_FOUND', 'LX 自测歌曲没有歌词');
          } else {
            const parsed = parseAnyItemId(item.id);
            raw = await qqGetSong(parsed.id);
            full = qqSongItem(raw, item.cover && item.cover.url);
            const lyric = await qqLyrics(parsed.id);
            if (!lyric.lyric || !lyric.lyric.trim()) throw host.error('NOT_FOUND', 'LX 自测歌曲没有歌词');
          }
          const key = LX_PLATFORM_KEYS[platform];
          const quality = lxPickQuality(lxQualitysOf(runtime.sources[key]), 'standard');
          const musicInfo = lxMusicInfo(platform, raw, full);
          const result = await runtime.handler({
            source: key,
            action: 'musicUrl',
            info: {type: quality, musicInfo},
          });
          const url = lxAllowedUrl(lxResultUrl(result));
          return {
            ok: true,
            query,
            platform,
            itemId: full.id,
            title: full.title,
            artist: full.artist || '',
            sourceKey: key,
            sourceName: runtime.sources[key].name || key,
            quality,
            url,
            tested: {search: true, detail: true, lyrics: true, musicUrl: true},
          };
        } catch (error) {
          lastError = error;
        }
      }
    }
    throw lastError || host.error('SOURCE_ERROR', 'LX 音源没有声明 wy / tx 源，无法接入当前三个音乐平台');
  }
  async function lxScriptText(input) {
    const settings = lxSettingsOf(input);
    const inline = typeof settings.lxScript === 'string' ? settings.lxScript.trim() : '';
    if (inline) return {script: inline, fingerprintSource: 'inline\n' + inline, url: ''};
    const rawUrl = typeof settings.lxScriptUrl === 'string' ? settings.lxScriptUrl.trim() : '';
    if (!rawUrl) return null;
    const response = await requestHost(httpsUrl(rawUrl), {
      method: 'GET',
      headers: {'User-Agent': host.runtime.userAgent || QQ_WEB_UA},
    });
    if (response.status < 200 || response.status >= 300) {
      throw host.error('SOURCE_ERROR', 'LX 音源脚本下载失败（HTTP ' + response.status + '）');
    }
    const script = typeof response.body === 'string' ? response.body.trim() : '';
    if (!script) throw host.error('SOURCE_ERROR', 'LX 音源脚本地址返回了空内容');
    return {script, fingerprintSource: 'url\n' + rawUrl + '\n' + script, url: rawUrl};
  }
  async function lxEnsure(input) {
    const mode = lxModeOf(input);
    if (mode === 'off') return null;
    if (lxEnsurePromise) return lxEnsurePromise;
    lxEnsurePromise = (async () => {
      let source;
      try {
        source = await lxScriptText(input);
      } catch (error) {
        const settings = lxSettingsOf(input);
        const result = {ok: false, error: oneLine(error && error.message || String(error), 240)};
        try {
          const fingerprint = await host.crypto.sha1('load-failed\n'
            + (settings.lxScript || settings.lxScriptUrl || ''));
          await host.storage.set(LX_STATE_KEY, JSON.stringify({
            fingerprint, result: {...result, at: new Date().toISOString()},
          }));
        } catch { /* 保存失败不影响官方源回退。 */ }
        return {ok: false, result, runtime: null, mode};
      }
      if (!source) return null;
      const query = oneLine(lxSettingsOf(input).lxTestQuery, 100) || '周杰伦';
      const fingerprint = await host.crypto.sha1(source.fingerprintSource + '\n' + query
        + '\n' + (lxSelfTestEnabled(input) ? '1' : '0'));
      let stored = null;
      try {
        const raw = await host.storage.get(LX_STATE_KEY);
        if (raw) stored = JSON.parse(raw);
      } catch { /* 损坏的本地自检状态按未测试处理。 */ }
      if (!lxRuntimeCache || lxRuntimeCache.fingerprint !== fingerprint) {
        let runtime;
        try {
          runtime = await lxCreateRuntime(source.script);
        } catch (error) {
          const result = {ok: false, error: oneLine(error && error.message || String(error), 240)};
          await host.storage.set(LX_STATE_KEY, JSON.stringify({
            fingerprint, result: {...result, at: new Date().toISOString(), meta: lxMetaStored(lxMeta(source.script))},
          }));
          return {ok: false, result, runtime: null, mode};
        }
        lxRuntimeCache = {fingerprint, runtime, meta: lxMeta(source.script)};
      }
      let result;
      const freshFailure = stored && stored.result && stored.result.at
        ? Date.now() - Date.parse(stored.result.at) < 300000
        : false;
      if (stored && stored.fingerprint === fingerprint && stored.result
        && (stored.result.ok || freshFailure || !lxSelfTestEnabled(input))) {
        result = stored.result;
      } else if (!lxSelfTestEnabled(input)) {
        result = {
          ok: true,
          skipped: true,
          meta: lxMetaStored(lxRuntimeCache.meta),
          sources: Object.keys(lxRuntimeCache.runtime.sources),
        };
        await host.storage.set(LX_STATE_KEY, JSON.stringify({
          fingerprint, result: {...result, at: new Date().toISOString()},
        }));
      } else {
        try {
          result = await lxSelfTest(lxRuntimeCache.runtime, input);
        } catch (error) {
          result = {ok: false, error: oneLine(error && error.message || String(error), 240)};
        }
        await host.storage.set(LX_STATE_KEY, JSON.stringify({
          fingerprint,
          result: {...result, at: new Date().toISOString(), meta: lxMetaStored(lxRuntimeCache.meta)},
        }));
      }
      return {
        ok: Boolean(result && result.ok),
        result,
        runtime: lxRuntimeCache.runtime,
        mode,
      };
    })().finally(() => { lxEnsurePromise = null; });
    return lxEnsurePromise;
  }
  async function lxStatusSummary(input) {
    const settings = lxSettingsOf(input);
    if (!(typeof settings.lxScript === 'string' && settings.lxScript.trim())
      && !(typeof settings.lxScriptUrl === 'string' && settings.lxScriptUrl.trim())) return '';
    if (lxModeOf(input) === 'off') return 'LX音源：已关闭';
    let state = null;
    try {
      const raw = await host.storage.get(LX_STATE_KEY);
      if (raw) state = JSON.parse(raw);
    } catch { /* 忽略。 */ }
    if (!state || !state.result) return 'LX音源：待自检';
    if (state.result.skipped) return 'LX音源：已加载（未自检）';
    if (state.result.ok) return 'LX音源：自检通过（搜索/详情/歌词/取链）';
    return 'LX音源：自检失败 · ' + oneLine(state.result.error || '未知错误', 120);
  }
  async function lxResolveSong(runtime, platform, rawSong, item, level) {
    if (!runtime || !lxSupports(runtime, platform) || !rawSong || !item) return null;
    const key = LX_PLATFORM_KEYS[platform];
    const sourceInfo = runtime.sources[key];
    const quality = lxPickQuality(lxQualitysOf(sourceInfo), level);
    const musicInfo = lxMusicInfo(platform, rawSong, item);
    const result = await runtime.handler({
      source: key,
      action: 'musicUrl',
      info: {type: quality, musicInfo},
    });
    const url = lxAllowedUrl(lxResultUrl(result));
    const headers = result && typeof result === 'object' && result.headers && typeof result.headers === 'object'
      ? result.headers : undefined;
    return {
      id: 'lx:' + key,
      label: oneLine('LX音源 · ' + (sourceInfo.name || key) + ' · ' + (LEVEL_NAMES[level] || '在线播放'), 100),
      url,
      mimeType: mimeOf(null, url),
      expiresAt: null,
      ...(headers ? {headers} : {}),
    };
  }
  function lxSupportsAny(runtime) {
    return Boolean(runtime && ['netease', 'qq'].some(platform => lxSupports(runtime, platform)));
  }
  function lxReadyUsable(lxReady) {
    return Boolean(lxReady && lxReady.ok && lxReady.runtime && lxSupportsAny(lxReady.runtime));
  }
  async function lxAnyPlatformLoggedIn() {
    for (const platform of PLATFORM_ORDER) {
      if (await loggedInPlatform(platform)) return true;
    }
    return false;
  }
  async function lxShouldPrefer(lxReady, platform, lxItem) {
    if (!lxReady || !lxReady.ok || !lxReady.runtime) return false;
    if (lxReady.mode === 'prefer') return true;
    if (lxReady.mode === 'off') return false;
    if (lxItem) return true;
    return !(await loggedInPlatform(platform));
  }
  function lxDisplayItem(item) {
    if (!item || typeof item !== 'object') return null;
    const original = String(item.id || '');
    if (!original) return null;
    const already = /^lx:/i.test(original);
    const originalId = already ? original.slice(3) : original;
    return {
      ...item,
      id: already ? original : 'lx:' + original,
      sourceName: 'LX音源',
      subSourceId: 'lx',
      subSource: 'lx',
      siteName: 'LX音源',
      metadata: {
        ...(item.metadata && typeof item.metadata === 'object' ? item.metadata : {}),
        lxSource: true,
        lxOriginalId: originalId,
        lxOriginalPlatform: item.metadata && item.metadata.platform
          ? item.metadata.platform : (item.subSourceId || ''),
        lxOriginalSourceName: item.sourceName || '',
      },
    };
  }
  function lxShuffle(items) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = out[i];
      out[i] = out[j];
      out[j] = temp;
    }
    return out;
  }
  function lxUniqueBySong(items) {
    const seen = new Set();
    const out = [];
    for (const item of items) {
      if (!item) continue;
      const title = String(item.title || '').toLowerCase().replace(/\s+/g, '');
      const artist = String(item.artist || (Array.isArray(item.authors) ? item.authors.join('/') : '')).toLowerCase().replace(/\s+/g, '');
      const key = title + '|' + artist;
      if (title && seen.has(key)) continue;
      if (title) seen.add(key);
      out.push(item);
    }
    return out;
  }
  async function latestLx(input, lxReady) {
    const page = pageOf(input);
    if (page > 1 || !lxReadyUsable(lxReady)) return {items: [], nextPage: null};
    const supported = ['netease', 'qq'].filter(platform => lxSupports(lxReady.runtime, platform));
    if (!supported.length) return {items: [], nextPage: null};
    const keywords = [
      '周杰伦', '林俊杰', '邓紫棋', '陈奕迅', '五月天', '孙燕姿',
      '王力宏', '毛不易', '许嵩', '张杰', '蔡依林', '周深',
      '薛之谦', '李荣浩', 'Beyond', '梁静茹', '陶喆', '张惠妹',
    ];
    const collected = [];
    for (let attempt = 0; attempt < 3 && collected.length < 30; attempt += 1) {
      const platform = supported[Math.floor(Math.random() * supported.length)];
      const keyword = keywords[Math.floor(Math.random() * keywords.length)];
      try {
        const result = platform === 'netease'
          ? await searchNetease({...input, filter: {type: 'song'}}, keyword, 1, '')
          : await searchQqPlatform({...input, filter: {type: 'song'}}, keyword, 1, 'song', '');
        for (const item of result.items || []) {
          if (item && item.kind === 'song') collected.push(item);
        }
      } catch { /* 换一个关键词再试。 */ }
    }
    let items = lxUniqueBySong(uniqueItems(collected.map(lxDisplayItem)));
    if (!items.length) {
      try {
        const fallback = supported.includes('netease') ? await latestNetease(input) : await latestQq(input);
        items = lxUniqueBySong(uniqueItems((fallback.items || []).filter(item => item && item.kind === 'song').map(lxDisplayItem)));
      } catch { /* 保持空列表，避免首页崩溃。 */ }
    }
    return {items: lxShuffle(items).slice(0, 30), nextPage: null};
  }
  async function searchLxPlatform(input, query, page, type, authorId, lxReady) {
    if (!lxReadyUsable(lxReady)) {
      throw host.error('SOURCE_ERROR', '请先在插件设置里导入可用的 LX 音源');
    }
    const supported = ['netease', 'qq'].filter(platform => lxSupports(lxReady.runtime, platform));
    if (!supported.length) {
      throw host.error('SOURCE_ERROR', 'LX 音源没有声明可接入的 wy / tx 源');
    }
    const entries = await Promise.all(supported.map(async platform => {
      try {
        const result = platform === 'netease'
          ? await searchNetease(input, query, page, authorId)
          : await searchQqPlatform(input, query, page, type, authorId);
        return {platform, result};
      } catch {
        return null;
      }
    }));
    const items = lxUniqueBySong(mergeSearchResults(entries, query, type).map(lxDisplayItem));
    const nextPage = entries.some(entry => entry && entry.result && entry.result.nextPage) ? page + 1 : null;
    return {items, nextPage};
  }
  function qqCookieMap(header) {
    const map = cookieMap(header);
    return {
      header,
      uin: String(map.get('uin') || map.get('qqmusic_uin') || map.get('wxuin') || '').replace(/[^0-9]/g, ''),
      key: String(map.get('qm_keyst') || map.get('qqmusic_key') || map.get('musickey') || ''),
      loginType: String(map.get('tmeLoginType') || map.get('login_type') || '6'),
    };
  }
  async function qqCookie() {
    const parts = [];
    for (const origin of ['https://y.qq.com/', 'https://u.y.qq.com/', 'https://c.y.qq.com/']) {
      const value = await cookieOf(origin);
      if (value) parts.push(value);
    }
    return qqCookieMap(parts.join('; '));
  }
  function hash33Seed(text, seed) {
    let hash = seed;
    for (let i = 0; i < text.length; i += 1) {
      hash = ((hash * 33) + text.charCodeAt(i)) >>> 0;
    }
    return hash & 0x7fffffff;
  }
  function hash33(text) {
    return hash33Seed(text, 5381);
  }
  function qqComm(mobile, cookie) {
    const comm = mobile
      ? {
          ct: 11, cv: 14090008, v: 14090008, chid: '10003505', tmeAppID: 'qqmusic',
          QIMEI: '', QIMEI36: '', OpenUDID: QQ_GUID, udid: QQ_GUID, OpenUDID2: QQ_GUID,
          aid: QQ_GUID, os_ver: '10', phonetype: 'MI 6', devicelevel: '29',
          newdevicelevel: '29', rom: 'xiaomi/sagit/sagit:10/QKQ1.200122.001:user/release-keys',
          tmeLoginType: Number(cookie.loginType) || 6,
        }
      : {ct: 19, cv: 2201, chid: '0', guid: QQ_GUID};
    if (cookie.uin) {
      if (mobile) comm.qq = cookie.uin;
      else comm.uin = cookie.uin;
    }
    if (cookie.key) {
      if (mobile) comm.authst = cookie.key;
      else comm.g_tk = hash33(cookie.key);
    }
    return comm;
  }
  function base64OfBytes(bytes) {
    const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const b0 = bytes[i];
      const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
      const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += table[b0 >> 2];
      out += table[((b0 & 3) << 4) | (b1 >> 4)];
      out += i + 1 < bytes.length ? table[((b1 & 15) << 2) | (b2 >> 6)] : '=';
      out += i + 2 < bytes.length ? table[b2 & 63] : '=';
    }
    return out;
  }
  async function qqSignText(text) {
    const sha = String(await host.crypto.sha1(text)).toUpperCase();
    const part1 = [23, 14, 6, 36, 16, 40, 7, 19]
      .filter(index => index < sha.length).map(index => sha[index]).join('');
    const part2 = [16, 1, 32, 12, 19, 27, 8, 5].map(index => sha[index]).join('');
    const scramble = [89, 39, 179, 150, 218, 82, 58, 252, 177, 52, 186, 123, 120, 64, 242, 133, 143, 161, 121, 179];
    const bytes = new Uint8Array(20);
    for (let i = 0; i < 20; i += 1) {
      bytes[i] = scramble[i] ^ parseInt(sha.slice(i * 2, i * 2 + 2), 16);
    }
    const encoded = base64OfBytes(bytes).replace(/[\/\\+=]/g, '');
    return ('zzc' + part1 + encoded + part2).toLowerCase();
  }
  function qqError(data, label) {
    const outer = data && data.code !== undefined ? Number(data.code) : 0;
    const inner = data && data.req_0 && data.req_0.code !== undefined ? Number(data.req_0.code) : 0;
    if (inner === 80120 || inner === 1000) throw host.error('AUTH_REQUIRED', '请先登录QQ音乐账号');
    if (outer && outer !== 0) throw host.error('HTTP_ERROR', label + '接口返回错误（代码 ' + outer + '）');
    if (inner && inner !== 0) throw host.error('HTTP_ERROR', label + '接口返回错误（代码 ' + inner + '）');
    return data && data.req_0 && data.req_0.data ? data.req_0.data : data;
  }
  async function qqPostSigned(req, label) {
    const cookie = await qqCookie();
    const body = {comm: qqComm(false, cookie), req_0: req};
    const text = JSON.stringify(body);
    const sign = await qqSignText(text);
    const headers = {
      'Content-Type': 'application/json',
      'User-Agent': QQ_WEB_UA,
      Referer: QQ_ORIGIN + '/',
      Origin: QQ_ORIGIN,
    };
    if (cookie.header) headers.Cookie = cookie.header;
    const response = await requestHost(QQ_MUSICS + '?sign=' + sign, {method: 'POST', headers, body: text});
    const data = jsonOfResponse(response, 'QQ音乐');
    return qqError(data, label || 'QQ音乐');
  }
  async function qqPostMobile(req, label) {
    const cookie = await qqCookie();
    const body = {comm: qqComm(true, cookie), req_0: req};
    const headers = {
      'Content-Type': 'application/json',
      'User-Agent': QQ_MOBILE_UA,
      Referer: QQ_ORIGIN + '/',
    };
    if (cookie.header) headers.Cookie = cookie.header;
    const response = await requestHost(QQ_API, {method: 'POST', headers, body: JSON.stringify(body)});
    const data = jsonOfResponse(response, 'QQ音乐');
    return qqError(data, label || 'QQ音乐');
  }
  async function qqSearchSigned(type, query, page, size = QQ_SEARCH_PAGE_SIZE) {
    const typeNumber = {song: 0, artist: 1, album: 2, playlist: 3}[type];
    const data = await qqPostSigned({
      module: 'music.search.SearchCgiService',
      method: 'DoSearchForQQMusicDesktop',
      param: {
        grp: 0,
        num_per_page: size,
        page_num: page,
        query,
        search_type: typeNumber,
        searchid: String(100000 + Math.floor(Math.random() * 900000)),
      },
    }, 'QQ音乐搜索');
    const body = data && data.body && typeof data.body === 'object' ? data.body : data;
    if (!body || typeof body !== 'object') return {rows: [], hasMore: false};
    let rows = [];
    if (type === 'song') rows = body.song && Array.isArray(body.song.list) ? body.song.list : [];
    else if (type === 'artist') rows = body.singer && Array.isArray(body.singer.list) ? body.singer.list : [];
    else if (type === 'album') rows = body.album && Array.isArray(body.album.list) ? body.album.list : [];
    else if (type === 'playlist') rows = body.songlist && Array.isArray(body.songlist.list) ? body.songlist.list : [];
    const meta = data && data.meta ? data.meta : {};
    const hasMore = Number(meta.nextpage) > 0 || rows.length >= size;
    return {rows, hasMore};
  }
  async function qqSearchLegacy(query, page, size = QQ_SEARCH_PAGE_SIZE) {
    const url = QQ_SEARCH_API + '?w=' + encodeURIComponent(query)
      + '&p=' + page + '&n=' + size
      + '&format=json&cr=1&new_json=1&aggr=1&lossless=0&t=0';
    const data = await getJson(url, {
      'User-Agent': QQ_WEB_UA,
      Referer: QQ_ORIGIN + '/',
    }, 'QQ音乐');
    const body = data && data.data && data.data.song && Array.isArray(data.data.song.list)
      ? data.data.song : null;
    const rows = body ? body.list : [];
    return {rows, hasMore: rows.length >= size || Number(data && data.data && data.data.song && data.data.song.totalnum) > page * size};
  }
  async function qqGetSong(mid) {
    const url = 'https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg?songmid='
      + encodeURIComponent(mid) + '&format=json&platform=yqq';
    const data = await getJson(url, {'User-Agent': QQ_WEB_UA, Referer: QQ_ORIGIN + '/'}, 'QQ音乐');
    const row = data && Array.isArray(data.data) ? data.data[0] : null;
    if (!row || String(row.mid || '') !== mid) throw host.error('NOT_FOUND', 'QQ音乐上没有找到该歌曲');
    return row;
  }
  async function qqGetAlbum(mid) {
    const url = 'https://c.y.qq.com/v8/fcg-bin/fcg_v8_album_info_cp.fcg?albummid='
      + encodeURIComponent(mid) + '&format=json';
    const data = await getJson(url, {'User-Agent': QQ_WEB_UA, Referer: QQ_ORIGIN + '/'}, 'QQ音乐');
    if (!data || !data.data || String(data.data.mid || '') !== mid) {
      throw host.error('NOT_FOUND', 'QQ音乐上没有找到该专辑');
    }
    return data.data;
  }
  async function qqGetPlaylist(id) {
    const data = await qqPostMobile({
      module: 'music.srfDissInfo.aiDissInfo',
      method: 'uniform_get_Dissinfo',
      param: {disstid: Number(id), userinfo: 0, tag: 0, is_pc: 1, guid: QQ_GUID},
    }, 'QQ音乐歌单');
    if (!data || !data.dirinfo || String(data.dirinfo.id || '') !== id) {
      throw host.error('NOT_FOUND', 'QQ音乐上没有找到该歌单');
    }
    return data;
  }
  async function qqGetArtist(mid) {
    try {
      const data = await qqPostSigned({
        module: 'music.musichallSinger.SingerInfoInter',
        method: 'GetSingerDetail',
        param: {singer_mids: [mid], group_singer: true, wiki_singer: false, ex_singer: true, pic: true, photos: false},
      }, 'QQ音乐歌手');
      const list = data && Array.isArray(data.singer_list) ? data.singer_list : [];
      const row = list.find(item => String(item.mid || item.singer_mid || '') === mid) || list[0];
      if (row) return row;
    } catch { /* 详情接口受限时用歌手歌曲反推名称。 */ }
    const songs = await qqArtistSongs(mid, 1, 1);
    const first = songs.rows[0] ? qqUnwrapSong(songs.rows[0]) : null;
    const singers = first && Array.isArray(first.singer) ? first.singer : [];
    const singer = singers.find(item => String(item.mid || '') === mid) || singers[0];
    if (!singer) throw host.error('NOT_FOUND', 'QQ音乐上没有找到该歌手');
    return {
      singerMID: mid,
      singerName: oneLine(singer.name, 200),
      singerPic: '',
      intro: '',
    };
  }
  async function qqArtistSongs(mid, page, size = 50) {
    const data = await qqPostSigned({
      module: 'musichall.song_list_server',
      method: 'GetSingerSongList',
      param: {singerMid: mid, order: 1, number: size, begin: (page - 1) * size},
    }, 'QQ音乐歌手歌曲');
    const rows = data && Array.isArray(data.song_list) ? data.song_list
      : data && Array.isArray(data.songList) ? data.songList : [];
    const total = Number(data && (data.total_num !== undefined ? data.total_num : data.totalNum));
    return {rows, hasMore: rows.length >= size || (Number.isFinite(total) && total > page * size)};
  }
  async function qqHotList(page, size = 30) {
    const data = await qqPostMobile({
      module: 'music.musicToplist.Toplist',
      method: 'GetDetail',
      param: {topid: 26, num: size},
    }, 'QQ音乐热歌榜');
    const rows = data && data.data && Array.isArray(data.data.song) ? data.data.song : [];
    const ids = rows.map(row => Number(row && row.songId)).filter(id => Number.isSafeInteger(id) && id > 0);
    if (!ids.length) return {rows: [], hasMore: false};
    const detail = await qqPostSigned({
      module: 'music.trackInfo.UniformRuleCtrl',
      method: 'CgiGetTrackInfo',
      param: {types: ids.map(() => 0), modify_stamp: ids.map(() => 0), ctx: 0, client: 1, ids},
    }, 'QQ音乐歌曲详情');
    const songs = detail && Array.isArray(detail.tracks) ? detail.tracks : [];
    return {rows: songs, hasMore: false};
  }
  async function qqDailySongs() {
    const data = await qqPostMobile({
      module: 'music.srfDissInfo.aiDissInfo',
      method: 'uniform_get_Dissinfo',
      param: {dirid: 202, optype: 3, tag: 1, userinfo: 0, pic_dpi: 300},
    }, 'QQ音乐每日推荐');
    const rows = data && Array.isArray(data.songlist) ? data.songlist : [];
    if (!rows.length) throw host.error('NOT_FOUND', 'QQ音乐每日推荐暂无歌曲');
    return rows;
  }
  async function qqComments(songId, hot, page = 0, pageSize = 15, lastSeq = '') {
    const method = hot ? 'GetHotCommentList' : 'GetNewCommentList';
    const param = hot
      ? {
          BizType: 1, BizId: String(songId), LastCommentSeqNo: lastSeq,
          PageSize: pageSize, PageNum: page, HotType: 1, WithAirborne: 0, PicEnable: 0,
        }
      : {
          PageSize: pageSize, PageNum: page, HashTagID: '', BizType: 1, PicEnable: 0,
          LastCommentSeqNo: lastSeq, SelfSeeEnable: 1, BizId: String(songId), AudioEnable: 1,
        };
    const data = await qqPostMobile({
      module: 'music.globalComment.CommentRead',
      method,
      param,
    }, 'QQ音乐评论');
    const list = data && data.CommentList && Array.isArray(data.CommentList.Comments)
      ? data.CommentList.Comments : [];
    return list;
  }
  async function qqLyrics(mid) {
    const data = await qqPostMobile({
      module: 'music.musichallSong.PlayLyricInfo',
      method: 'GetPlayLyricInfo',
      param: {crypt: 0, roma: 0, songMID: mid, trans: 1, type: 0},
    }, 'QQ音乐歌词');
    const decode = async value => {
      if (typeof value !== 'string' || !value.trim()) return '';
      try { return await host.crypto.base64Decode(value); } catch { return value; }
    };
    const lyric = await decode(data && data.lyric);
    const translation = await decode(data && data.trans);
    return {lyric, translation};
  }

  // ---------- QQ 音乐扫码登录（QQ 互联网页协议） ----------

  function ptuiArgs(body) {
    const text = String(body || '').trim();
    const start = text.indexOf('ptuiCB(');
    const end = text.lastIndexOf(')');
    if (start < 0 || end <= start) throw host.error('PARSE_ERROR', 'QQ扫码登录返回格式异常');
    const inner = text.slice(start + 7, end);
    const args = [];
    let index = 0;
    while (index < inner.length) {
      while (index < inner.length && /[\s,]/.test(inner[index])) index += 1;
      if (index >= inner.length) break;
      if (inner[index] !== "'") throw host.error('PARSE_ERROR', 'QQ扫码登录参数格式异常');
      index += 1;
      let value = '';
      while (index < inner.length && inner[index] !== "'") {
        if (inner[index] === '\\' && index + 1 < inner.length) {
          index += 1;
          const escaped = inner[index];
          if (escaped === 'n') value += '\n';
          else if (escaped === 'r') value += '\r';
          else if (escaped === 't') value += '\t';
          else if (escaped === 'x' && index + 2 < inner.length) {
            const hex = inner.slice(index + 1, index + 3);
            const code = parseInt(hex, 16);
            if (Number.isFinite(code)) {
              value += String.fromCharCode(code);
              index += 2;
            }
          } else value += escaped;
        } else {
          value += inner[index];
        }
        index += 1;
      }
      if (index >= inner.length) throw host.error('PARSE_ERROR', 'QQ扫码登录参数未闭合');
      index += 1;
      args.push(value);
    }
    if (args.length < 6) throw host.error('PARSE_ERROR', 'QQ扫码登录参数数量异常');
    return args;
  }
  function qqQrShowUrl() {
    return 'https://xui.ptlogin2.qq.com/ssl/ptqrshow?appid=716027609&e=2&l=M&s=3&d=72&v=4&t='
      + encodeURIComponent(String(Math.random())) + '&daid=383&pt_3rd_aid=100497308&u1='
      + encodeURIComponent('https://graph.qq.com/oauth2.0/login_jump');
  }
  async function qqQrStart() {
    const imageUrl = qqQrShowUrl();
    const qrId = randomHex(16);
    const context = {platform: 'qq', imageUrl};
    if (host.runtime && host.runtime.unrestricted === true) {
      try {
        const response = await requestHost(imageUrl, {
          method: 'GET',
          headers: {'User-Agent': QQ_WEB_UA},
          responseEncoding: 'base64',
        });
        if (response.status >= 200 && response.status < 300 && typeof response.body === 'string' && response.body) {
          const cookie = mergeSetCookies('', response);
          const qrsig = cookieMap(cookie).get('qrsig') || '';
          if (qrsig) {
            return {
              qrId,
              imageBase64: response.body,
              expiresIn: 120,
              context: {...context, qrsig},
              message: '请使用手机 QQ 扫一扫登录 QQ 音乐',
            };
          }
        }
      } catch { /* 标准模式或图片接口受限时退回 imageUrl。 */ }
    }
    return {
      qrId,
      imageUrl,
      expiresIn: 120,
      context,
      message: '请使用手机 QQ 扫一扫登录 QQ 音乐',
    };
  }
  async function qqExchangePtlogin(sigUrl) {
    if (!/^https:\/\/ssl\.ptlogin2\.graph\.qq\.com\/check_sig(?:\?|$)/i.test(sigUrl)) {
      throw host.error('PARSE_ERROR', 'QQ登录回调地址不在允许范围内');
    }
    const checked = await requestHost(sigUrl, {
      method: 'GET',
      headers: {'User-Agent': QQ_WEB_UA},
    });
    let graphCookie = mergeSetCookies('', checked);
    let graphMap = cookieMap(graphCookie);
    if (!graphMap.get('p_skey')) {
      for (const origin of ['https://graph.qq.com/', 'https://ssl.ptlogin2.graph.qq.com/']) {
        const jar = await cookieOf(origin);
        if (!jar) continue;
        graphCookie = mergeSetCookies(graphCookie, {headers: {'set-cookie': jar.split('; ')}});
        graphMap = cookieMap(graphCookie);
        if (graphMap.get('p_skey')) break;
      }
    }
    const pUin = graphMap.get('p_uin') || '';
    const pSkey = graphMap.get('p_skey') || '';
    const oauthToken = graphMap.get('pt_oauth_token') || '';
    if (!pSkey) throw host.error('AUTH_REQUIRED', 'QQ扫码确认后没有拿到授权会话，请重试或改用网页登录');
    const state = randomHex(16);
    const ui = randomHex(16);
    const redirectUri = 'https://y.qq.com/portal/wx_redirect.html?login_type=1&surl=https://y.qq.com/';
    const form = {
      response_type: 'code',
      client_id: '100497308',
      redirect_uri: redirectUri,
      scope: 'get_user_info,get_app_friends',
      state,
      switch: '',
      from_ptlogin: '1',
      src: '1',
      update_auth: '1',
      openapi: '1010_1030',
      g_tk: String(hash33(pSkey)),
      auth_time: String(Date.now()),
      ui,
    };
    const cookieHeader = [
      pUin ? 'p_uin=' + pUin : '',
      'p_skey=' + pSkey,
      oauthToken ? 'pt_oauth_token=' + oauthToken : '',
    ].filter(Boolean).join('; ');
    const authorized = await requestHost('https://graph.qq.com/oauth2.0/authorize', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': QQ_WEB_UA,
        Referer: 'https://graph.qq.com/',
        Cookie: cookieHeader,
      },
      body: encodeForm(form),
    });
    const callback = authorized.url || (authorized.headers && authorized.headers.location) || '';
    const codeMatch = /[?&]code=([^&#]+)/.exec(callback);
    const stateMatch = /[?&]state=([^&#]+)/.exec(callback);
    if (!codeMatch || !stateMatch) throw host.error('AUTH_REQUIRED', 'QQ授权回调没有返回登录码');
    let code = codeMatch[1];
    try { code = decodeURIComponent(code); } catch { /* 保持原值。 */ }
    if (stateMatch[1] !== state) throw host.error('AUTH_REQUIRED', 'QQ授权回调 state 不匹配');
    if (!/^[0-9A-Fa-f]{32}$/.test(code)) throw host.error('AUTH_REQUIRED', 'QQ授权登录码格式异常');
    const loginBody = {
      comm: {g_tk: 5381, platform: 'yqq', ct: 24, cv: 0},
      req: {
        module: 'QQConnectLogin.LoginServer',
        method: 'QQLogin',
        param: {code},
      },
    };
    const response = await requestHost(QQ_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': QQ_WEB_UA,
        Referer: QQ_ORIGIN + '/',
        Origin: QQ_ORIGIN,
      },
      body: JSON.stringify(loginBody),
    });
    const data = jsonOfResponse(response, 'QQ音乐');
    const req = data && (data.req || data.req_0) ? (data.req || data.req_0) : null;
    if (!req || Number(req.code || 0) !== 0) {
      throw host.error('AUTH_REQUIRED', 'QQ音乐登录被拒绝：'
        + (oneLine(req && (req.msg || req.message), 120) || '请重试或改用网页登录'));
    }
    const cred = req.data && typeof req.data === 'object' ? req.data : {};
    const rawId = String(cred.str_musicid || cred.musicid || '').replace(/[^0-9]/g, '');
    const musicKey = typeof cred.musickey === 'string' ? cred.musickey : '';
    if (!rawId || !musicKey) throw host.error('AUTH_REQUIRED', 'QQ音乐登录响应缺少账号凭证');
    const loginType = Number(cred.loginType || cred.login_type) || 2;
    const nickname = oneLine(cred.nick || cred.nickname || cred.name, 200) || 'QQ音乐用户';
    const cookie = 'uin=' + rawId + '; qqmusic_uin=' + rawId + '; qqmusic_key=' + musicKey
      + '; qm_keyst=' + musicKey + '; tmeLoginType=' + loginType;
    const origins = ['https://y.qq.com/', 'https://u.y.qq.com/', 'https://c.y.qq.com/'];
    for (const origin of origins) await setCookie(origin, cookie);
    return {
      status: 'confirmed',
      cookie,
      cookiesByOrigin: {
        'https://y.qq.com': cookie,
        'https://u.y.qq.com': cookie,
        'https://c.y.qq.com': cookie,
      },
      user: {nickname},
    };
  }
  async function qqQrPoll(input) {
    const context = input && input.context && typeof input.context === 'object' ? input.context : {};
    let qrsig = typeof context.qrsig === 'string' ? context.qrsig : '';
    if (!qrsig) {
      for (const origin of ['https://xui.ptlogin2.qq.com/', 'https://ssl.ptlogin2.qq.com/', 'https://ptlogin2.qq.com/']) {
        const jar = await cookieOf(origin);
        const value = cookieMap(jar).get('qrsig');
        if (value) { qrsig = value; break; }
      }
    }
    if (!qrsig) {
      const missing = Number(context.missingPolls || 0) + 1;
      if (missing < 8) {
        return {status: 'pending', message: '等待二维码加载', context: {...context, missingPolls: missing}};
      }
      return {status: 'error', message: '未取到 QQ 二维码会话，请重新获取二维码，或在来源账号里改用网页登录'};
    }
    const token = String(hash33Seed(qrsig, 0));
    const url = 'https://xui.ptlogin2.qq.com/ssl/ptqrlogin?u1='
      + encodeURIComponent('https://graph.qq.com/oauth2.0/login_jump')
      + '&from_ui=1&aid=716027609&daid=383&pt_3rd_aid=100497308&ptqrtoken=' + encodeURIComponent(token);
    const response = await requestHost(url, {
      method: 'GET',
      headers: {'User-Agent': QQ_WEB_UA, Cookie: 'qrsig=' + qrsig},
    });
    if (response.status < 200 || response.status >= 300) {
      return {status: 'error', message: 'QQ扫码轮询失败（HTTP ' + response.status + '）'};
    }
    const args = ptuiArgs(response.body);
    const code = Number(args[0]);
    if (code === 66) return {status: 'pending', message: '等待手机 QQ 扫码', context: {...context, qrsig}};
    if (code === 67) return {status: 'scanned', message: '已扫码，请在手机 QQ 上确认登录', context: {...context, qrsig}};
    if (code === 65) return {status: 'expired', message: '二维码已过期，请重新获取'};
    if (code !== 0) return {status: 'error', message: oneLine(args[4], 200) || 'QQ扫码登录失败'};
    const sigUrl = args[2] || '';
    if (!sigUrl) return {status: 'error', message: 'QQ扫码登录没有返回授权地址'};
    try {
      return await qqExchangePtlogin(sigUrl);
    } catch (error) {
      return {status: 'error', message: oneLine(error && error.message, 200) || 'QQ扫码登录失败'};
    }
  }

  // ---------- 汽水音乐请求 ----------

  let sodaDeviceCache = null;
  async function sodaDevice() {
    if (sodaDeviceCache) return sodaDeviceCache;
    try {
      const raw = await host.storage.get('soda.device.v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && /^[0-9]{10,20}$/.test(parsed.did) && /^[0-9]{10,20}$/.test(parsed.iid)) {
          sodaDeviceCache = parsed;
          return parsed;
        }
      }
    } catch { /* 重新生成设备标识。 */ }
    const bytes = new Uint8Array(host.random(31));
    let did = String(1 + (bytes[0] % 8));
    let iid = String(1 + (bytes[15] % 8));
    for (let i = 1; i < 16; i += 1) did += String(bytes[i] % 10);
    for (let i = 16; i < 31; i += 1) iid += String(bytes[i] % 10);
    const device = {did, iid};
    sodaDeviceCache = device;
    try { await host.storage.set('soda.device.v1', JSON.stringify(device), {ttlMs: 31536000000}); } catch { /* 仅影响本次会话。 */ }
    return device;
  }
  async function sodaCookie() {
    return cookieOf('https://api.qishui.com/');
  }
  function sodaPcQuery(extra) {
    return sodaDevice().then(device => ({
      aid: '386088', app_name: 'luna_pc', region: 'cn', geo_region: 'cn', os_region: 'cn',
      sim_region: '', device_id: device.did, cdid: '', iid: device.iid,
      version_name: '3.7.0', version_code: '3.7.0', channel: 'official', build_mode: 'master',
      network_carrier: '', ac: 'wifi', tz_name: 'Asia/Shanghai', resolution: '',
      device_platform: 'windows', device_type: 'Windows', os_version: 'Windows 10 Pro',
      fp: device.did, ...(extra || {}),
    }));
  }
  function sodaPcHeaders(cookie) {
    return {
      'User-Agent': SODA_PC_UA,
      'Content-Type': 'application/json; charset=utf-8',
      ...(cookie ? {Cookie: cookie} : {}),
    };
  }
  function sodaWebHeaders(cookie) {
    return {
      'User-Agent': SODA_WEB_UA,
      Accept: 'application/json',
      ...(cookie ? {Cookie: cookie} : {}),
    };
  }
  function sodaAppHeaders(cookie) {
    return {
      'User-Agent': SODA_APP_UA,
      'X-SS-App-Version': '22.1.0',
      'X-SS-App-Version-Code': '100221030',
      'x-luna-api-version': '2023-01-04',
      'x-luna-is-background-req': '0',
      'x-luna-personal-recommend-status': '1',
      'x-luna-base-mode': '0',
      'x-luna-teen-mode': '0',
      'x-webcast-sdk-version': '4370',
      'x-luna-is-login': cookie ? '1' : '0',
      'X-Luna-Is-Android-Pad': '0',
      'x-vc-bdturing-sdk-version': '4.0.5.cn',
      'sdk-version': '2',
      'passport-sdk-settings': 'device_transfer_s_0,device_transfer_ab_0',
      'passport-sdk-version': '60651',
      'Content-Type': 'application/json; charset=utf-8',
      ...(cookie ? {Cookie: cookie} : {}),
    };
  }
  function sodaCarHeaders() {
    return {
      'User-Agent': SODA_CAR_UA,
      'Content-Type': 'application/json',
      'x-luna-teen-mode': '0',
      'x-luna-is-background-req': '0',
      'x-luna-background-type': '0',
    };
  }
  async function sodaRequest(path, options = {}) {
    const cookie = options.cookie !== undefined ? options.cookie : await sodaCookie();
    const query = options.query ? '?' + encodeForm(options.query) : '';
    const headers = {...(options.headers || {})};
    if (cookie && !headers.Cookie) headers.Cookie = cookie;
    const response = await requestHost(SODA_API + path + query, {
      method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      ...(options.body !== undefined ? {body: options.body} : {}),
    });
    const data = jsonOfResponse(response, '汽水音乐');
    if (data && data.status_code !== undefined && Number(data.status_code) !== 0) {
      if (Number(data.status_code) === 1000016) throw host.error('AUTH_REQUIRED', '汽水音乐登录已失效，请重新登录');
      const info = data.status_info || data.data || {};
      throw host.error('HTTP_ERROR', oneLine(info.status_msg || data.message || data.status_msg, 200)
        || '汽水音乐拒绝了请求（' + data.status_code + '）');
    }
    return data;
  }
  async function sodaSearch(type, query, page) {
    const cursor = String((page - 1) * SODA_SEARCH_PAGE_SIZE);
    const body = {
      common_params: {user_id: ''},
      q: query,
      search_type: type === 'song' ? 'track' : type,
      cursor,
      search_method: 'input',
      search_id: 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, () => Math.floor(Math.random() * 16).toString(16)),
      from_search_id: '',
      search_scene: 'main',
      scene_name: 'search',
    };
    const device = await sodaDevice();
    const queryParams = {
      aid: '765213', app_id: '765213', app_name: 'luna_music_car',
      version_code: '101035', version_name: '1.1.35', channel: 'byd', sdk_aid: '753999',
      caller_name: 'luna_open_sdk', luna_sdk_version_code: '101033',
      sdk_version_name: '1.1.33', sdk_channel: 'byd', device_platform: 'android',
      _timestamp: Math.floor(Date.now() / 1000), _nonce: Math.floor(Math.random() * 65535),
    };
    const response = await requestHost(SODA_SEARCH_API + '?' + encodeForm(queryParams), {
      method: 'POST',
      headers: sodaCarHeaders(),
      body: JSON.stringify(body),
    });
    const data = jsonOfResponse(response, '汽水音乐');
    if (Number(data.err_no || 0) !== 0) {
      throw host.error('HTTP_ERROR', oneLine(data.err_msg || data.message, 200) || '汽水音乐搜索暂时不可用');
    }
    const payload = data.data || {};
    const groups = Array.isArray(payload.result_groups) ? payload.result_groups : [];
    const wanted = type === 'song' ? 'tracks' : type === 'artist' ? 'artists' : type === 'playlist' ? 'playlists' : '';
    const group = groups.find(item => item && item.id === wanted) || groups[0] || {};
    const rows = Array.isArray(group.data) ? group.data : [];
    const hasMore = group.has_more === true || Number(group.has_more) === 1;
    return {rows, hasMore, raw: payload};
  }
  async function sodaTrack(id) {
    const data = await sodaRequest('/luna/h5/track_v2', {
      method: 'GET',
      query: {track_id: id, device_platform: 'web'},
      headers: sodaWebHeaders(await sodaCookie()),
    });
    if (!data || !data.track || String(data.track.id || '') !== id) {
      throw host.error('NOT_FOUND', '汽水音乐上没有找到该歌曲');
    }
    return data;
  }
  async function sodaPlaylist(id) {
    const data = await sodaRequest('/luna/playlist/detail', {
      method: 'POST',
      query: await sodaPcQuery(),
      headers: sodaPcHeaders(await sodaCookie()),
      body: {playlist_id: id, cursor: '0', count: 100},
    });
    if (!data || !data.playlist) throw host.error('NOT_FOUND', '汽水音乐上没有找到该歌单');
    return data;
  }
  async function sodaAlbum(id) {
    const data = await sodaRequest('/luna/albums/' + encodeURIComponent(id), {
      method: 'GET',
      query: {ignore_tracks: 'false'},
      headers: sodaAppHeaders(await sodaCookie()),
    });
    if (!data || !data.album_info) throw host.error('NOT_FOUND', '汽水音乐上没有找到该专辑');
    return data;
  }
  async function sodaArtist(id) {
    const data = await sodaRequest('/luna/artists/' + encodeURIComponent(id), {
      method: 'GET',
      query: {locate_item_id: ''},
      headers: sodaAppHeaders(await sodaCookie()),
    });
    if (!data || !data.artist_info) throw host.error('NOT_FOUND', '汽水音乐上没有找到该歌手');
    return data;
  }
  async function sodaArtistSongs(id, page, size = 50) {
    const data = await sodaRequest('/luna/artists/' + encodeURIComponent(id) + '/tracks', {
      method: 'GET',
      query: {cursor: String((page - 1) * size), count: String(size)},
      headers: sodaAppHeaders(await sodaCookie()),
    });
    const rows = data && Array.isArray(data.tracks) ? data.tracks : [];
    return {rows, hasMore: Boolean(data && data.has_more) || rows.length >= size};
  }
  async function sodaFeed(count = 30) {
    const rows = [];
    const seen = new Set();
    const played = [];
    for (let attempt = 0; attempt < 6 && rows.length < count; attempt += 1) {
      const data = await sodaRequest('/luna/pc/feed/song-tab', {
        method: 'POST',
        query: await sodaPcQuery(),
        headers: sodaPcHeaders(await sodaCookie()),
        body: {
          count: Math.min(count - rows.length + 2, 10),
          feed_mode: 'track',
          played_media: played,
        },
      });
      const items = data && Array.isArray(data.items) ? data.items : [];
      let added = 0;
      for (const item of items) {
        const track = item && item.entity && item.entity.track_wrapper && item.entity.track_wrapper.track;
        if (!track || !track.id || seen.has(String(track.id))) continue;
        seen.add(String(track.id));
        rows.push(track);
        added += 1;
        played.push({
          type: 'track',
          media_id: String(track.id),
          duration: Math.round((Number(track.duration) || 0) / 1000),
          played_mills: -1,
        });
      }
      if (!added) break;
    }
    return rows.slice(0, count);
  }
  async function sodaComments(trackId, sort = 'hot', count = 50) {
    const data = await sodaRequest('/luna/pc/comments', {
      method: 'GET',
      query: {group_id: trackId, cursor: '0', count: String(count), group_type: 0, sort_type: sort},
      headers: sodaPcHeaders(await sodaCookie()),
    });
    return data && Array.isArray(data.comments) ? data.comments : [];
  }

  // ---------- weapi（评论等需要客户端指纹的接口） ----------

  function randomHex(byteCount) {
    const bytes = new Uint8Array(host.random(byteCount));
    let out = '';
    for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  }
  function randomBase62(length) {
    const bytes = new Uint8Array(host.random(length));
    let out = '';
    for (let i = 0; i < length; i += 1) out += WAPI_BASE62[bytes[i] % WAPI_BASE62.length];
    return out;
  }
  function cookiePairs(header) {
    const pairs = [];
    if (typeof header !== 'string') return pairs;
    for (const part of header.split(';')) {
      const index = part.indexOf('=');
      if (index <= 0) continue;
      const name = part.slice(0, index).trim();
      if (!name) continue;
      const value = part.slice(index + 1).trim();
      if (!pairs.some(([key]) => key === name)) pairs.push([name, value]);
    }
    return pairs;
  }
  async function weapiFingerprint() {
    const storageKey = 'netease.weapi.fp.v1';
    let raw = null;
    try { raw = await host.storage.get(storageKey); } catch { /* regenerate below */ }
    if (raw) {
      try {
        const saved = JSON.parse(raw);
        if (saved && typeof saved.nuid === 'string' && saved.nuid.length === 64
          && typeof saved.nnid === 'string' && saved.nnid.startsWith(saved.nuid + ',')
          && typeof saved.wnmcid === 'string' && saved.wnmcid
          && typeof saved.deviceId === 'string' && saved.deviceId
          && typeof saved.nmtid === 'string' && saved.nmtid) {
          return saved;
        }
      } catch { /* regenerate below */ }
    }
    const stamp = Date.now();
    const nuid = randomHex(32);
    const letters = new Uint8Array(host.random(6));
    let wnmc = '';
    for (let i = 0; i < 6; i += 1) wnmc += String.fromCharCode(97 + (letters[i] % 26));
    const fp = {
      nuid,
      nnid: nuid + ',' + stamp,
      wnmcid: wnmc + '.' + stamp + '.01.0',
      deviceId: randomHex(8),
      nmtid: '00O' + randomHex(19),
    };
    try { await host.storage.set(storageKey, JSON.stringify(fp)); } catch { /* ignore cache errors */ }
    return fp;
  }
  async function weapiCookieHeader() {
    let jar = '';
    try { jar = await host.cookies.get(ORIGIN); } catch { jar = ''; }
    const pairs = cookiePairs(jar);
    const present = new Set(pairs.map(([name]) => name));
    const fp = await weapiFingerprint();
    const extras = [
      ['__remember_me', 'true'],
      ['ntes_kaola_ad', '1'],
      ['_ntes_nuid', fp.nuid],
      ['_ntes_nnid', fp.nnid],
      ['WNMCID', fp.wnmcid],
      ['WEVNSM', '1.0.0'],
      ['osver', 'Microsoft-Windows-10-Professional-build-19045-64bit'],
      ['deviceId', fp.deviceId],
      ['os', 'pc'],
      ['channel', 'netease'],
      ['appver', '3.1.17.204416'],
      ['NMTID', fp.nmtid],
    ];
    for (const [name, value] of extras) {
      if (present.has(name)) continue;
      pairs.push([name, value]);
      present.add(name);
    }
    if (!present.has('MUSIC_U') && !present.has('MUSIC_A')) pairs.push(['MUSIC_A', '']);
    return {header: pairs.map(([name, value]) => name + '=' + value).join('; '), pairs};
  }
  async function weapiCall(apiPath, data) {
    const cookie = await weapiCookieHeader();
    const csrfPair = cookie.pairs.find(([name]) => name === '__csrf');
    const payload = {...data, e_r: false, csrf_token: csrfPair ? csrfPair[1] : ''};
    const secretKey = randomBase62(16);
    const first = await host.crypto.aesEncrypt({
      mode: 'cbc',
      key: WAPI_PRESET_KEY,
      iv: WAPI_IV,
      data: JSON.stringify(payload),
      keyEncoding: 'utf8',
      ivEncoding: 'utf8',
      outputEncoding: 'base64',
    });
    const params = await host.crypto.aesEncrypt({
      mode: 'cbc',
      key: secretKey,
      iv: WAPI_IV,
      data: first,
      keyEncoding: 'utf8',
      ivEncoding: 'utf8',
      outputEncoding: 'base64',
    });
    const reversed = secretKey.split('').reverse().join('');
    let messageHex = '';
    for (let i = 0; i < reversed.length; i += 1) {
      messageHex += reversed.charCodeAt(i).toString(16).padStart(2, '0');
    }
    const encSecKey = await host.crypto.rsaModPow({
      messageHex,
      exponentHex: WAPI_EXPONENT_HEX,
      modulusHex: WAPI_MODULUS_HEX,
      padHexLength: 256,
    });
    return api('/weapi/' + String(apiPath).replace(/^\/api\//, ''), {
      method: 'POST',
      form: {params, encSecKey},
      headers: {
        Cookie: cookie.header,
        Referer: ORIGIN,
        'User-Agent': WAPI_UA,
      },
    });
  }

  // ---------- 数据映射 ----------

  function artistsOf(song) {
    const list = Array.isArray(song && song.ar) ? song.ar
      : Array.isArray(song && song.artists) ? song.artists : [];
    return list.map(artist => oneLine(artist && artist.name, 200)).filter(Boolean);
  }
  function albumOf(song) {
    if (song && song.al && typeof song.al === 'object') return song.al;
    if (song && song.album && typeof song.album === 'object') return song.album;
    return {};
  }
  function durationOf(song) {
    const raw = song && (song.dt !== undefined ? song.dt : song.duration);
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? Math.min(Math.round(value), 86400000) : undefined;
  }
  function coverUrlOf(song) {
    const album = albumOf(song);
    return album.picUrl || album.blurPicUrl || (song && (song.picUrl || song.coverUrl));
  }
  function describeSong(song, artists, album) {
    const parts = [];
    if (artists.length) parts.push('歌手：' + artists.join(' / '));
    if (album.name) parts.push('专辑：' + oneLine(album.name, 300));
    const aliases = Array.isArray(song.alia) ? song.alia : Array.isArray(song.alias) ? song.alias : [];
    const aliasText = aliases.map(alias => oneLine(alias, 100)).filter(Boolean).join(' / ');
    if (aliasText) parts.push('别名：' + aliasText);
    return blockText(parts.join('\n'), 65536) || '网易云音乐单曲';
  }
  function songItem(song, fallbackCover) {
    const id = String(song.id);
    const title = oneLine(song.name, 1024) || ('歌曲 ' + id);
    const artists = artistsOf(song);
    const album = albumOf(song);
    const cover = imageResource(coverUrlOf(song) || fallbackCover);
    return {
      id: 'song:' + id,
      kind: 'song',
      title,
      url: ORIGIN + '/song?id=' + id,
      authors: artists,
      ...(artists.length ? {artist: artists.join(' / ')} : {}),
      ...(cover ? {cover} : {}),
      description: describeSong(song, artists, album),
      trackCount: 1,
      subSourceId: 'netease',
      sourceName: PLATFORM_NAMES.netease,
      metadata: {
        platform: 'netease', official: true, officialScore: 2,
        popularity: Number(song && song.pop) || 0,
      },
    };
  }
  function playlistItem(row) {
    const id = safeId(row && row.id);
    if (!id) return null;
    const title = oneLine(row.name, 1024) || ('歌单 ' + id);
    const creator = oneLine(row.creator && row.creator.nickname, 200) || '网易云音乐';
    const cover = imageResource(row.coverImgUrl || row.coverImg || row.picUrl);
    const count = Number(row.trackCount);
    return {
      id: 'playlist:' + id,
      kind: 'playlist',
      title,
      url: ORIGIN + '/playlist?id=' + id,
      authors: [creator],
      ...(cover ? {cover} : {}),
      description: blockText(row.description, 65536) || (creator + ' 创建或收藏的歌单'),
      ...(Number.isSafeInteger(count) && count >= 0 ? {trackCount: count} : {}),
      ...(Number(row.specialType) === 5 ? {subtitle: '我喜欢的音乐'} : {}),
      subSourceId: 'netease',
      sourceName: PLATFORM_NAMES.netease,
      metadata: {platform: 'netease', official: true, officialScore: 2},
    };
  }
  function albumArtists(row) {
    if (Array.isArray(row.artists) && row.artists.length) {
      return row.artists.map(artist => oneLine(artist && artist.name, 200)).filter(Boolean);
    }
    const single = row.artist ? oneLine(row.artist.name, 200) : '';
    return single ? [single] : [];
  }
  function albumItem(row) {
    const id = String(row.id);
    const title = oneLine(row.name, 1024) || ('专辑 ' + id);
    const artists = albumArtists(row);
    const cover = imageResource(row.picUrl || row.blurPicUrl || row.pic);
    const count = Number(row.size !== undefined ? row.size : row.songCount);
    return {
      id: 'album:' + id,
      kind: 'album',
      title,
      url: ORIGIN + '/album?id=' + id,
      authors: artists,
      ...(artists.length ? {artist: artists.join(' / ')} : {}),
      ...(cover ? {cover} : {}),
      description: blockText(row.description || row.briefDesc, 65536) ||
        (artists.length ? artists.join(' / ') + ' 的专辑' : '网易云音乐专辑'),
      ...(Number.isSafeInteger(count) && count >= 0 ? {trackCount: count} : {}),
      subSourceId: 'netease',
      sourceName: PLATFORM_NAMES.netease,
      metadata: {platform: 'netease', official: true, officialScore: 2},
    };
  }
  function artistItem(row) {
    const id = String(row.id);
    const name = oneLine(row.name, 1024) || ('歌手 ' + id);
    const cover = imageResource(row.picUrl || row.img1v1Url || row.img1v1);
    const alias = Array.isArray(row.alias) ? row.alias.map(item => oneLine(item, 100)).filter(Boolean) : [];
    return {
      id: 'artist:' + id,
      kind: 'artist',
      title: name,
      url: ORIGIN + '/artist?id=' + id,
      authors: [name],
      artist: name,
      ...(cover ? {cover} : {}),
      description: blockText(row.briefDesc, 65536) || (alias.length ? '别名：' + alias.join(' / ') : '网易云音乐歌手'),
      subSourceId: 'netease',
      sourceName: PLATFORM_NAMES.netease,
      metadata: {platform: 'netease', official: true, officialScore: 2},
    };
  }
  function chapterFromSong(song) {
    const id = String(song.id);
    const title = oneLine(song.name, 1024) || ('歌曲 ' + id);
    const artists = artistsOf(song);
    const album = albumOf(song);
    const durationMs = durationOf(song);
    const cover = imageResource(coverUrlOf(song));
    const fee = Number(song.fee);
    return {
      id,
      title,
      ...(artists.length ? {artist: artists.join(' / ')} : {}),
      ...(album.name ? {album: oneLine(album.name, 1024)} : {}),
      ...(album.id !== undefined && album.id !== null ? {albumId: String(album.id)} : {}),
      ...(durationMs !== undefined ? {durationMs} : {}),
      ...(cover ? {cover} : {}),
      ...(fee === 1 || fee === 4 ? {vip: true} : {}),
      subSourceId: 'netease',
    };
  }

  // ---------- QQ 音乐映射 ----------

  function qqCover(mid, kind = 'T002') {
    const value = oneLine(mid, 80);
    if (!value || !/^[A-Za-z0-9]{4,32}$/.test(value)) return '';
    return QQ_COVER_BASE + kind + 'R300x300M000' + value + '_1.jpg';
  }
  function qqArtistNames(row) {
    const list = Array.isArray(row && row.singer) ? row.singer
      : Array.isArray(row && row.singer_list) ? row.singer_list : [];
    return list.map(item => oneLine(item && (item.name || item.title), 200)).filter(Boolean);
  }
  function qqAlbumMid(row) {
    return oneLine(row && row.album && (row.album.mid || row.album.albumMID), 80)
      || oneLine(row && (row.albumMid || row.album_mid || row.albummid), 80);
  }
  function qqAlbumName(row) {
    return oneLine(row && row.album && (row.album.name || row.album.title || row.album.albumName), 1024)
      || oneLine(row && (row.albumName || row.album_name || row.albumname), 1024);
  }
  function qqSongMid(row) {
    return oneLine(row && (row.mid || row.songmid || row.songMid || row.song_mid), 80);
  }
  function qqUnwrapSong(row) {
    if (!row || typeof row !== 'object') return row;
    if (row.songInfo && typeof row.songInfo === 'object') return row.songInfo;
    if (row.song_info && typeof row.song_info === 'object') return row.song_info;
    return row;
  }
  function qqSongId(row) {
    const value = row && (row.id !== undefined ? row.id : (row.songId !== undefined ? row.songId : row.songid));
    return Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
  }
  function qqDuration(row) {
    const value = Number(row && (row.interval !== undefined ? row.interval : row.duration));
    return Number.isFinite(value) && value >= 0 ? Math.round(value * 1000) : undefined;
  }
  function qqIsVip(row) {
    return Boolean(row && row.pay && (Number(row.pay.pay_play) === 1 || Number(row.pay.payplay) === 1 || Number(row.pay.pay_month) === 1));
  }
  function qqSongDescription(row, artists, album) {
    const parts = ['来源：QQ音乐 · 正版'];
    if (artists.length) parts.push('歌手：' + artists.join(' / '));
    if (album) parts.push('专辑：' + album);
    return blockText(parts.join('\n'), 65536);
  }
  function qqSongItem(row, fallbackCover) {
    row = qqUnwrapSong(row);
    const mid = qqSongMid(row);
    if (!mid) return null;
    const title = oneLine(row.name || row.title || row.songname, 1024) || ('歌曲 ' + mid);
    const artists = qqArtistNames(row);
    const album = qqAlbumName(row);
    const cover = imageResource(qqCover(qqAlbumMid(row)) || fallbackCover);
    const official = !/(?:翻唱|cover|伴奏|纯音乐|钢琴版|吉他版|dj版|remix|热歌版|热播版|女声版|男声版|烟嗓版|片段|铃声)/i.test(title);
    return {
      id: 'qq:song:' + mid,
      kind: 'song',
      title,
      url: QQ_ORIGIN + '/n/ryqq/songDetail/' + encodeURIComponent(mid),
      authors: artists,
      ...(artists.length ? {artist: artists.join(' / ')} : {}),
      ...(cover ? {cover} : {}),
      description: qqSongDescription(row, artists, album),
      trackCount: 1,
      subSourceId: 'qq',
      sourceName: PLATFORM_NAMES.qq,
      metadata: {platform: 'qq', official, officialScore: official ? 2 : 0, qqId: qqSongId(row), popularity: 0},
    };
  }
  function qqChapter(row) {
    row = qqUnwrapSong(row);
    const mid = qqSongMid(row);
    if (!mid) return null;
    const artists = qqArtistNames(row);
    const album = qqAlbumName(row);
    const durationMs = qqDuration(row);
    const cover = imageResource(qqCover(qqAlbumMid(row)));
    return {
      id: 'qq:song:' + mid,
      title: oneLine(row.name || row.title || row.songname, 1024) || ('歌曲 ' + mid),
      ...(artists.length ? {artist: artists.join(' / ')} : {}),
      ...(album ? {album} : {}),
      ...(durationMs !== undefined ? {durationMs} : {}),
      ...(cover ? {cover} : {}),
      ...(qqIsVip(row) ? {vip: true} : {}),
      subSourceId: 'qq',
    };
  }
  function qqAlbumItem(row) {
    const mid = oneLine(row && (row.mid || row.albumMID || row.albumMid), 80);
    if (!mid) return null;
    const title = oneLine(row.name || row.title || row.albumName, 1024) || ('专辑 ' + mid);
    const artists = Array.isArray(row.singer_list)
      ? row.singer_list.map(item => oneLine(item.name, 200)).filter(Boolean)
      : (row.singerName || row.singername ? [oneLine(row.singerName || row.singername, 200)] : []);
    const cover = imageResource(qqCover(mid) || row.picUrl || row.albumPic);
    const count = Number(row.song_count !== undefined ? row.song_count : row.songCount);
    return {
      id: 'qq:album:' + mid,
      kind: 'album',
      title,
      url: QQ_ORIGIN + '/n/ryqq/albumDetail/' + encodeURIComponent(mid),
      authors: artists,
      ...(artists.length ? {artist: artists.join(' / ')} : {}),
      ...(cover ? {cover} : {}),
      description: blockText(row.desc || row.description, 65536) || (artists.length ? artists.join(' / ') + ' 的专辑' : 'QQ音乐专辑'),
      ...(Number.isSafeInteger(count) && count >= 0 ? {trackCount: count} : {}),
      subSourceId: 'qq',
      sourceName: PLATFORM_NAMES.qq,
      metadata: {platform: 'qq', official: true, officialScore: 2},
    };
  }
  function qqArtistItem(row) {
    const mid = oneLine(row && (row.singerMID || row.mid || row.singer_mid), 80);
    if (!mid) return null;
    const name = oneLine(row.singerName || row.name || row.title, 1024) || ('歌手 ' + mid);
    const cover = imageResource(qqCover(mid, 'T001') || row.singerPic || row.picUrl);
    const intro = blockText(row.intro || row.briefDesc || row.desc, 65536);
    return {
      id: 'qq:artist:' + mid,
      kind: 'artist',
      title: name,
      url: QQ_ORIGIN + '/n/ryqq/singer/' + encodeURIComponent(mid),
      authors: [name],
      artist: name,
      ...(cover ? {cover} : {}),
      description: intro || 'QQ音乐歌手',
      subSourceId: 'qq',
      sourceName: PLATFORM_NAMES.qq,
      metadata: {platform: 'qq', official: true, officialScore: 2},
    };
  }
  function qqPlaylistItem(row) {
    const rawId = row && (row.dissid || row.id || row.tid);
    const id = oneLine(rawId !== undefined && rawId !== null ? String(rawId) : '', 40);
    if (!id || !/^[0-9]{1,20}$/.test(id)) return null;
    const title = oneLine(row.dissname || row.name || row.title, 1024) || ('歌单 ' + id);
    const creator = oneLine(row.nickname || row.host_nick || row.creator && row.creator.name || row.owner && row.owner.nickname, 200) || 'QQ音乐';
    const cover = imageResource(row.imgurl || row.picurl || row.cover || row.picUrl);
    const count = Number(row.songnum !== undefined ? row.songnum : row.trackCount);
    return {
      id: 'qq:playlist:' + id,
      kind: 'playlist',
      title,
      url: QQ_ORIGIN + '/n/ryqq/playlist/' + id,
      authors: [creator],
      ...(cover ? {cover} : {}),
      description: blockText(row.introduction || row.desc || row.description, 65536) || (creator + ' 创建的歌单'),
      ...(Number.isSafeInteger(count) && count >= 0 ? {trackCount: count} : {}),
      subSourceId: 'qq',
      sourceName: PLATFORM_NAMES.qq,
      metadata: {platform: 'qq', official: true, officialScore: 2},
    };
  }

  // ---------- 汽水音乐映射 ----------

  function sodaImageUrl(raw) {
    if (!raw) return '';
    if (typeof raw === 'string') return httpsUrl(raw);
    if (typeof raw !== 'object') return '';
    if (typeof raw.url === 'string' && raw.url) return httpsUrl(raw.url);
    const list = Array.isArray(raw.urls) ? raw.urls : Array.isArray(raw.url_list) ? raw.url_list : [];
    if (list.length) {
      const base = String(list[0] || '');
      if (raw.uri && raw.template_prefix) {
        return httpsUrl(base + raw.uri + '~' + raw.template_prefix + '-crop-center:400:400.jpg');
      }
      if (/^https?:\/\//i.test(base)) return httpsUrl(base);
    }
    if (typeof raw.uri === 'string' && raw.uri) return httpsUrl(raw.uri);
    return '';
  }
  function sodaUnwrapTrack(row) {
    if (!row || typeof row !== 'object') return null;
    if (row.track && typeof row.track === 'object') return row.track;
    if (row.track_wrapper && row.track_wrapper.track) return row.track_wrapper.track;
    if (row.entity && row.entity.track) return row.entity.track;
    return row;
  }
  function sodaTrackFields(raw) {
    const row = sodaUnwrapTrack(raw);
    if (!row) return null;
    const base = row.base_info && typeof row.base_info === 'object' ? row.base_info : null;
    const related = row.related_info && typeof row.related_info === 'object' ? row.related_info : {};
    const display = row.display_info && typeof row.display_info === 'object' ? row.display_info : {};
    const rawId = base ? base.id : (row.id !== undefined ? row.id : row.track_id);
    const id = oneLine(rawId !== undefined && rawId !== null ? String(rawId) : '', 32);
    if (!id || !/^[0-9]{1,25}$/.test(id)) return null;
    const artists = [];
    const sourceArtists = base ? (Array.isArray(related.artist_links) ? related.artist_links : [])
      : (Array.isArray(row.artists) ? row.artists : []);
    for (const item of sourceArtists) {
      const name = oneLine(item && (item.name || item.simple_display_name || item.full_display_name || item.nickname), 200);
      if (name) artists.push(name);
    }
    const albumRaw = base ? (related.album_link || {}) : (row.album || {});
    const album = oneLine(albumRaw.name || albumRaw.title, 1024);
    const albumId = oneLine(albumRaw.id, 32);
    const coverRaw = base
      ? (display.cover_url || albumRaw.url_cover || albumRaw.cover || null)
      : (albumRaw.url_cover || albumRaw.cover || albumRaw.pic || row.cover || null);
    const duration = Number(base ? base.duration_ms : (row.duration !== undefined ? row.duration : row.duration_ms));
    const stats = base ? (row.media_stats || {}) : (row.stats || {});
    const commerce = base ? (row.commerce_info || {}) : (row.commerce_info || {});
    const label = row.label_info && typeof row.label_info === 'object' ? row.label_info : {};
    const title = oneLine(base ? base.name : (row.name || row.title), 1024) || ('歌曲 ' + id);
    const collected = Number(stats.count_collected || 0);
    const comments = Number(stats.count_comment || 0);
    const marker = /(?:翻唱|cover|原版|伴奏|纯音乐|钢琴版|吉他版|dj版|remix|热歌版|热播版|女声版|男声版|烟嗓版|片段|铃声)/i.test(title);
    const official = !marker && (collected >= 10000 || comments >= 1000 || Number(commerce.payment_type) === 3);
    return {
      id, title, artists, album, albumId, durationMs: Number.isFinite(duration) && duration >= 0 ? Math.round(duration) : undefined,
      cover: sodaImageUrl(coverRaw), stats, commerce, label, official,
      popularity: collected + comments * 2,
      vip: label.only_vip_playable === true || /membership_type|svip|vip/i.test(String(commerce.playable_condition || '')),
    };
  }
  function sodaSongItem(raw) {
    const fields = sodaTrackFields(raw);
    if (!fields) return null;
    const cover = imageResource(fields.cover);
    return {
      id: 'soda:song:' + fields.id,
      kind: 'song',
      title: fields.title,
      url: 'https://www.qishui.com/share/track?track_id=' + fields.id,
      authors: fields.artists,
      ...(fields.artists.length ? {artist: fields.artists.join(' / ')} : {}),
      ...(cover ? {cover} : {}),
      description: blockText([
        '来源：汽水音乐' + (fields.official ? ' · 正版' : ''),
        fields.artists.length ? '歌手：' + fields.artists.join(' / ') : '',
        fields.album ? '专辑：' + fields.album : '',
      ].filter(Boolean).join('\n'), 65536),
      trackCount: 1,
      subSourceId: 'soda',
      sourceName: PLATFORM_NAMES.soda,
      metadata: {
        platform: 'soda', official: fields.official, officialScore: fields.official ? 2 : 0,
        popularity: fields.popularity,
      },
    };
  }
  function sodaChapter(raw) {
    const fields = sodaTrackFields(raw);
    if (!fields) return null;
    const cover = imageResource(fields.cover);
    return {
      id: 'soda:song:' + fields.id,
      title: fields.title,
      ...(fields.artists.length ? {artist: fields.artists.join(' / ')} : {}),
      ...(fields.album ? {album: fields.album} : {}),
      ...(fields.albumId ? {albumId: fields.albumId} : {}),
      ...(fields.durationMs !== undefined ? {durationMs: fields.durationMs} : {}),
      ...(cover ? {cover} : {}),
      ...(fields.vip ? {vip: true} : {}),
      subSourceId: 'soda',
    };
  }
  function sodaPlaylistItem(row) {
    if (!row || typeof row !== 'object') return null;
    const base = row.base_info && typeof row.base_info === 'object' ? row.base_info : row;
    const display = row.display_info && typeof row.display_info === 'object' ? row.display_info : {};
    const rawId = base.id !== undefined ? base.id : row.id;
    const id = oneLine(rawId !== undefined && rawId !== null ? String(rawId) : '', 32);
    if (!id || !/^[0-9]{1,25}$/.test(id)) return null;
    const title = oneLine(base.title || base.name || row.name, 1024) || ('歌单 ' + id);
    const owner = oneLine(row.owner && (row.owner.nickname || row.owner.name) || row.creator && (row.creator.nickname || row.creator.name) || row.owner_name, 200) || '汽水音乐';
    const cover = imageResource(sodaImageUrl(display.url_cover || row.url_cover || row.cover || row.pic));
    const count = Number(row.resource_cnt && row.resource_cnt.track_cnt !== undefined ? row.resource_cnt.track_cnt
      : (row.count_tracks !== undefined ? row.count_tracks : row.trackCount));
    return {
      id: 'soda:playlist:' + id,
      kind: 'playlist',
      title,
      url: 'https://www.qishui.com/share/playlist?playlist_id=' + id,
      authors: [owner],
      ...(cover ? {cover} : {}),
      description: blockText(base.desc || row.desc || row.description, 65536) || (owner + ' 创建的歌单'),
      ...(Number.isSafeInteger(count) && count >= 0 ? {trackCount: count} : {}),
      subSourceId: 'soda',
      sourceName: PLATFORM_NAMES.soda,
      metadata: {platform: 'soda', official: true, officialScore: 2},
    };
  }
  function sodaAlbumItem(row) {
    if (!row || typeof row !== 'object') return null;
    const rawId = row.id !== undefined ? row.id : row.album_id;
    const id = oneLine(rawId !== undefined && rawId !== null ? String(rawId) : '', 32);
    if (!id || !/^[0-9]{1,25}$/.test(id)) return null;
    const title = oneLine(row.name || row.title, 1024) || ('专辑 ' + id);
    const artists = Array.isArray(row.artists) ? row.artists.map(item => oneLine(item && item.name, 200)).filter(Boolean) : [];
    const cover = imageResource(sodaImageUrl(row.url_cover || row.cover || row.pic || row.cover_url));
    const count = Number(row.count_tracks !== undefined ? row.count_tracks : row.trackCount);
    return {
      id: 'soda:album:' + id,
      kind: 'album',
      title,
      url: 'https://music.douyin.com/qishui/share/album?album_id=' + id,
      authors: artists,
      ...(artists.length ? {artist: artists.join(' / ')} : {}),
      ...(cover ? {cover} : {}),
      description: blockText(row.desc || row.description, 65536) || (artists.length ? artists.join(' / ') + ' 的专辑' : '汽水音乐专辑'),
      ...(Number.isSafeInteger(count) && count >= 0 ? {trackCount: count} : {}),
      subSourceId: 'soda',
      sourceName: PLATFORM_NAMES.soda,
      metadata: {platform: 'soda', official: true, officialScore: 2},
    };
  }
  function sodaArtistItem(row) {
    if (!row || typeof row !== 'object') return null;
    const base = row.base_info && typeof row.base_info === 'object' ? row.base_info : row;
    const rawId = base.id !== undefined ? base.id : (row.id !== undefined ? row.id : row.artist_id);
    const id = oneLine(rawId !== undefined && rawId !== null ? String(rawId) : '', 32);
    if (!id || !/^[0-9]{1,25}$/.test(id)) return null;
    const name = oneLine(base.name || base.simple_display_name || base.full_display_name
      || row.name || row.simple_display_name || row.full_display_name, 1024) || ('歌手 ' + id);
    const cover = imageResource(sodaImageUrl(row.url_avatar || row.avatar || row.medium_avatar_url || row.avatar_url));
    return {
      id: 'soda:artist:' + id,
      kind: 'artist',
      title: name,
      url: 'https://www.qishui.com/share/artist?artist_id=' + id,
      authors: [name],
      artist: name,
      ...(cover ? {cover} : {}),
      description: blockText(row.intro || row.brief || row.description, 65536) || '汽水音乐歌手',
      subSourceId: 'soda',
      sourceName: PLATFORM_NAMES.soda,
      metadata: {platform: 'soda', official: true, officialScore: 2},
    };
  }

  // ---------- 通用评论映射 ----------

  function timestampLabel(seconds) {
    const stamp = Number(seconds);
    if (!Number.isFinite(stamp) || stamp <= 0) return '';
    const date = new Date(stamp * 1000);
    if (Number.isNaN(date.getTime())) return '';
    const pad = value => String(value).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
      + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }
  function genericCommentItem(row, prefix = '') {
    if (!row || typeof row !== 'object') return null;
    const tag = typeof prefix === 'string' ? prefix : '';
    const content = blockText(row.content, Math.max(0, 4096 - tag.length));
    if (!content) return null;
    return {
      ...(row.id ? {id: String(row.id)} : {}),
      ...(row.author ? {author: oneLine(row.author, 200)} : {}),
      content: tag + content,
      ...(Number.isSafeInteger(row.likedCount) && row.likedCount >= 0 ? {likedCount: row.likedCount} : {}),
      ...(row.timeLabel ? {timeLabel: oneLine(row.timeLabel, 80)} : {}),
      ...(row.replyAuthor && row.replyContent ? {replyAuthor: oneLine(row.replyAuthor, 200), replyContent: blockText(row.replyContent, 2048)} : {}),
    };
  }
  function curateGenericComments(rows, artistNames) {
    const names = artistNames.map(nameKey).filter(Boolean);
    const singers = [];
    const high = [];
    const low = [];
    const seenIds = new Set();
    const seenContents = new Set();
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row || typeof row !== 'object') continue;
      const nick = nameKey(row.author);
      const isSinger = row.isSinger === true || (row.verified === true && nick && names.includes(nick));
      if (isSinger) {
        const item = genericCommentItem(row, SINGER_TAG_PREFIX);
        if (!item) continue;
        if (item.id) {
          if (seenIds.has(item.id)) continue;
          seenIds.add(item.id);
        }
        singers.push(item);
        continue;
      }
      const item = genericCommentItem(row);
      if (!item) continue;
      if (item.id) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
      }
      const text = blockText(row.content, 4096);
      if (commentHasSpam(text)) continue;
      const bare = meaningfulCommentText(text);
      if (!bare) continue;
      const key = oneLine(text, 4096).replace(/\s+/g, '').toLowerCase();
      if (seenContents.has(key)) continue;
      seenContents.add(key);
      if (bare.length >= 5) high.push(item);
      else low.push(item);
    }
    return {singers, high, low};
  }

  // ---------- 三平台业务方法 ----------

  function chaptersPageFromRows(rows, mapper, page) {
    const list = [];
    const seen = new Set();
    for (const row of Array.isArray(rows) ? rows : []) {
      const chapter = mapper(row);
      if (!chapter || !chapter.id || seen.has(chapter.id)) continue;
      seen.add(chapter.id);
      list.push(chapter);
    }
    const offset = (page - 1) * TRACK_PAGE_SIZE;
    return {
      items: list.slice(offset, offset + TRACK_PAGE_SIZE),
      nextPage: offset + TRACK_PAGE_SIZE < list.length ? page + 1 : null,
    };
  }
  function searchMatchScore(item, query, type) {
    let score = 0;
    const q = nameKey(query);
    const title = nameKey(item.title);
    const artists = (Array.isArray(item.authors) ? item.authors : []).map(nameKey).join(' ');
    if (q) {
      if (title === q) score += 120;
      else if (title.startsWith(q)) score += 90;
      else if (title.includes(q)) score += 60;
    }
    const parts = query.split(/\s+/).map(nameKey).filter(Boolean);
    if (parts.length > 1 && parts.every(part => title.includes(part) || artists.includes(part))) score += 40;
    if (artists && q && artists.includes(q)) score += 50;
    if (type === 'song') {
      const meta = item.metadata && typeof item.metadata === 'object' ? item.metadata : {};
      if (meta.official) {
        score += meta.platform === 'netease' ? 180 : meta.platform === 'qq' ? 160 : 80;
      }
      score += Math.max(0, Number(meta.officialScore) || 0) * 10;
      if (meta.platform === 'netease') score += 30;
      else if (meta.platform === 'qq') score += 20;
      else if (meta.platform === 'soda') score += 10;
      if (QQ_COVER_MARKERS.test(item.title) && !QQ_COVER_MARKERS.test(query)) score -= 150;
      const popularity = Number(meta.popularity) || 0;
      if (popularity > 0) score += Math.min(40, Math.log10(popularity + 1) * 8);
    }
    return score;
  }
  function mergeSearchResults(results, query, type) {
    const seen = new Set();
    const rows = [];
    let order = 0;
    for (const entry of results) {
      if (!entry || !entry.result || !Array.isArray(entry.result.items)) continue;
      for (const item of entry.result.items) {
        if (!item || !item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        rows.push({
          item,
          score: searchMatchScore(item, query, type),
          platform: entry.platform,
          order: order++,
        });
      }
    }
    rows.sort((a, b) => b.score - a.score
      || PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform)
      || a.order - b.order);
    return rows.map(row => row.item);
  }
  async function searchNetease(input, query, page, authorId) {
    if (authorId) {
      const data = await api('/api/v1/artist/' + authorId);
      if (!data.artist || String(data.artist.id) !== authorId) {
        throw host.error('NOT_FOUND', '网易云上没有找到该歌手');
      }
      let songs = Array.isArray(data.hotSongs) ? data.hotSongs : [];
      if (query) {
        const needle = query.toLowerCase();
        songs = songs.filter(song => oneLine(song && song.name, 1024).toLowerCase().includes(needle));
      }
      return songItemsPage(songs, page);
    }
    if (!query) return {items: [], nextPage: null};
    const type = pickSearchType(input && input.filter);
    const typeNumber = {song: 1, album: 10, artist: 100, playlist: 1000}[type];
    const offset = (page - 1) * PAGE_SIZE;
    let data;
    try {
      data = await api('/api/cloudsearch/pc', {
        method: 'POST',
        form: {s: query, type: String(typeNumber), limit: String(PAGE_SIZE), offset: String(offset)},
      });
    } catch (error) {
      if (!error || (error.code !== 'ACCESS_DENIED' && error.code !== 'CAPTCHA_REQUIRED')) throw error;
      data = await weapiCall('/api/cloudsearch/pc', {
        s: query, type: typeNumber, limit: PAGE_SIZE, offset, total: true,
      });
    }
    const result = data.result && typeof data.result === 'object' ? data.result : {};
    let rows = [];
    let totalKey = 'songCount';
    let mapper = songItem;
    if (type === 'album') {
      rows = Array.isArray(result.albums) ? result.albums : [];
      totalKey = 'albumCount';
      mapper = albumItem;
    } else if (type === 'artist') {
      rows = Array.isArray(result.artists) ? result.artists : [];
      totalKey = 'artistCount';
      mapper = artistItem;
    } else if (type === 'playlist') {
      rows = Array.isArray(result.playlists) ? result.playlists : [];
      totalKey = 'playlistCount';
      mapper = playlistItem;
    } else {
      rows = Array.isArray(result.songs) ? result.songs : [];
    }
    const items = uniqueItems(rows.map(row => (row && row.id !== undefined ? mapper(row) : null)));
    const total = Number(result[totalKey]);
    const nextPage = rows.length > 0 && (Number.isFinite(total) && total >= 0
      ? offset + rows.length < total
      : rows.length >= PAGE_SIZE) ? page + 1 : null;
    return {items, nextPage};
  }
  async function searchQqPlatform(input, query, page, type, authorId) {
    if (authorId) {
      const result = await qqArtistSongs(authorId, page, QQ_SEARCH_PAGE_SIZE);
      return {
        items: uniqueItems(result.rows.map(row => qqSongItem(row))),
        nextPage: result.hasMore ? page + 1 : null,
      };
    }
    let result;
    if (type === 'song') {
      try {
        result = await qqSearchLegacy(query, page);
      } catch {
        result = {rows: [], hasMore: false};
      }
      if (!result.rows.length) result = await qqSearchSigned('song', query, page);
    } else {
      result = await qqSearchSigned(type, query, page);
    }
    const mapper = {song: qqSongItem, album: qqAlbumItem, artist: qqArtistItem, playlist: qqPlaylistItem}[type];
    return {
      items: uniqueItems(result.rows.map(row => mapper(row))),
      nextPage: result.hasMore ? page + 1 : null,
    };
  }
  async function searchSodaPlatform(input, query, page, type, authorId) {
    if (authorId) {
      const result = await sodaArtistSongs(authorId, page, SODA_SEARCH_PAGE_SIZE);
      return {
        items: uniqueItems(result.rows.map(row => sodaSongItem(row))),
        nextPage: result.hasMore ? page + 1 : null,
      };
    }
    if (type === 'album') {
      const result = await sodaSearch('song', query, page);
      const albums = [];
      for (const row of result.rows) {
        const track = row && row.entity && row.entity.track;
        const album = track && track.related_info && track.related_info.album_link;
        if (album && album.id) {
          const item = sodaAlbumItem({
            id: album.id, name: album.name, artists: track.related_info.artist_links || [],
            url_cover: album.url_cover || (track.display_info && track.display_info.cover_url),
            count_tracks: album.count_tracks,
          });
          if (item) albums.push(item);
        }
      }
      return {items: uniqueItems(albums), nextPage: result.hasMore ? page + 1 : null};
    }
    const result = await sodaSearch(type, query, page);
    const mapper = type === 'song'
      ? row => sodaSongItem(row && row.entity ? row.entity.track : row)
      : type === 'artist'
        ? row => sodaArtistItem(row && row.entity ? row.entity.artist : row)
        : row => sodaPlaylistItem(row && row.entity ? row.entity.playlist : row);
    return {
      items: uniqueItems(result.rows.map(mapper)),
      nextPage: result.hasMore ? page + 1 : null,
    };
  }
  async function loggedInPlatform(platform) {
    if (platform === 'netease') {
      const cookie = await cookieOf('https://music.163.com/');
      return /(?:^|;\s*)(?:MUSIC_U|MUSIC_A)=[^;\s]+/.test(cookie);
    }
    if (platform === 'qq') {
      const cookie = await qqCookie();
      return Boolean(cookie.uin && cookie.key);
    }
    if (platform === 'soda') {
      const cookie = await sodaCookie();
      return /(?:^|;\s*)(?:sessionid|sessionid_ss|sid_guard|sid_tt)=[^;\s]+/.test(cookie);
    }
    return false;
  }
  async function homePlatformCandidates(input, lxReady) {
    const raw = input && input.settings && typeof input.settings === 'object'
      ? input.settings.platform : '';
    if (raw === 'netease' || raw === 'qq' || raw === 'soda') return [raw];
    const candidates = [];
    for (const platform of PLATFORM_ORDER) {
      if (await loggedInPlatform(platform)) candidates.push(platform);
    }
    if (!candidates.length) candidates.push(lxReadyUsable(lxReady) ? 'lx' : 'netease');
    return candidates;
  }
  async function latestNetease(input) {
    const page = pageOf(input);
    try {
      const liked = await likedSongsPage(page);
      if (liked) {
        let items = liked.items;
        if (page === 1 && liked.playlistId) {
          try {
            const summary = await likedPlaylistSummary(liked.playlistId);
            if (summary) items = uniqueItems([playlistItem(summary), ...items]);
          } catch { /* 取不到歌单资料时仍显示歌曲列表 */ }
        }
        return {items, nextPage: liked.nextPage};
      }
    } catch { /* 回退到公开新歌，避免首页空白 */ }
    if (page > 1) return {items: [], nextPage: null};
    const data = await api('/api/personalized/newsong?limit=30');
    const rows = Array.isArray(data.result) ? data.result : [];
    const items = [];
    for (const row of rows) {
      const song = row && row.song && typeof row.song === 'object' ? row.song : row;
      if (!song || song.id === undefined || song.id === null) continue;
      items.push(songItem(song, row && row.picUrl));
    }
    return {items: uniqueItems(items), nextPage: null};
  }
  async function latestQq(input) {
    const page = pageOf(input);
    if (page > 1) return {items: [], nextPage: null};
    const cookie = await qqCookie();
    let rows = [];
    if (cookie.uin) {
      try { rows = await qqDailySongs(); } catch { /* 未登录或接口受限时回退热歌榜 */ }
    }
    if (!rows.length) {
      try {
        const hot = await qqHotList(page);
        rows = hot.rows;
      } catch {
        const fallback = await qqSearchLegacy('热歌', 1, 30);
        rows = fallback.rows;
      }
    }
    return {items: uniqueItems(rows.map(row => qqSongItem(row))), nextPage: null};
  }
  async function latestSoda(input) {
    const page = pageOf(input);
    if (page > 1) return {items: [], nextPage: null};
    let rows;
    try {
      rows = await sodaFeed(30);
    } catch {
      const fallback = await sodaSearch('song', '热门', 1);
      rows = fallback.rows;
    }
    return {items: uniqueItems(rows.map(row => sodaSongItem(row))), nextPage: null};
  }
  async function detailQq(input, parsed) {
    const raw = input && typeof input === 'object' ? input.itemId : '';
    if (parsed.kind === 'song') return withOriginalItemId(qqSongItem(await qqGetSong(parsed.id)), raw);
    if (parsed.kind === 'album') return withOriginalItemId(qqAlbumItem(await qqGetAlbum(parsed.id)), raw);
    if (parsed.kind === 'artist') return withOriginalItemId(qqArtistItem(await qqGetArtist(parsed.id)), raw);
    const data = await qqGetPlaylist(parsed.id);
    return withOriginalItemId(qqPlaylistItem(data.dirinfo), raw);
  }
  async function detailSoda(input, parsed) {
    const raw = input && typeof input === 'object' ? input.itemId : '';
    if (parsed.kind === 'song') return withOriginalItemId(sodaSongItem((await sodaTrack(parsed.id)).track), raw);
    if (parsed.kind === 'album') {
      const data = await sodaAlbum(parsed.id);
      return withOriginalItemId(sodaAlbumItem(data.album_info), raw);
    }
    if (parsed.kind === 'artist') {
      const data = await sodaArtist(parsed.id);
      return withOriginalItemId(sodaArtistItem(data.artist_info), raw);
    }
    const data = await sodaPlaylist(parsed.id);
    return withOriginalItemId(sodaPlaylistItem(data.playlist), raw);
  }
  async function chaptersQq(input, parsed, page) {
    if (parsed.kind === 'song') {
      if (page > 1) return {items: [], nextPage: null};
      const chapter = qqChapter(await qqGetSong(parsed.id));
      return {items: chapter ? [chapter] : [], nextPage: null};
    }
    if (parsed.kind === 'album') {
      const album = await qqGetAlbum(parsed.id);
      return chaptersPageFromRows(album.list, qqChapter, page);
    }
    if (parsed.kind === 'artist') {
      const result = await qqArtistSongs(parsed.id, page, 50);
      return {items: uniqueItems(result.rows.map(row => qqChapter(row))), nextPage: result.hasMore ? page + 1 : null};
    }
    const data = await qqGetPlaylist(parsed.id);
    return chaptersPageFromRows(data.songlist, qqChapter, page);
  }
  async function chaptersSoda(input, parsed, page) {
    if (parsed.kind === 'song') {
      if (page > 1) return {items: [], nextPage: null};
      const chapter = sodaChapter((await sodaTrack(parsed.id)).track);
      return {items: chapter ? [chapter] : [], nextPage: null};
    }
    if (parsed.kind === 'album') {
      const data = await sodaAlbum(parsed.id);
      return chaptersPageFromRows(data.tracks, sodaChapter, page);
    }
    if (parsed.kind === 'artist') {
      const data = await sodaArtist(parsed.id);
      const rows = [...(Array.isArray(data.hot_tracks) ? data.hot_tracks : []),
        ...(Array.isArray(data.tracks) ? data.tracks : [])];
      return chaptersPageFromRows(rows, sodaChapter, page);
    }
    const data = await sodaPlaylist(parsed.id);
    const rows = (Array.isArray(data.media_resources) ? data.media_resources : [])
      .map(item => item && item.entity ? (item.entity.track_wrapper ? item.entity.track_wrapper.track : item.entity.track) : item && item.track);
    return chaptersPageFromRows(rows, sodaChapter, page);
  }
  function qqStreamUrl(purl, sip) {
    if (!purl) return '';
    if (/^https?:\/\//i.test(purl)) return httpsUrl(purl);
    let host = Array.isArray(sip) && sip[0] ? String(sip[0]) : 'https://isure.stream.qqmusic.qq.com/';
    if (!/^https?:\/\//i.test(host)) host = 'https://' + host;
    if (!host.endsWith('/')) host += '/';
    return httpsUrl(host + String(purl).replace(/^\/+/, ''));
  }
  function qqMime(prefix, filename) {
    const value = String(prefix || filename || '').toUpperCase();
    if (value.startsWith('F000')) return 'audio/flac';
    if (value.startsWith('C400') || /\.m4a/i.test(value)) return 'audio/mp4';
    return 'audio/mpeg';
  }
  async function resolveQq(input, parsed, lxReady) {
    const mid = parseQqSongRef(input && input.chapterId, parsed);
    const level = qualityOf(input);
    const cookie = await qqCookie();
    const song = await qqGetSong(mid);
    const tryLx = async () => {
      if (!lxReady || !lxReady.ok || !lxReady.runtime) return null;
      try {
        return await lxResolveSong(lxReady.runtime, 'qq', song, qqSongItem(song), level);
      } catch {
        return null;
      }
    };
    if (await lxShouldPrefer(lxReady, 'qq', parsed.lxItem)) {
      const fromLx = await tryLx();
      if (fromLx) return {kind: 'audio', sources: [fromLx]};
    }
    const mediaMid = oneLine(song && song.file && song.file.media_mid, 80) || mid;
    const prefixes = level === 'lossless' ? ['F000', 'M800', 'M500']
      : level === 'exhigh' ? ['M800', 'M500', 'C400']
        : level === 'higher' ? ['M500', 'C400'] : ['M500'];
    const filenames = [];
    const mids = [];
    for (const prefix of prefixes) {
      const ext = prefix === 'F000' ? '.flac' : prefix === 'C400' ? '.m4a' : '.mp3';
      filenames.push(prefix + mediaMid + ext);
      mids.push(mid);
      if (mediaMid !== mid) {
        filenames.push(prefix + mid + mid + ext);
        mids.push(mid);
      }
    }
    const data = await qqPostMobile({
      module: 'music.vkey.GetVkey',
      method: 'UrlGetVkey',
      param: {
        uin: cookie.uin || '0', filename: filenames, guid: QQ_GUID,
        songmid: mids, songtype: filenames.map(() => 0), ctx: 0,
      },
    }, 'QQ音乐播放');
    const infos = data && Array.isArray(data.midurlinfo) ? data.midurlinfo : [];
    for (const info of infos) {
      const url = qqStreamUrl(info && info.purl, data && data.sip);
      if (!url || !declaredHost(url)) continue;
      const prefix = String(info.filename || '').slice(0, 4);
      const actual = prefix === 'F000' ? 'lossless' : prefix === 'M800' ? 'exhigh' : 'higher';
      const expires = Number(data && data.expiration);
      return {
        kind: 'audio',
        sources: [{
          id: 'qq:' + actual,
          label: 'QQ音乐 · ' + (LEVEL_NAMES[actual] || '在线播放'),
          url,
          mimeType: qqMime(prefix, info.filename),
          expiresAt: Number.isFinite(expires) && expires > 0 ? Math.round(Date.now() + expires * 1000) : null,
        }],
      };
    }
    if (lxReady && lxReady.mode === 'fallback') {
      const fromLx = await tryLx();
      if (fromLx) return {kind: 'audio', sources: [fromLx]};
    }
    const legacy = httpsUrl(song && song.url);
    if (legacy && declaredHost(legacy)) {
      return {
        kind: 'audio',
        sources: [{
          id: 'qq:fallback',
          label: 'QQ音乐 · 在线播放',
          url: legacy,
          mimeType: qqMime('', legacy),
          expiresAt: null,
        }],
      };
    }
    return previewAudio(input, 'QQ音乐该歌曲需要登录、VIP 或暂无可用版权；已按上游结果返回预览');
  }
  function sodaVideoModel(detail) {
    let raw = detail && detail.track_player ? detail.track_player.video_model : null;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { raw = null; }
    }
    const list = raw && Array.isArray(raw.video_list) ? raw.video_list : [];
    const duration = Number(raw && raw.video_duration);
    return {list, durationMs: Number.isFinite(duration) && duration > 0 ? Math.round(duration * 1000) : 0};
  }
  async function resolveSoda(input, parsed) {
    const id = parseSodaSongRef(input && input.chapterId, parsed);
    const level = qualityOf(input);
    const detail = await sodaTrack(id);
    const model = sodaVideoModel(detail);
    const want = level === 'lossless' ? 'lossless' : level === 'exhigh' ? 'highest'
      : level === 'higher' ? 'higher' : 'medium';
    const rank = {medium: 1, higher: 2, highest: 3, lossless: 4};
    const byTier = new Map();
    for (const stream of model.list) {
      if (!stream || !(stream.main_url || stream.backup_url)) continue;
      const meta = stream.video_meta && typeof stream.video_meta === 'object' ? stream.video_meta : {};
      const tier = String(meta.quality || stream.gear_des_key || 'medium').toLowerCase();
      const normalized = rank[tier] ? tier : 'medium';
      const current = byTier.get(normalized);
      if (!current || (Number(meta.real_bitrate || meta.bitrate || 0) > Number(current.meta.real_bitrate || current.meta.bitrate || 0))) {
        byTier.set(normalized, {stream, meta});
      }
    }
    const order = [want, ...Object.keys(rank).filter(tier => rank[tier] < rank[want]).sort((a, b) => rank[b] - rank[a]),
      ...Object.keys(rank).filter(tier => rank[tier] > rank[want]).sort((a, b) => rank[a] - rank[b])];
    for (const tier of order) {
      const chosen = byTier.get(tier);
      if (!chosen) continue;
      const url = httpsUrl(chosen.stream.main_url || chosen.stream.backup_url);
      if (!url || !declaredHost(url)) continue;
      const durationMs = Number(detail.track && detail.track.duration);
      const trial = model.durationMs > 0 && Number.isFinite(durationMs) && durationMs > 0
        && model.durationMs + 5000 < durationMs;
      const label = tier === 'lossless' ? '无损音质' : tier === 'highest' ? '极高音质'
        : tier === 'higher' ? '较高音质' : '标准音质';
      const container = String(chosen.meta.vtype || chosen.meta.codec_type || '').toLowerCase();
      return {
        kind: 'audio',
        sources: [{
          id: 'soda:' + tier,
          label: '汽水音乐 · ' + label,
          url,
          mimeType: container.includes('flac') ? 'audio/flac' : container.includes('mp4') || container.includes('aac') ? 'audio/mp4' : 'audio/mpeg',
          expiresAt: Number.isFinite(Number(chosen.stream.expire_at)) && Number(chosen.stream.expire_at) > 0
            ? Number(chosen.stream.expire_at) * 1000 : null,
          ...(trial ? {trial: true} : {}),
        }],
      };
    }
    return previewAudio(input, '汽水音乐暂无可用播放地址；可能需要登录、VIP 或受版权限制');
  }
  function sodaLrc(content) {
    const out = [];
    for (const line of String(content || '').split(/\r?\n/)) {
      const match = /^\[(\d{1,9}),(\d{1,9})\](.*)$/.exec(line.trim());
      if (!match) {
        if (/^\[\d{2}:\d{2}/.test(line.trim())) out.push(line.trim());
        continue;
      }
      const ms = Number(match[1]);
      const text = match[3].replace(/<[^>]*>/g, '').trim();
      if (!text) continue;
      const mm = String(Math.floor(ms / 60000)).padStart(2, '0');
      const ss = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
      const cc = String(Math.floor((ms % 1000) / 10)).padStart(2, '0');
      out.push('[' + mm + ':' + ss + '.' + cc + ']' + text);
    }
    return out.join('\n');
  }
  async function lyricsQq(input, parsed) {
    const mid = parseQqSongRef(input && input.chapterId, parsed);
    const result = await qqLyrics(mid);
    const text = result.lyric.trim();
    return {
      format: 'lrc',
      text,
      ...(result.translation.trim() ? {translation: result.translation} : {}),
    };
  }
  async function lyricsSoda(input, parsed) {
    const id = parseSodaSongRef(input && input.chapterId, parsed);
    const detail = await sodaTrack(id);
    const text = sodaLrc(detail.lyric && detail.lyric.content);
    return {format: 'lrc', text};
  }
  function qqCommentRow(row, artistNames) {
    if (!row || typeof row !== 'object') return null;
    const author = oneLine(row.Nick, 200);
    const verified = Number(row.IdentityType) > 0;
    const isSinger = verified && artistNames.some(name => nameKey(name) === nameKey(author));
    const reply = Array.isArray(row.SubComments) && row.SubComments[0] ? row.SubComments[0] : null;
    return {
      id: row.CmId !== undefined ? String(row.CmId) : '',
      author,
      content: blockText(row.Content, 4096),
      likedCount: Number(row.PraiseNum) || 0,
      timeLabel: timestampLabel(row.PubTime),
      verified,
      isSinger,
      ...(reply ? {replyAuthor: oneLine(reply.Nick, 200), replyContent: blockText(reply.Content, 2048)} : {}),
    };
  }
  function sodaCommentRow(row, artistNames) {
    if (!row || typeof row !== 'object') return null;
    const user = row.user && typeof row.user === 'object' ? row.user : {};
    const author = oneLine(user.nickname, 200);
    const verified = Number(row.user_artist_info && row.user_artist_info.user_artist_type) > 0;
    const isSinger = verified && artistNames.some(name => nameKey(name) === nameKey(author));
    return {
      id: row.id !== undefined ? String(row.id) : '',
      author,
      content: blockText(row.content, 4096),
      likedCount: Number(row.count_digged) || 0,
      timeLabel: timestampLabel(row.time_created),
      verified,
      isSinger,
    };
  }
  async function commentsQq(input, parsed) {
    const page = pageOf(input);
    if (page > 1) return {items: [], nextPage: null, hasMore: false};
    const mid = parseQqSongRef(input && input.chapterId, parsed);
    const song = await qqGetSong(mid);
    const songId = qqSongId(song);
    if (!songId) throw host.error('NOT_FOUND', 'QQ音乐没有返回该歌曲的评论标识');
    const artists = qqArtistNames(song);
    const firstHot = await qqComments(songId, true, 0, 15, '');
    const hotLast = firstHot.length ? firstHot[firstHot.length - 1].SeqNo : '';
    const secondHot = hotLast ? await qqComments(songId, true, 1, 15, hotLast) : [];
    let rows = firstHot.concat(secondHot).map(row => qqCommentRow(row, artists)).filter(Boolean);
    let groups = curateGenericComments(rows, artists);
    if (groups.high.length + groups.low.length < CURATED_COMMENT_LIMIT) {
      const firstNormal = await qqComments(songId, false, 0, 15, '');
      const normalLast = firstNormal.length ? firstNormal[firstNormal.length - 1].SeqNo : '';
      const secondNormal = normalLast ? await qqComments(songId, false, 1, 15, normalLast) : [];
      const normal = firstNormal.concat(secondNormal).map(row => qqCommentRow(row, artists)).filter(Boolean);
      rows = rows.concat(normal);
      groups = curateGenericComments(rows, artists);
    }
    const selected = groups.high.concat(groups.low).slice(0, CURATED_COMMENT_LIMIT);
    return {
      items: groups.singers.concat(selected).slice(0, 100),
      nextPage: null,
      hasMore: false,
    };
  }
  async function commentsSoda(input, parsed) {
    const page = pageOf(input);
    if (page > 1) return {items: [], nextPage: null, hasMore: false};
    const id = parseSodaSongRef(input && input.chapterId, parsed);
    const detail = await sodaTrack(id);
    const fields = sodaTrackFields(detail.track);
    const artists = fields ? fields.artists : [];
    let rows = (await sodaComments(id, 'hot', HOT_COMMENT_LIMIT)).map(row => sodaCommentRow(row, artists)).filter(Boolean);
    let groups = curateGenericComments(rows, artists);
    if (groups.high.length + groups.low.length < CURATED_COMMENT_LIMIT) {
      const normal = (await sodaComments(id, 'time', HOT_COMMENT_LIMIT)).map(row => sodaCommentRow(row, artists)).filter(Boolean);
      rows = rows.concat(normal);
      groups = curateGenericComments(rows, artists);
    }
    const selected = groups.high.concat(groups.low).slice(0, CURATED_COMMENT_LIMIT);
    return {
      items: groups.singers.concat(selected).slice(0, 100),
      nextPage: null,
      hasMore: false,
    };
  }
  async function profileQq() {
    const cookie = await qqCookie();
    if (!cookie.uin) return {loggedIn: false};
    let name = 'QQ音乐用户';
    try {
      const url = 'https://c.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg?cid=205360838&userid='
        + encodeURIComponent(cookie.uin) + '&reqfrom=1';
      const data = await getJson(url, {'User-Agent': QQ_WEB_UA, Referer: QQ_ORIGIN + '/'}, 'QQ音乐');
      const info = data && data.data && typeof data.data === 'object' ? data.data : {};
      name = oneLine(info.nickname || info.hostname, 200) || name;
    } catch { /* 保留基础登录态，避免首页因资料接口失败被当成未登录。 */ }
    return {loggedIn: true, nickname: name};
  }
  async function profileSoda() {
    const cookie = await sodaCookie();
    if (!cookie) return {loggedIn: false};
    try {
      const data = await sodaRequest('/luna/pc/me', {
        method: 'GET',
        query: await sodaPcQuery(),
        headers: sodaPcHeaders(cookie),
      });
      const info = data && (data.my_info || (data.data && data.data.my_info) || data.user);
      if (!info || typeof info !== 'object') return {loggedIn: false};
      const nickname = oneLine(info.nickname || info.name || info.simple_display_name, 200) || '汽水音乐用户';
      return {loggedIn: true, nickname};
    } catch {
      return {loggedIn: false};
    }
  }
  async function accountProfileQq() {
    const profile = await profileQq();
    if (!profile.loggedIn) return {signedIn: false};
    const cookie = await qqCookie();
    return {
      signedIn: true,
      displayName: profile.nickname,
      handle: cookie.uin ? 'QQ ' + cookie.uin : 'QQ音乐',
    };
  }
  async function accountProfileSoda() {
    const cookie = await sodaCookie();
    if (!cookie) return {signedIn: false};
    try {
      const data = await sodaRequest('/luna/pc/me', {
        method: 'GET',
        query: await sodaPcQuery(),
        headers: sodaPcHeaders(cookie),
      });
      const info = data && (data.my_info || (data.data && data.data.my_info) || data.user);
      if (!info || typeof info !== 'object') return {signedIn: false};
      const name = oneLine(info.nickname || info.name || info.simple_display_name, 200) || '汽水音乐用户';
      const avatar = imageResource(sodaImageUrl(info.medium_avatar_url || info.larger_avatar_url || info.avatar_url));
      return {
        signedIn: true,
        displayName: name,
        handle: '汽水音乐',
        ...(avatar ? {avatarUrl: avatar.url} : {}),
      };
    } catch {
      return {signedIn: false};
    }
  }
  async function libraryQq(input) {
    const page = pageOf(input);
    const cookie = await qqCookie();
    if (!cookie.uin) throw host.error('AUTH_REQUIRED', '请先登录QQ音乐账号');
    const url = 'https://c.y.qq.com/rsc/fcgi-bin/fcg_user_created_diss?hostuin=' + encodeURIComponent(cookie.uin)
      + '&sin=0&size=100&g_tk=5381&loginUin=0&format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0';
    const data = await getJson(url, {'User-Agent': QQ_WEB_UA, Referer: QQ_ORIGIN + '/'}, 'QQ音乐');
    const rows = data && data.data && Array.isArray(data.data.disslist) ? data.data.disslist : [];
    const items = uniqueItems(rows.map(row => qqPlaylistItem(row)));
    const offset = (page - 1) * PAGE_SIZE;
    return {
      items: items.slice(offset, offset + PAGE_SIZE),
      nextPage: offset + PAGE_SIZE < items.length ? page + 1 : null,
    };
  }
  async function librarySoda(input) {
    const page = pageOf(input);
    const cookie = await sodaCookie();
    if (!cookie) throw host.error('AUTH_REQUIRED', '请先登录汽水音乐账号');
    const data = await sodaRequest('/luna/pc/me/playlist', {
      method: 'GET',
      query: await sodaPcQuery(),
      headers: sodaPcHeaders(cookie),
    });
    const rows = data && Array.isArray(data.playlists) ? data.playlists : [];
    const items = uniqueItems(rows.map(row => sodaPlaylistItem(row)));
    const offset = (page - 1) * PAGE_SIZE;
    return {
      items: items.slice(offset, offset + PAGE_SIZE),
      nextPage: offset + PAGE_SIZE < items.length ? page + 1 : null,
    };
  }
  async function loginUiQq() {
    return {
      webLoginUrl: QQ_ORIGIN + '/',
      webLoginDesktopUrl: QQ_ORIGIN + '/',
      captureWebCookies: true,
      requiredCookies: ['uin'],
      cookieProbeUrls: [QQ_ORIGIN + '/'],
      webUserAgent: QQ_WEB_UA,
      tips: '推荐用手机 QQ 扫码登录 QQ 音乐；扫码不可用时也可在打开的 QQ 音乐网页中登录。登录态仅由 Orbis 保存在本机。',
    };
  }
  async function loginUiSoda() {
    return {
      qrLogin: true,
      tips: '使用汽水音乐或抖音 App 扫描二维码登录自己的账号；登录态仅由 Orbis 保存在本机。',
    };
  }
  async function qrStartSoda() {
    const device = await sodaDevice();
    const query = {
      aid: '386088', device_id: device.did, iid: device.iid, cdid: '',
      device_platform: 'PC', version_code: '3.7.0', version_name: '3.7.0',
      channel: 'official', os: 'Windows', language: 'zh',
      passport_jssdk_version: '4.2.3', passport_jssdk_type: 'lite',
      is_from_ttaccountsdk: '1', account_sdk_source: 'web',
      next: 'https://api.qishui.com', need_logo: 'false', need_short_url: 'false',
      is_new_login: '1',
    };
    const response = await requestHost(SODA_API + '/passport/web/get_qrcode/?' + encodeForm(query), {
      method: 'GET',
      headers: {'User-Agent': SODA_PC_UA, Accept: 'application/json'},
    });
    const data = jsonOfResponse(response, '汽水音乐');
    const info = data && data.data && typeof data.data === 'object' ? data.data : data;
    if (!info || Number(info.error_code || 0) !== 0 || !info.qrcode || !info.token) {
      throw host.error('PARSE_ERROR', '汽水音乐没有返回有效的登录二维码');
    }
    const rawImage = String(info.qrcode);
    const imageBase64 = rawImage.replace(/^data:image\/[a-z+.-]+;base64,/i, '').replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/]+=*$/.test(imageBase64)) throw host.error('PARSE_ERROR', '汽水音乐二维码格式无效');
    const cookie = mergeSetCookies(await sodaCookie(), response);
    if (cookie) await setCookie(SODA_API + '/', cookie);
    const expires = Number(info.expire_time);
    const expiresIn = Number.isFinite(expires) && expires > 0
      ? Math.max(1, Math.min(900, Math.round(expires - Date.now() / 1000))) : 300;
    return {
      qrId: String(info.token),
      imageBase64,
      expiresIn,
      context: {platform: 'soda', token: String(info.token), cookies: cookie},
      message: '请使用汽水音乐或抖音 App 扫码登录',
    };
  }
  async function qrPollSoda(input) {
    const context = input && input.context && typeof input.context === 'object' ? input.context : {};
    const token = input && typeof input.qrId === 'string' && input.qrId
      ? input.qrId : (typeof context.token === 'string' ? context.token : '');
    if (!/^[A-Za-z0-9_-]{8,160}$/.test(token)) return {status: 'expired', message: '二维码已失效，请重新获取'};
    const device = await sodaDevice();
    const query = {
      aid: '386088', device_id: device.did, iid: device.iid, cdid: '',
      device_platform: 'PC', version_code: '3.7.0', version_name: '3.7.0',
      channel: 'official', os: 'Windows', language: 'zh',
      passport_jssdk_version: '4.2.3', passport_jssdk_type: 'lite',
      is_from_ttaccountsdk: '1', account_sdk_source: 'web',
    };
    const form = {
      need_logo: 'false', need_short_url: 'false', is_frontier: 'true', token,
      is_new_login: '1', next: 'https://api.qishui.com',
    };
    let cookie = typeof context.cookies === 'string' && context.cookies ? context.cookies : await sodaCookie();
    const headers = {
      'User-Agent': SODA_PC_UA,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (cookie) headers.Cookie = cookie;
    const response = await requestHost(SODA_API + '/passport/web/check_qrconnect/?' + encodeForm(query), {
      method: 'POST',
      headers,
      body: encodeForm(form),
    });
    const data = jsonOfResponse(response, '汽水音乐');
    cookie = mergeSetCookies(cookie, response);
    if (cookie) await setCookie(SODA_API + '/', cookie);
    const info = data && data.data && typeof data.data === 'object' ? data.data : data;
    const errorCode = Number(info && info.error_code) || 0;
    if (errorCode !== 0) {
      if (errorCode === 2046) return {status: 'error', message: '汽水音乐要求安全验证，请刷新二维码后重试'};
      return {status: 'error', message: oneLine(info && (info.description || info.message), 200) || '汽水音乐扫码登录失败'};
    }
    const status = String(info && info.status || '').toLowerCase();
    if (status === 'scanned' || status === '2') {
      return {status: 'scanned', message: '已扫码，请在手机上确认登录', context: {...context, cookies: cookie}};
    }
    if (status === 'expired' || status === '4') return {status: 'expired', message: '二维码已过期，请重新获取'};
    if (status === 'refused' || status === 'rejected') return {status: 'error', message: '已在手机上取消登录'};
    if (status === 'confirmed' || status === '3' || (info && (info.session_cookie || info.auth))) {
      if (info.session_cookie) cookie = mergeSetCookies(cookie, {headers: {'set-cookie': [info.session_cookie]}});
      if (info.auth && info.auth.sessionid) cookie = mergeSetCookies(cookie, {headers: {'set-cookie': ['sessionid=' + info.auth.sessionid + '; Path=/']}});
      if (!cookie) return {status: 'error', message: '汽水音乐没有返回登录凭据'};
      await setCookie(SODA_API + '/', cookie);
      let profile = null;
      try {
        const me = await sodaRequest('/luna/pc/me', {
          method: 'GET',
          query: await sodaPcQuery(),
          headers: sodaPcHeaders(cookie),
        });
        profile = me && (me.my_info || (me.data && me.data.my_info) || me.user);
      } catch { /* 下方统一报错 */ }
      if (!profile) return {status: 'error', message: '汽水音乐登录态校验失败，请刷新二维码重试'};
      const nickname = oneLine(profile.nickname || profile.name || profile.simple_display_name, 200) || '汽水音乐用户';
      return {
        status: 'confirmed',
        cookie,
        cookiesByOrigin: {'https://api.qishui.com': cookie},
        user: {nickname},
      };
    }
    return {status: 'pending', message: '等待扫码', context: {...context, cookies: cookie}};
  }
  async function logoutPlatform(platform) {
    const origins = platform === 'qq'
      ? ['https://y.qq.com/', 'https://u.y.qq.com/', 'https://c.y.qq.com/']
      : platform === 'soda'
        ? ['https://api.qishui.com/', 'https://open.douyin.com/']
        : ['https://music.163.com/', 'https://*.music.163.com/', 'https://*.music.126.net/'];
    for (const origin of origins) {
      try { await host.cookies.clear(origin); } catch { /* 继续清理其他域。 */ }
    }
    return {ok: true};
  }

  // ---------- 接口封装 ----------

  function idsParam(ids) {
    return encodeURIComponent('[' + ids.join(',') + ']');
  }
  async function songDetails(ids) {
    if (!ids.length) return [];
    let data;
    try {
      data = await api('/api/song/detail?ids=' + idsParam(ids));
    } catch (error) {
      if (!error || (error.code !== 'ACCESS_DENIED' && error.code !== 'CAPTCHA_REQUIRED')) throw error;
      data = await weapiCall('/api/song/detail', {ids: '[' + ids.join(',') + ']'});
    }
    return Array.isArray(data.songs) ? data.songs : [];
  }
  async function accountData() {
    const data = await api('/api/nuser/account/get');
    if (!data || !data.account || !data.profile || data.profile.userId === undefined || data.profile.userId === null) {
      return null;
    }
    return {account: data.account, profile: data.profile};
  }
  async function profileResult() {
    const data = await accountData();
    if (!data) return {loggedIn: false};
    return {
      loggedIn: true,
      nickname: oneLine(data.profile.nickname, 200) || oneLine(data.account.userName, 200) || '网易云用户',
    };
  }
  async function playlistTrackIds(id) {
    const key = 'netease.pl.' + id;
    let cached = null;
    try {
      cached = await host.storage.get(key);
    } catch { /* 存储不可用时直接走网络。 */ }
    if (cached) {
      const ids = cached.split(',').filter(Boolean);
      if (ids.length) return ids;
    }
    const data = await api('/api/v6/playlist/detail?id=' + id);
    const playlist = data.playlist;
    if (!playlist || String(playlist.id) !== id) throw host.error('NOT_FOUND', '网易云上没有找到该歌单');
    const raw = Array.isArray(playlist.trackIds) && playlist.trackIds.length
      ? playlist.trackIds
      : (Array.isArray(playlist.tracks) ? playlist.tracks : []);
    const ids = [];
    const seen = new Set();
    for (const entry of raw) {
      const value = entry && typeof entry === 'object' ? entry.id : entry;
      const songId = safeId(value);
      if (!songId || seen.has(songId)) continue;
      seen.add(songId);
      ids.push(songId);
    }
    const csv = ids.join(',');
    // 控制缓存体积（单值不超过约 160 KB，总量在宿主 256 KiB 配额内较稳妥）。
    if (csv && csv.length <= 160000) {
      try {
        await host.storage.set(key, csv, {ttlMs: 600000});
      } catch { /* 配额不足时放弃缓存，不影响结果。 */ }
    }
    return ids;
  }
  async function likedPlaylistId() {
    const data = await accountData();
    if (!data) return '';
    const uid = safeId(data.profile.userId);
    if (!uid) return '';
    const key = 'netease.liked.' + uid;
    try {
      const cached = await host.storage.get(key);
      if (cached && /^[0-9]{1,20}$/.test(cached)) return cached;
    } catch { /* read from network */ }
    const playlists = await api('/api/user/playlist?uid=' + uid + '&limit=100&offset=0&includeVideo=true');
    const rows = Array.isArray(playlists.playlist) ? playlists.playlist : [];
    const liked = rows.find(row => Number(row.specialType) === 5)
      || rows.find(row => row && typeof row.name === 'string' && row.name.includes('我喜欢的音乐'));
    const id = liked ? safeId(liked.id) : '';
    if (!id) return '';
    try { await host.storage.set(key, id, {ttlMs: 600000}); } catch { /* ignore cache */ }
    return id;
  }
  async function likedSongsPage(page) {
    const playlistId = await likedPlaylistId();
    if (!playlistId) return null;
    const ids = await playlistTrackIds(playlistId);
    if (!ids.length) return null;
    const offset = (page - 1) * PAGE_SIZE;
    if (offset >= ids.length) return {items: [], nextPage: null, playlistId};
    const chunk = ids.slice(offset, offset + PAGE_SIZE);
    const songs = await songDetails(chunk);
    const byId = new Map();
    for (const song of songs) byId.set(String(song.id), song);
    const items = [];
    const seen = new Set();
    for (const songId of chunk) {
      const song = byId.get(songId);
      if (!song) continue;
      const item = songItem(song);
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    return {items, nextPage: offset + PAGE_SIZE < ids.length ? page + 1 : null, playlistId};
  }
  async function likedPlaylistSummary(playlistId) {
    const id = safeId(playlistId);
    if (!id) return null;
    const key = 'netease.likedinfo.' + id;
    try {
      const raw = await host.storage.get(key);
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached && String(cached.id) === id) return cached;
      }
    } catch { /* fetch below */ }
    let data;
    try {
      data = await api('/api/v6/playlist/detail?id=' + id);
    } catch {
      return null;
    }
    const row = data && data.playlist;
    if (!row || String(row.id) !== id) return null;
    const count = Number(row.trackCount);
    const summary = {
      id,
      name: oneLine(row.name, 1024) || '我喜欢的音乐',
      coverImgUrl: typeof row.coverImgUrl === 'string' ? row.coverImgUrl : '',
      creator: row.creator && typeof row.creator === 'object'
        ? {nickname: oneLine(row.creator.nickname, 200)}
        : {nickname: '网易云音乐'},
      description: blockText(row.description, 65536),
      specialType: 5,
      ...(Number.isFinite(count) && count >= 0 ? {trackCount: Math.trunc(count)} : {}),
    };
    try {
      await host.storage.set(key, JSON.stringify(summary), {ttlMs: 600000});
    } catch { /* 配额不足时下次重新取，不影响卡片。 */ }
    return summary;
  }
  function chaptersPage(songs, page) {
    const list = [];
    const seen = new Set();
    for (const song of songs) {
      if (!song || song.id === undefined || song.id === null) continue;
      const chapter = chapterFromSong(song);
      if (seen.has(chapter.id)) continue;
      seen.add(chapter.id);
      list.push(chapter);
    }
    const offset = (page - 1) * TRACK_PAGE_SIZE;
    return {
      items: list.slice(offset, offset + TRACK_PAGE_SIZE),
      nextPage: offset + TRACK_PAGE_SIZE < list.length ? page + 1 : null,
    };
  }
  function songItemsPage(songs, page) {
    const rows = Array.isArray(songs) ? songs : [];
    const offset = (page - 1) * PAGE_SIZE;
    const items = uniqueItems(rows.slice(offset, offset + PAGE_SIZE).map(song => song && song.id !== undefined ? songItem(song) : null));
    return {items, nextPage: offset + PAGE_SIZE < rows.length ? page + 1 : null};
  }
  function pickSearchType(filter) {
    const raw = filter && filter.type;
    const value = Array.isArray(raw) ? raw[0] : typeof raw === 'string' ? raw : '';
    return typeof value === 'string' && Object.hasOwn(SEARCH_TYPES, value) ? value : 'song';
  }
  function qualityOf(input) {
    const preferred = input && typeof input.preferredLevel === 'string' ? input.preferredLevel : '';
    const setting = input && input.settings && typeof input.settings.level === 'string' ? input.settings.level : '';
    if (Object.hasOwn(LEVELS, preferred)) return preferred;
    if (Object.hasOwn(LEVELS, setting)) return setting;
    return 'exhigh';
  }
  function mimeOf(entry, url) {
    const raw = String((entry && (entry.type || entry.encodeType)) || '').toLowerCase();
    if (Object.hasOwn(MIME, raw)) return MIME[raw];
    const match = /\.([a-z0-9]{2,5})(?:$|[?#])/i.exec(url);
    if (match && Object.hasOwn(MIME, match[1].toLowerCase())) return MIME[match[1].toLowerCase()];
    return 'audio/mpeg';
  }
  function fallbackQueryOf(input) {
    const parts = [];
    if (typeof input.title === 'string' && input.title.trim()) parts.push(input.title.trim());
    if (typeof input.artist === 'string' && input.artist.trim()) parts.push(input.artist.trim());
    return oneLine(parts.join(' '), 1024);
  }

  function commentTimeLabel(row) {
    if (row && typeof row.timeStr === 'string' && row.timeStr.trim()) {
      return oneLine(row.timeStr, 80);
    }
    const stamp = Number(row && row.time);
    if (!Number.isFinite(stamp) || stamp <= 0) return '';
    const date = new Date(stamp);
    if (Number.isNaN(date.getTime())) return '';
    const pad = value => String(value).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
      + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }
  function commentItem(row, prefix = '') {
    if (!row || typeof row !== 'object') return null;
    const tag = typeof prefix === 'string' ? prefix : '';
    const content = blockText(row.content, Math.max(0, 4096 - tag.length));
    if (!content) return null;
    const user = row.user && typeof row.user === 'object' ? row.user : {};
    const author = oneLine(user.nickname, 200);
    const liked = Number(row.likedCount);
    const label = commentTimeLabel(row);
    const commentId = row.commentId !== undefined && row.commentId !== null ? String(row.commentId) : '';
    let replyAuthor = '';
    let replyContent = '';
    if (Array.isArray(row.beReplied) && row.beReplied[0]) {
      const reply = row.beReplied[0];
      const replyUser = reply && reply.user && typeof reply.user === 'object' ? reply.user : {};
      replyAuthor = oneLine(replyUser.nickname, 200);
      replyContent = blockText(reply && reply.content, 2048);
    }
    return {
      ...(commentId ? {id: commentId} : {}),
      ...(author ? {author} : {}),
      content: tag + content,
      ...(Number.isSafeInteger(liked) && liked >= 0 ? {likedCount: liked} : {}),
      ...(label ? {timeLabel: label} : {}),
      ...(replyAuthor && replyContent ? {replyAuthor, replyContent} : {}),
    };
  }

  function nameKey(value) {
    return oneLine(value, 200).toLowerCase().replace(/[\s()（）\[\]【】<>《》·・\-_/\\\u3000-\u303f]/g, '');
  }
  function songArtistPairs(song) {
    const list = Array.isArray(song && song.ar) ? song.ar
      : Array.isArray(song && song.artists) ? song.artists : [];
    const artists = [];
    const seen = new Set();
    for (const artist of list) {
      if (!artist || typeof artist !== 'object') continue;
      const id = safeId(artist.id);
      const name = oneLine(artist.name, 200);
      const key = id || nameKey(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      artists.push({id, name});
    }
    return artists;
  }
  function uniqueCommentRows(rows) {
    const out = [];
    const seen = new Set();
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row || typeof row !== 'object') continue;
      const id = row.commentId !== undefined && row.commentId !== null ? String(row.commentId) : '';
      if (id) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      out.push(row);
    }
    return out;
  }
  function meaningfulCommentText(text) {
    return oneLine(text, 4096)
      .replace(/[\s\u3000-\u303f\uff00-\uffef\u2000-\u206f\u2600-\u27bf\ud800-\udfff\ufe0f]/g, '');
  }
  function commentHasSpam(text) {
    return SPAM_COMMENT_RE.test(text);
  }
  function curatorProfileEntry(value) {
    return value && typeof value === 'object'
      && typeof value.artistId === 'string' && typeof value.artistName === 'string';
  }
  async function loadArtistProfileCache() {
    try {
      const raw = await host.storage.get(ARTIST_PROFILE_CACHE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  async function saveArtistProfileCache(cache) {
    if (!cache || typeof cache !== 'object') return;
    try {
      const keys = Object.keys(cache);
      if (keys.length > 80) {
        for (const key of keys.slice(0, keys.length - 80)) delete cache[key];
      }
      await host.storage.set(ARTIST_PROFILE_CACHE_KEY, JSON.stringify(cache), {ttlMs: 86400000});
    } catch { /* 缓存失败不影响评论读取。 */ }
  }
  async function artistProfileOf(userId, cache) {
    if (curatorProfileEntry(cache[userId])) return cache[userId];
    let data;
    try {
      data = await weapiCall('/api/v1/user/detail/' + encodeURIComponent(userId), {});
    } catch {
      return null;
    }
    const profile = data && data.profile && typeof data.profile === 'object' ? data.profile : null;
    if (!profile) return null;
    const result = {
      artistId: safeId(profile.artistId),
      artistName: oneLine(profile.artistName, 200),
    };
    cache[userId] = result;
    return result;
  }
  function findArtistCandidates(rows, artists) {
    if (!artists.length) return [];
    const names = artists.map(artist => nameKey(artist.name)).filter(Boolean);
    const byUser = new Map();
    let order = 0;
    for (const row of rows) {
      const user = row && row.user && typeof row.user === 'object' ? row.user : null;
      const userId = user ? safeId(user.userId) : '';
      if (!userId) { order += 1; continue; }
      const nick = nameKey(user.nickname);
      let score = 0;
      for (const name of names) {
        if (!nick || !name) continue;
        if (nick === name) score = Math.max(score, 100);
        else if (nick.includes(name) && name.length >= 2) score = Math.max(score, 80);
        else if (name.includes(nick) && nick.length >= 2) score = Math.max(score, 40);
      }
      const avatarType = user.avatarDetail && typeof user.avatarDetail === 'object'
        ? Number(user.avatarDetail.userType)
        : 0;
      if (Number(user.userType) === 2 || avatarType === 2) score = Math.max(score, 60);
      if (score <= 0) { order += 1; continue; }
      const previous = byUser.get(userId);
      if (!previous || previous.score < score) {
        byUser.set(userId, {userId, score, order: previous ? previous.order : order});
      }
      order += 1;
    }
    return [...byUser.values()].sort((a, b) => b.score - a.score || a.order - b.order);
  }
  async function findSingerUserIds(rows, artists, cache) {
    if (!artists.length) return new Set();
    const candidates = findArtistCandidates(rows, artists).slice(0, MAX_ARTIST_CANDIDATES);
    const artistIds = artists.map(artist => artist.id).filter(Boolean);
    const hasIds = artistIds.length > 0;
    const artistNames = artists.map(artist => nameKey(artist.name)).filter(Boolean);
    const singerIds = new Set();
    for (const candidate of candidates) {
      const profile = await artistProfileOf(candidate.userId, cache);
      if (!profile) continue;
      let matched = false;
      if (hasIds && profile.artistId) {
        matched = artistIds.includes(profile.artistId);
      } else if (profile.artistName) {
        matched = artistNames.includes(nameKey(profile.artistName));
      }
      if (matched) singerIds.add(candidate.userId);
    }
    return singerIds;
  }
  function curatedCommentGroups(rows, singerIds) {
    const singerItems = [];
    const high = [];
    const low = [];
    const seenIds = new Set();
    const seenContents = new Set();
    for (const row of rows) {
      const user = row && row.user && typeof row.user === 'object' ? row.user : {};
      const userId = safeId(user.userId);
      if (userId && singerIds.has(userId)) {
        const item = commentItem(row, SINGER_TAG_PREFIX);
        if (!item) continue;
        if (item.id) {
          if (seenIds.has(item.id)) continue;
          seenIds.add(item.id);
        }
        singerItems.push(item);
        continue;
      }
      const item = commentItem(row);
      if (!item) continue;
      if (item.id) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
      }
      const text = blockText(row.content, 4096);
      if (commentHasSpam(text)) continue;
      const bare = meaningfulCommentText(text);
      if (!bare) continue;
      const key = oneLine(text, 4096).replace(/\s+/g, '').toLowerCase();
      if (seenContents.has(key)) continue;
      seenContents.add(key);
      if (bare.length >= 5) high.push(item);
      else low.push(item);
    }
    return {singerItems, high, low};
  }

  function emKeyOf(raw) {
    if (typeof raw !== 'string') return '';
    const text = raw.trim();
    if (!text) return '';
    let key = text;
    const match = /(?:^|[?&])key=([^&#\s]+)/.exec(text);
    if (match) key = match[1];
    try { key = decodeURIComponent(key); } catch { /* keep the raw value */ }
    return /^[A-Za-z0-9_-]{16,128}$/.test(key) ? key : '';
  }
  function emSettingsOf(input) {
    const settings = input && input.settings && typeof input.settings === 'object' ? input.settings : {};
    const key = emKeyOf(settings.emKey);
    const mode = settings.emMode === 'em' || settings.emMode === 'off' ? settings.emMode : 'auto';
    return {key, mode: key ? mode : 'off'};
  }
  function emMime(quality) {
    const q = String(quality || '').toLowerCase();
    if (['flac', 'flac24bit', 'hires', 'master', 'jyeffect', 'sky'].includes(q)) return 'audio/flac';
    return 'audio/mpeg';
  }
  async function emSource(songId, level, key) {
    const quality = EM_QUALITY[level] || '320k';
    const url = EM_API_BASE + '/url?source=wy&songId=' + encodeURIComponent(songId)
      + '&quality=' + encodeURIComponent(quality);
    const response = await host.request({
      url,
      method: 'GET',
      headers: {
        'X-Request-Key': key,
        'User-Agent': EM_API_UA,
        Accept: 'application/json, text/plain, */*',
      },
    });
    if (response.status < 200 || response.status >= 300) return null;
    let data;
    try { data = JSON.parse(response.body); } catch { return null; }
    if (!data || Number(data.code) !== 200) return null;
    const stream = httpsUrl(data.url);
    if (!stream || !declaredHost(stream)) return null;
    const actualQuality = typeof data.quality === 'string' && data.quality ? data.quality : quality;
    const expires = Number(data.urlExpiresAt);
    const expiresAt = Number.isFinite(expires) && expires > 0 ? Math.round(expires * 1000) : null;
    return {
      id: 'em:' + actualQuality,
      label: EM_LABELS[actualQuality] || ('EM ' + actualQuality),
      url: stream,
      mimeType: emMime(actualQuality),
      expiresAt: Number.isSafeInteger(expiresAt) && expiresAt > 0 ? expiresAt : null,
    };
  }
  async function officialResolution(songId, level) {
    let data;
    try {
      data = await api('/api/song/enhance/player/url/v1', {
        method: 'POST',
        form: {ids: '[' + songId + ']', level, encodeType: LEVEL_ENCODE[level]},
      });
    } catch (error) {
      if (!error || (error.code !== 'ACCESS_DENIED' && error.code !== 'CAPTCHA_REQUIRED')) throw error;
      data = await weapiCall('/api/song/enhance/player/url/v1', {
        ids: '[' + songId + ']', level, encodeType: LEVEL_ENCODE[level],
      });
    }
    const list = Array.isArray(data.data) ? data.data : [];
    const entry = list.find(row => row && String(row.id) === songId) || list[0];
    if (!entry) throw host.error('NOT_FOUND', '网易云没有返回该歌曲的播放信息');
    const actualLevel = typeof entry.level === 'string' ? entry.level : level;
    const url = httpsUrl(entry.url);
    if (!url || !declaredHost(url)) return {entry, actualLevel, source: null};
    const expi = Number(entry.expi);
    const expiresAt = Number.isFinite(expi) && expi > 0 ? Math.round(Date.now() + expi * 1000) : null;
    return {
      entry,
      actualLevel,
      source: {
        id: 'netease:' + actualLevel,
        label: LEVEL_NAMES[actualLevel] || '在线播放',
        url,
        mimeType: mimeOf(entry, url),
        expiresAt: Number.isSafeInteger(expiresAt) && expiresAt > 0 ? expiresAt : null,
        ...(entry.freeTrialInfo ? {trial: true} : {}),
      },
    };
  }
  function previewAudio(input, message) {
    const fallback = fallbackQueryOf(input);
    return {
      kind: 'audio',
      previewOnly: true,
      sources: [],
      notice: message,
      ...(fallback ? {fallbackQuery: fallback} : {}),
    };
  }

  // ---------- 插件方法 ----------

  return {
    async settings() {
      return {items: [
        {
          key: 'platform',
          title: '首页平台',
          description: '自动：登录哪个用哪个，多个都登录时按 网易云音乐 > QQ音乐 > 汽水音乐；也可以固定为某一个平台，不受登录状态影响。',
          type: 'radio',
          defaultValue: 'auto',
          options: {
            auto: '自动（按登录优先级）',
            ...PLATFORM_NAMES,
          },
        },
        {
          key: 'searchScope',
          title: '搜索平台',
          description: '默认同时搜索网易云、QQ音乐和汽水音乐；只配置 LX 音源且三个平台都未登录时，会自动改用 LX 音源搜索，也可手动选「仅LX音源」。',
          type: 'radio',
          defaultValue: 'all',
          options: SEARCH_SCOPES,
        },
        {
          key: 'level',
          title: '播放音质',
          description: '极高/无损取决于账号权益与歌曲本身；不可用时会在官方与 EM 音源之间回退。',
          type: 'radio',
          defaultValue: 'exhigh',
          options: {
            standard: '标准 128k',
            higher: '较高 192k',
            exhigh: '极高 320k',
            lossless: '无损 FLAC',
          },
        },
        {
          key: 'emKey',
          title: 'EM 音源 Key / 订阅链接',
          description: '请填自己的 EM key 或完整订阅链接（api.guazi.fun）；本包不附带任何 key，留空即关闭 EM。',
          type: 'secret',
          defaultValue: EM_DEFAULT_KEY,
        },
        {
          key: 'emMode',
          title: 'EM 音源播放策略',
          description: 'auto 先试官方，失败或音质不足时用 EM；em 先试 EM；off 只用官方。',
          type: 'radio',
          defaultValue: 'auto',
          options: {
            auto: '官方优先，按需用 EM',
            em: 'EM 音源优先',
            off: '关闭 EM，仅用官方',
          },
        },
        {
          key: 'lxMode',
          title: 'LX 音源播放策略',
          description: '导入 LX Music 自定义源脚本后使用；fallback 官方失败时用 LX，prefer 优先用 LX，off 关闭。脚本会在插件沙箱内执行，请只导入可信来源。',
          type: 'radio',
          defaultValue: 'fallback',
          options: {
            fallback: '官方失败时用 LX',
            prefer: 'LX 音源优先',
            off: '关闭 LX 音源',
          },
        },
        {
          key: 'lxScriptUrl',
          title: 'LX 音源脚本地址',
          description: '填 LX Music 自定义源 .js 直链；插件会下载后执行。脚本里的网络域名需在插件权限内，否则请开启单插件信任 / 宽松网络模式。留空则使用下面的粘贴内容。',
          type: 'text',
          defaultValue: '',
        },
        {
          key: 'lxScript',
          title: 'LX 音源脚本内容',
          description: '直接粘贴 LX Music 自定义源脚本；有内容时优先于上面的脚本地址。脚本在插件沙箱中执行，请只导入可信来源。',
          type: 'text',
          defaultValue: '',
        },
        {
          key: 'lxSelfTest',
          title: '导入后自动自测',
          description: '脚本首次使用或内容变化时，自动测试搜索、音乐详情、歌词和 LX 取链；结果写入插件本地状态，并在来源账号页显示摘要。',
          type: 'toggle',
          defaultValue: true,
        },
        {
          key: 'lxTestQuery',
          title: 'LX 自测关键词',
          description: '自动自测时用这个关键词找一首歌；默认「周杰伦」。',
          type: 'text',
          defaultValue: '周杰伦',
        },
      ]};
    },

    async filters() {
      return {items: {
        type: {title: '搜索类型', default: 'song', options: SEARCH_TYPES},
      }};
    },

    async latest(input) {
      const lxReady = await lxEnsure(input).catch(() => null);
      const candidates = await homePlatformCandidates(input, lxReady);
      let lastError = null;
      for (const platform of candidates) {
        try {
          const result = platform === 'lx'
            ? await latestLx(input, lxReady)
            : platform === 'qq'
            ? await latestQq(input)
            : platform === 'soda'
              ? await latestSoda(input)
              : await latestNetease(input);
          if (result && Array.isArray(result.items) && result.items.length > 0) return result;
        } catch (error) {
          lastError = error;
        }
      }
      if (lastError) throw lastError;
      return {items: [], nextPage: null};
    },

    async search(input) {
      const lxReady = await lxEnsure(input).catch(() => null);
      const page = pageOf(input);
      const query = oneLine(input && input.query, 200);
      const authorId = safeId(input && input.authorId);
      const type = pickSearchType(input && input.filter);
      let scope = authorId ? 'netease' : searchScopeOf(input);
      if (!query && !authorId) return {items: [], nextPage: null};
      if (scope === 'all' && lxReadyUsable(lxReady) && !(await lxAnyPlatformLoggedIn())) {
        scope = 'lx';
      }
      if (scope === 'lx') return searchLxPlatform(input, query, page, type, authorId, lxReady);
      if (scope === 'netease') return searchNetease(input, query, page, authorId);
      if (scope === 'qq') return searchQqPlatform(input, query, page, type, authorId);
      if (scope === 'soda') return searchSodaPlatform(input, query, page, type, authorId);
      const entries = await Promise.all(PLATFORM_ORDER.map(async platform => {
        try {
          const result = platform === 'netease'
            ? await searchNetease(input, query, page, authorId)
            : platform === 'qq'
              ? await searchQqPlatform(input, query, page, type, authorId)
              : await searchSodaPlatform(input, query, page, type, authorId);
          return {platform, result};
        } catch {
          return null;
        }
      }));
      const items = mergeSearchResults(entries, query, type);
      const nextPage = entries.some(entry => entry && entry.result && entry.result.nextPage) ? page + 1 : null;
      return {items, nextPage};
    },

    async detail(input) {
      await lxEnsure(input).catch(() => null);
      const rawItemId = input && typeof input === 'object' ? input.itemId : '';
      const parsed = parseAnyItemId(inputItemIdRaw(input));
      if (parsed.platform === 'qq') {
        const result = await detailQq(input, parsed);
        return parsed.lxItem ? lxDisplayItem(result) : result;
      }
      if (parsed.platform === 'soda') {
        const result = await detailSoda(input, parsed);
        return parsed.lxItem ? lxDisplayItem(result) : result;
      }
      const {kind, id} = parsed;
      if (kind === 'song') {
        const songs = await songDetails([id]);
        const song = songs.find(row => String(row.id) === id);
        if (!song) throw host.error('NOT_FOUND', '网易云上没有找到该歌曲');
        const result = withOriginalItemId(songItem(song), rawItemId);
        return parsed.lxItem ? lxDisplayItem(result) : result;
      }
      if (kind === 'playlist') {
        const data = await api('/api/v6/playlist/detail?id=' + id);
        const playlist = data.playlist;
        if (!playlist || String(playlist.id) !== id) throw host.error('NOT_FOUND', '网易云上没有找到该歌单');
        const result = withOriginalItemId(playlistItem(playlist), rawItemId);
        return parsed.lxItem ? lxDisplayItem(result) : result;
      }
      if (kind === 'album') {
        const data = await api('/api/v1/album/' + id);
        const album = data.album;
        if (!album || String(album.id) !== id) throw host.error('NOT_FOUND', '网易云上没有找到该专辑');
        const result = withOriginalItemId(albumItem(album), rawItemId);
        return parsed.lxItem ? lxDisplayItem(result) : result;
      }
      const data = await api('/api/v1/artist/' + id);
      const artist = data.artist;
      if (!artist || String(artist.id) !== id) throw host.error('NOT_FOUND', '网易云上没有找到该歌手');
      const result = withOriginalItemId(artistItem(artist), rawItemId);
      return parsed.lxItem ? lxDisplayItem(result) : result;
    },

    async chapters(input) {
      const parsed = parseAnyItemId(inputItemIdRaw(input));
      const page = pageOf(input);
      if (parsed.platform === 'qq') return chaptersQq(input, parsed, page);
      if (parsed.platform === 'soda') return chaptersSoda(input, parsed, page);
      const {kind, id} = parsed;
      if (kind === 'song') {
        if (page > 1) return {items: [], nextPage: null};
        const songs = await songDetails([id]);
        const song = songs.find(row => String(row.id) === id);
        if (!song) throw host.error('NOT_FOUND', '网易云上没有找到该歌曲');
        return {items: [chapterFromSong(song)], nextPage: null};
      }
      if (kind === 'album') {
        const data = await api('/api/v1/album/' + id);
        if (!data.album || String(data.album.id) !== id) throw host.error('NOT_FOUND', '网易云上没有找到该专辑');
        return chaptersPage(Array.isArray(data.songs) ? data.songs : [], page);
      }
      if (kind === 'artist') {
        const data = await api('/api/v1/artist/' + id);
        if (!data.artist || String(data.artist.id) !== id) throw host.error('NOT_FOUND', '网易云上没有找到该歌手');
        return chaptersPage(Array.isArray(data.hotSongs) ? data.hotSongs : [], page);
      }
      const ids = await playlistTrackIds(id);
      const offset = (page - 1) * TRACK_PAGE_SIZE;
      if (offset >= ids.length) return {items: [], nextPage: null};
      const chunk = ids.slice(offset, offset + TRACK_PAGE_SIZE);
      const songs = await songDetails(chunk);
      const byId = new Map();
      for (const song of songs) byId.set(String(song.id), song);
      const items = [];
      const seen = new Set();
      for (const songId of chunk) {
        const song = byId.get(songId);
        if (!song) continue;
        const chapter = chapterFromSong(song);
        if (seen.has(chapter.id)) continue;
        seen.add(chapter.id);
        items.push(chapter);
      }
      return {items, nextPage: offset + TRACK_PAGE_SIZE < ids.length ? page + 1 : null};
    },

    async resolve(input) {
      const lxReady = await lxEnsure(input).catch(() => null);
      const parsed = parseAnyItemId(inputItemIdRaw(input));
      if (parsed.platform === 'qq') return resolveQq(input, parsed, lxReady);
      if (parsed.platform === 'soda') return resolveSoda(input, parsed);
      const item = parsed;
      const songId = resolveSongId(input, item);
      if (item.kind === 'song' && item.id !== songId) {
        throw host.error('NOT_FOUND', '该曲目不属于此作品');
      }
      const level = qualityOf(input);
      const em = emSettingsOf(input);
      const preferLx = await lxShouldPrefer(lxReady, 'netease', item.lxItem);
      const tryLx = async () => {
        if (!lxReady || !lxReady.ok || !lxReady.runtime) return null;
        try {
          const songs = await songDetails([songId]);
          const raw = songs.find(row => row && String(row.id) === String(songId));
          if (!raw) return null;
          return await lxResolveSong(lxReady.runtime, 'netease', raw, songItem(raw), level);
        } catch {
          return null;
        }
      };
      if (preferLx) {
        const fromLx = await tryLx();
        if (fromLx) return {kind: 'audio', sources: [fromLx]};
      }
      let emTried = false;
      let emFailed = false;
      const tryEm = async () => {
        if (emTried || em.mode === 'off') return null;
        emTried = true;
        try {
          const source = await emSource(songId, level, em.key);
          if (!source) emFailed = true;
          return source;
        } catch {
          emFailed = true;
          return null;
        }
      };
      if (em.mode === 'em') {
        const fromEm = await tryEm();
        if (fromEm) return {kind: 'audio', sources: [fromEm]};
      }
      let official = null;
      let officialError = null;
      try {
        official = await officialResolution(songId, level);
      } catch (error) {
        officialError = error;
      }
      const requestedRank = QUALITY_RANK[level] || 0;
      if (official && official.source) {
        const actualRank = QUALITY_RANK[official.actualLevel] || 0;
        const meets = actualRank === 0 || actualRank >= requestedRank;
        if (em.mode === 'auto' && !meets) {
          const fromEm = await tryEm();
          if (fromEm) return {kind: 'audio', sources: [fromEm]};
          const fromLx = await tryLx();
          if (fromLx) return {kind: 'audio', sources: [fromLx]};
        }
        if (lxReady && lxReady.mode === 'fallback' && !meets) {
          const fromLx = await tryLx();
          if (fromLx) return {kind: 'audio', sources: [fromLx]};
        }
        return {kind: 'audio', sources: [official.source]};
      }
      if (em.mode !== 'off') {
        const fromEm = await tryEm();
        if (fromEm) return {kind: 'audio', sources: [fromEm]};
      }
      if (lxReady && lxReady.mode === 'fallback') {
        const fromLx = await tryLx();
        if (fromLx) return {kind: 'audio', sources: [fromLx]};
      }
      if (official) {
        const code = Number(official.entry && official.entry.code);
        let message = code === -110
          ? '该歌曲需要网易云 VIP 会员或已下架，当前账号无法直接播放'
          : '该歌曲暂无可用播放地址（可能受版权、地区或会员限制）';
        if (emFailed) message += '；EM 音源也未返回可用地址，请检查 Key、音质或配额';
        return previewAudio(input, message);
      }
      if (officialError) throw officialError;
      return previewAudio(input, '该歌曲暂无可用播放地址（可能受版权、地区或会员限制）');
    },

    async lyrics(input) {
      await lxEnsure(input).catch(() => null);
      const parsed = parseAnyItemId(inputItemIdRaw(input));
      if (parsed.platform === 'qq') return lyricsQq(input, parsed);
      if (parsed.platform === 'soda') return lyricsSoda(input, parsed);
      const item = parsed;
      const songId = resolveSongId(input, item);
      if (item.kind === 'song' && item.id !== songId) {
        throw host.error('NOT_FOUND', '该曲目不属于此作品');
      }
      const data = await api('/api/song/lyric?id=' + songId + '&lv=-1&kv=-1&tv=-1&rv=-1');
      const original = data && data.lrc && typeof data.lrc.lyric === 'string' ? data.lrc.lyric : '';
      const translation = data && data.tlyric && typeof data.tlyric.lyric === 'string' ? data.tlyric.lyric : '';
      const romaji = data && data.romalrc && typeof data.romalrc.lyric === 'string' ? data.romalrc.lyric : '';
      if (!original.trim()) {
        return {format: 'lrc', text: '', ...(data && data.nolyric === true ? {instrumental: true} : {})};
      }
      return {
        format: 'lrc',
        text: original.slice(0, 262144),
        ...(translation.trim() ? {translation: translation.slice(0, 262144)} : {}),
        ...(romaji.trim() ? {romaji: romaji.slice(0, 262144)} : {}),
      };
    },

    async comments(input) {
      const parsed = parseAnyItemId(inputItemIdRaw(input));
      if (parsed.platform === 'qq') return commentsQq(input, parsed);
      if (parsed.platform === 'soda') return commentsSoda(input, parsed);
      const item = parsed;
      const songId = resolveSongId(input, item);
      if (item.kind === 'song' && item.id !== songId) {
        throw host.error('NOT_FOUND', '该曲目不属于此作品');
      }
      const page = pageOf(input);
      // 只展示一页“歌手评论 + 30 条热评精选”，不再提供普通评论翻页。
      if (page > 1) return {items: [], nextPage: null, hasMore: false};
      const hot = await weapiCall('/api/v1/resource/hotcomments/R_SO_4_' + songId, {
        rid: songId,
        limit: HOT_COMMENT_LIMIT,
        offset: 0,
        beforeTime: 0,
      });
      let rows = uniqueCommentRows([
        ...(Array.isArray(hot.topComments) ? hot.topComments : []),
        ...(Array.isArray(hot.hotComments) ? hot.hotComments : []),
      ]);
      let artists = [];
      try {
        const songs = await songDetails([songId]);
        const song = songs.find(row => row && String(row.id) === songId);
        if (song) artists = songArtistPairs(song);
      } catch { /* 取不到歌曲信息时仍返回精选评论，只是无法标记歌手评论。 */ }
      const cache = await loadArtistProfileCache();
      let singerIds = await findSingerUserIds(rows, artists, cache);
      let groups = curatedCommentGroups(rows, singerIds);
      if (groups.high.length + groups.low.length < CURATED_COMMENT_LIMIT) {
        // 热评不足时用第一页普通评论补位；只补到 30 条，不再翻页。
        const normal = await weapiCall('/api/v1/resource/comments/R_SO_4_' + songId, {
          rid: songId,
          limit: HOT_COMMENT_LIMIT,
          offset: 0,
          beforeTime: 0,
        });
        const normalRows = (Array.isArray(normal.comments) ? [...normal.comments] : [])
          .sort((a, b) => Number((b && b.likedCount) || 0) - Number((a && a.likedCount) || 0));
        rows = uniqueCommentRows([...rows, ...normalRows]);
        singerIds = await findSingerUserIds(rows, artists, cache);
        groups = curatedCommentGroups(rows, singerIds);
      }
      await saveArtistProfileCache(cache);
      const selected = groups.high.concat(groups.low).slice(0, CURATED_COMMENT_LIMIT);
      const singers = groups.singerItems.slice(0, Math.max(0, 100 - selected.length));
      return {
        items: [...singers, ...selected],
        nextPage: null,
        hasMore: false,
      };
    },

    async profile(input) {
      const platform = platformOfInput(input);
      if (platform === 'qq') return profileQq();
      if (platform === 'soda') return profileSoda();
      return profileResult();
    },

    async account(input) {
      const platform = platformOfInput(input);
      if (platform === 'qq') return profileQq();
      if (platform === 'soda') return profileSoda();
      return profileResult();
    },

    async accountProfile(input) {
      const platform = platformOfInput(input);
      await lxEnsure(input).catch(() => null);
      let result;
      if (platform === 'qq') result = await accountProfileQq();
      else if (platform === 'soda') result = await accountProfileSoda();
      else {
        const data = await accountData();
        if (!data) result = {signedIn: false};
        else {
          const profile = data.profile;
          const vipType = Number(profile.vipType);
          const vipActive = Number.isFinite(vipType) && vipType > 0;
          const avatar = imageResource(profile.avatarUrl || data.account.avatarUrl);
          result = {
            signedIn: true,
            displayName: oneLine(profile.nickname, 200) || oneLine(data.account.userName, 200) || '网易云用户',
            handle: 'UID ' + String(profile.userId),
            ...(avatar ? {avatarUrl: avatar.url} : {}),
            vipActive,
            ...(vipActive ? {tierLabel: vipType === 11 ? '黑胶 VIP' : 'VIP'} : {tierLabel: '普通用户'}),
          };
        }
      }
      const summary = await lxStatusSummary(input);
      return summary ? {...result, quotaSummary: summary} : result;
    },

    async library(input) {
      const platform = platformOfInput(input);
      if (platform === 'qq') return libraryQq(input);
      if (platform === 'soda') return librarySoda(input);
      const page = pageOf(input);
      const data = await accountData();
      if (!data) throw host.error('AUTH_REQUIRED', '请先登录网易云音乐账号');
      const uid = safeId(data.profile.userId);
      if (!uid) throw host.error('PARSE_ERROR', '网易云账号信息不完整');
      const offset = (page - 1) * PAGE_SIZE;
      const list = await api('/api/user/playlist?uid=' + uid + '&limit=' + PAGE_SIZE + '&offset=' + offset + '&includeVideo=true');
      const rows = Array.isArray(list.playlist) ? list.playlist : [];
      const items = uniqueItems(rows.map(row => (row && row.id !== undefined ? playlistItem(row) : null)));
      const hasMore = list.more === true || (list.more === undefined && rows.length >= PAGE_SIZE);
      return {items, nextPage: rows.length > 0 && hasMore ? page + 1 : null};
    },

    async loginUi(input) {
      const platform = platformOfInput(input);
      const base = {
        subSources: SUB_SOURCES,
        scopeKey: 'platform',
        defaultSubSource: platform,
      };
      if (platform === 'qq') return {...(await loginUiQq()), ...base, qrLogin: true};
      if (platform === 'soda') return {...(await loginUiSoda()), ...base};
      return {
        qrLogin: true,
        webLoginUrl: ORIGIN + '/#/login',
        captureWebCookies: true,
        requiredCookies: ['MUSIC_U'],
        cookieProbeUrls: [ORIGIN + '/'],
        webUserAgent: UA,
        tips: '推荐使用网易云音乐 App 扫码登录；若扫码不可用，可在打开的网页中登录。会员歌曲需要账号本身有对应权益。',
        ...base,
      };
    },

    async qrLoginStart(input) {
      const platform = platformOfInput(input);
      if (platform === 'soda') return qrStartSoda();
      if (platform === 'qq') return qqQrStart();
      const data = await requestRaw('/api/login/qrcode/unikey?type=1', {method: 'POST'});
      const unikey = data && typeof data.unikey === 'string' ? data.unikey : '';
      if (Number(data && data.code) !== 200 || !/^[a-zA-Z0-9-]{8,80}$/.test(unikey)) {
        throw host.error('PARSE_ERROR', '网易云没有返回有效的登录二维码');
      }
      return {
        qrId: unikey,
        qrText: ORIGIN + '/login?codekey=' + encodeURIComponent(unikey),
        expiresIn: 300,
        message: '请使用网易云音乐 App 扫码并确认登录',
      };
    },

    async qrLoginPoll(input) {
      const platform = input && input.context && input.context.platform
        ? input.context.platform : platformOfInput(input);
      if (platform === 'soda') return qrPollSoda(input);
      if (platform === 'qq') return qqQrPoll(input);
      const qrId = input && typeof input.qrId === 'string' ? input.qrId : '';
      if (!/^[a-zA-Z0-9-]{8,80}$/.test(qrId)) {
        return {status: 'expired', message: '二维码已失效，请重新获取'};
      }
      const data = await requestRaw('/api/login/qrcode/client/login?key=' + encodeURIComponent(qrId) + '&type=1');
      const code = Number(data && data.code);
      if (code === 800) return {status: 'expired', message: '二维码已过期，请重新获取'};
      if (code === 801) return {status: 'pending', message: '等待扫码'};
      if (code === 802) return {status: 'scanned', message: '已扫码，请在手机上确认登录'};
      if (code === 803) {
        let data2 = await accountData();
        if (!data2) {
          await host.sleep(500);
          data2 = await accountData();
        }
        if (!data2) return {status: 'error', message: '登录确认未生效，请重新获取二维码'};
        let cookie = '';
        try { cookie = await host.cookies.get(ORIGIN); } catch { cookie = ''; }
        return {
          status: 'confirmed',
          ...(cookie && /(?:^|;\s*)MUSIC_U=/.test(cookie) ? {cookie} : {}),
          user: {nickname: oneLine(data2.profile.nickname, 200) || oneLine(data2.account.userName, 200) || '网易云用户'},
        };
      }
      return {status: 'error', message: oneLine(data && data.message, 200) || '扫码登录失败，请重新获取二维码'};
    },

    async logout(input) {
      return logoutPlatform(platformOfInput(input));
    },
  };
}
