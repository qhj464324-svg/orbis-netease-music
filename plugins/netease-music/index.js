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
      || host.endsWith('.music.126.net') || host === 'api.guazi.fun';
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
    };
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
      ]};
    },

    async filters() {
      return {items: {
        type: {title: '搜索类型', default: 'song', options: SEARCH_TYPES},
      }};
    },

    async latest(input) {
      const page = pageOf(input);
      // 首页优先直接展示登录用户的“我喜欢的音乐”；未登录或歌单为空时回退到新歌。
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
    },

    async search(input) {
      const page = pageOf(input);
      const query = oneLine(input && input.query, 200);
      const authorId = safeId(input && input.authorId);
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
    },

    async detail(input) {
      const rawItemId = input && typeof input === 'object' ? input.itemId : '';
      const {kind, id} = parseItemId(inputItemIdRaw(input));
      if (kind === 'song') {
        const songs = await songDetails([id]);
        const song = songs.find(row => String(row.id) === id);
        if (!song) throw host.error('NOT_FOUND', '网易云上没有找到该歌曲');
        return withOriginalItemId(songItem(song), rawItemId);
      }
      if (kind === 'playlist') {
        const data = await api('/api/v6/playlist/detail?id=' + id);
        const playlist = data.playlist;
        if (!playlist || String(playlist.id) !== id) throw host.error('NOT_FOUND', '网易云上没有找到该歌单');
        return withOriginalItemId(playlistItem(playlist), rawItemId);
      }
      if (kind === 'album') {
        const data = await api('/api/v1/album/' + id);
        const album = data.album;
        if (!album || String(album.id) !== id) throw host.error('NOT_FOUND', '网易云上没有找到该专辑');
        return withOriginalItemId(albumItem(album), rawItemId);
      }
      const data = await api('/api/v1/artist/' + id);
      const artist = data.artist;
      if (!artist || String(artist.id) !== id) throw host.error('NOT_FOUND', '网易云上没有找到该歌手');
      return withOriginalItemId(artistItem(artist), rawItemId);
    },

    async chapters(input) {
      const {kind, id} = parseItemId(inputItemIdRaw(input));
      const page = pageOf(input);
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
      const item = parseItemId(inputItemIdRaw(input));
      const songId = resolveSongId(input, item);
      if (item.kind === 'song' && item.id !== songId) {
        throw host.error('NOT_FOUND', '该曲目不属于此作品');
      }
      const level = qualityOf(input);
      const em = emSettingsOf(input);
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
        }
        return {kind: 'audio', sources: [official.source]};
      }
      if (em.mode !== 'off') {
        const fromEm = await tryEm();
        if (fromEm) return {kind: 'audio', sources: [fromEm]};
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
      const item = parseItemId(inputItemIdRaw(input));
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
      const item = parseItemId(inputItemIdRaw(input));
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

    async profile() {
      return profileResult();
    },

    async account() {
      return profileResult();
    },

    async accountProfile() {
      const data = await accountData();
      if (!data) return {signedIn: false};
      const profile = data.profile;
      const vipType = Number(profile.vipType);
      const vipActive = Number.isFinite(vipType) && vipType > 0;
      const avatar = imageResource(profile.avatarUrl || data.account.avatarUrl);
      return {
        signedIn: true,
        displayName: oneLine(profile.nickname, 200) || oneLine(data.account.userName, 200) || '网易云用户',
        handle: 'UID ' + String(profile.userId),
        ...(avatar ? {avatarUrl: avatar.url} : {}),
        vipActive,
        ...(vipActive ? {tierLabel: vipType === 11 ? '黑胶 VIP' : 'VIP'} : {tierLabel: '普通用户'}),
      };
    },

    async library(input) {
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

    async loginUi() {
      return {
        qrLogin: true,
        webLoginUrl: ORIGIN + '/#/login',
        captureWebCookies: true,
        requiredCookies: ['MUSIC_U'],
        cookieProbeUrls: [ORIGIN + '/'],
        webUserAgent: UA,
        tips: '推荐使用网易云音乐 App 扫码登录；若扫码不可用，可在打开的网页中登录。会员歌曲需要账号本身有对应权益。',
      };
    },

    async qrLoginStart() {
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

    async logout() {
      await host.cookies.clear();
      return {ok: true};
    },
  };
}
