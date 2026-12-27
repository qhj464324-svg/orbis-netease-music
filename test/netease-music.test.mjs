import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import createPlugin from '../plugins/netease-music/index.js';
import {createTestHost} from '../sdk/host-helpers.mjs';
import {validateManifest, validateMethods, validateResult} from '../sdk/validate.mjs';

const manifest = validateManifest(JSON.parse(await readFile(new URL('../plugins/netease-music/manifest.json', import.meta.url), 'utf8')));

const freeSong = {
  id: 5257138, name: '屋顶', fee: 8, dt: 319039,
  ar: [{id: 6452, name: '周杰伦'}, {id: 5000, name: '温岚'}],
  al: {id: 21110, name: '福气', picUrl: 'http://p1.music.126.net/cover-free.jpg'},
};
const vipSong = {
  id: 210049, name: '布拉格广场', fee: 1, dt: 294600,
  ar: [{id: 5002, name: '蔡依林'}, {id: 6452, name: '周杰伦'}],
  al: {id: 21111, name: '看我72变', picUrl: 'http://p2.music.126.net/cover-vip.jpg'},
};

function plain(data, status = 200) {
  return {status, body: JSON.stringify(data)};
}
function headerValue(input, name) {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(input.headers ?? {})) {
    if (key.toLowerCase() === wanted) return value;
  }
  return '';
}
function makeBigPlaylist(id, size) {
  const ids = [];
  for (let i = 0; i < size; i += 1) ids.push({id: 900000 + i});
  return {
    code: 200,
    playlist: {
      id, name: '大歌单', coverImgUrl: 'http://p1.music.126.net/cover-pl.jpg',
      trackCount: size, trackIds: ids, tracks: [], creator: {nickname: '测试用户'},
      description: '用于分页校验的歌单',
    },
  };
}
function generatedSong(id) {
  const n = id - 900000;
  return {
    id, name: '曲目 ' + (n + 1), fee: 8, dt: 1000 + n,
    ar: [{id: 100, name: '分页歌手'}],
    al: {id: 7000, name: '分页专辑', picUrl: 'http://p3.music.126.net/cover-page.jpg'},
  };
}

async function makeFixture(route) {
  const host = createTestHost({
    manifest,
    async request(input) {
      const result = await route(new URL(input.url), input);
      return result ?? {status: 404, body: ''};
    },
  });
  const plugin = validateMethods(createPlugin(host), manifest);
  const invoke = async (method, input = {}) => validateResult(method, await plugin[method](input), manifest, input);
  return {host, plugin, invoke};
}

test('manifest: 网易云音频插件的声明与能力完整', async () => {
  assert.equal(manifest.mediaType, 'audio');
  assert.deepEqual(manifest.features, ['browse', 'filters', 'account', 'accountProfile', 'library', 'lyrics', 'comments']);
  assert.deepEqual(manifest.subSources.map(row => row.id), ['netease', 'qq', 'soda']);
  assert.equal(manifest.defaultSubSource, 'netease');
  assert.ok(manifest.permissions.network.origins.includes('https://music.163.com'));
  assert.ok(manifest.permissions.network.origins.includes('https://*.music.126.net'));
  assert.ok(manifest.permissions.network.origins.includes('https://api.guazi.fun'));
  const {invoke} = await makeFixture(async () => plain({}));
  const settings = await invoke('settings');
  assert.deepEqual(settings.items.map(row => row.key), [
    'platform', 'searchScope', 'level', 'emKey', 'emMode',
    'lxMode', 'lxScriptUrl', 'lxScript', 'lxSelfTest', 'lxTestQuery',
  ]);
  assert.equal(settings.items.find(row => row.key === 'platform').defaultValue, 'auto');
  assert.deepEqual(settings.items.find(row => row.key === 'platform').options, {
    auto: '自动（按登录优先级）', netease: '网易云音乐', qq: 'QQ音乐', soda: '汽水音乐',
  });
  assert.equal(settings.items.find(row => row.key === 'searchScope').defaultValue, 'all');
  assert.equal(settings.items.find(row => row.key === 'level').defaultValue, 'exhigh');
  const emKey = settings.items.find(row => row.key === 'emKey');
  assert.equal(emKey.type, 'secret');
  assert.equal(emKey.defaultValue, '');
  assert.equal(settings.items.find(row => row.key === 'emMode').defaultValue, 'auto');
  assert.deepEqual((await invoke('filters')).items.type.options, {
    song: '单曲', artist: '歌手', album: '专辑', playlist: '歌单',
  });
});

test('搜索、筛选与最新推荐：字段映射、HTTPS 归一化、分页', async () => {
  const seen = [];
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.pathname === '/api/personalized/newsong') {
      assert.equal(url.searchParams.get('limit'), '30');
      return plain({code: 200, result: [{
        id: freeSong.id, picUrl: 'http://p1.music.126.net/newsong.jpg',
        song: {...freeSong, artists: freeSong.ar, album: freeSong.al, duration: freeSong.dt},
      }]});
    }
    if (url.pathname === '/api/cloudsearch/pc') {
      assert.equal(input.method, 'POST');
      assert.match(String(input.headers['Content-Type'] ?? ''), /application\/x-www-form-urlencoded/i);
      const form = new URLSearchParams(input.body);
      seen.push({s: form.get('s'), type: form.get('type'), offset: form.get('offset'), limit: form.get('limit')});
      assert.equal(form.get('s'), '周杰伦');
      assert.equal(form.get('limit'), '30');
      if (form.get('type') === '1') return plain({code: 200, result: {songCount: 61, songs: [freeSong, vipSong]}});
      if (form.get('type') === '10') {
        return plain({code: 200, result: {albumCount: 1, albums: [{
          id: 32311, name: '神的游戏', picUrl: 'http://p2.music.126.net/album.jpg', size: 9,
          artist: {name: '张悬'}, artists: [{name: '张悬'}],
        }]}});
      }
      if (form.get('type') === '100') {
        return plain({code: 200, result: {artistCount: 1, artists: [{
          id: 6452, name: '周杰伦', picUrl: 'http://p3.music.126.net/artist.jpg',
          alias: ['Jay Chou'], briefDesc: '华语流行男歌手',
        }]}});
      }
      if (form.get('type') === '1000') {
        return plain({code: 200, result: {playlistCount: 1, playlists: [{
          id: 3778678, name: '热歌榜', coverImgUrl: 'http://p1.music.126.net/playlist.jpg',
          trackCount: 200, creator: {nickname: '网易云音乐'}, description: '热歌',
        }]}});
      }
    }
    return null;
  });

  const latest = await invoke('latest', {page: 1});
  assert.equal(latest.nextPage, null);
  assert.equal(latest.items[0].id, 'song:5257138');
  assert.equal(latest.items[0].cover.url, 'https://p1.music.126.net/cover-free.jpg');
  assert.deepEqual(latest.items[0].authors, ['周杰伦', '温岚']);
  assert.equal(latest.items[0].kind, 'song');

  const songs = await invoke('search', {query: '周杰伦', page: 1, filter: {type: ['song']}});
  assert.deepEqual(songs.items.map(row => row.id), ['song:5257138', 'song:210049']);
  assert.equal(songs.nextPage, 2);
  assert.equal(songs.items[0].cover.url, 'https://p1.music.126.net/cover-free.jpg');
  assert.equal(songs.items[0].url, 'https://music.163.com/song?id=5257138');
  assert.deepEqual(songs.items[0].authors, ['周杰伦', '温岚']);

  const albums = await invoke('search', {query: '周杰伦', page: 1, filter: {type: ['album']}});
  assert.equal(albums.items[0].id, 'album:32311');
  assert.equal(albums.items[0].trackCount, 9);
  assert.deepEqual(albums.items[0].authors, ['张悬']);
  const artists = await invoke('search', {query: '周杰伦', page: 1, filter: {type: ['artist']}});
  assert.equal(artists.items[0].id, 'artist:6452');
  assert.equal(artists.items[0].description, '华语流行男歌手');
  const playlists = await invoke('search', {query: '周杰伦', page: 1, filter: {type: ['playlist']}});
  assert.equal(playlists.items[0].id, 'playlist:3778678');
  assert.equal(playlists.items[0].trackCount, 200);

  const empty = await invoke('search', {query: '   ', page: 1});
  assert.deepEqual(empty, {items: [], nextPage: null});
  assert.equal(seen.length, 4);
  assert.deepEqual(seen.map(row => row.type), ['1', '10', '100', '1000']);
  assert.ok(seen.every(row => row.offset === '0'));
});

test('歌单/专辑/歌手/单曲：详情、章节分页与歌曲解析', async () => {
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.pathname === '/api/v6/playlist/detail') {
      const id = url.searchParams.get('id');
      if (id === '999999999') return plain({code: 404, message: 'playlist not found'});
      return plain(makeBigPlaylist(Number(id), 120));
    }
    if (url.pathname === '/api/song/detail') {
      const ids = JSON.parse(url.searchParams.get('ids'));
      const songs = [];
      for (const rawId of ids) {
        const id = Number(rawId);
        if (id === freeSong.id) songs.push(freeSong);
        else if (id === vipSong.id) songs.push(vipSong);
        else if (id >= 900000 && id < 900120) songs.push(generatedSong(id));
      }
      return plain({code: 200, songs: songs.reverse()});
    }
    if (url.pathname === '/api/v1/album/32311') {
      return plain({code: 200, album: {
        id: 32311, name: '神的游戏', picUrl: 'http://p2.music.126.net/album.jpg', size: 2,
        artist: {name: '张悬'}, artists: [{name: '张悬'}], description: '专辑描述',
      }, songs: [vipSong, freeSong]});
    }
    if (url.pathname === '/api/v1/artist/6452') {
      return plain({code: 200, artist: {
        id: 6452, name: '周杰伦', picUrl: 'http://p3.music.126.net/artist.jpg',
        briefDesc: '华语流行男歌手', alias: ['Jay Chou'],
      }, hotSongs: [vipSong, freeSong]});
    }
    if (url.pathname === '/api/song/enhance/player/url/v1') {
      assert.equal(input.method, 'POST');
      const form = new URLSearchParams(input.body);
      assert.equal(form.get('ids'), '[5257138]');
      if (form.get('level') === 'lossless') {
        assert.equal(form.get('encodeType'), 'flac');
        return plain({code: 200, data: [{
          id: 5257138, url: 'http://m701.music.126.net/20261225/lossless/song.flac?vuutv=token',
          br: 999000, size: 30000000, code: 200, expi: 1200, level: 'lossless', type: 'flac',
        }]});
      }
      assert.equal(form.get('level'), 'exhigh');
      assert.equal(form.get('encodeType'), 'mp3');
      return plain({code: 200, data: [{
        id: 5257138, url: 'http://m701.music.126.net/20261225/normal/song.mp3?vuutv=token',
        br: 320000, size: 8000000, code: 200, expi: 1200, level: 'exhigh', type: 'mp3',
      }]});
    }
    if (url.pathname === '/api/song/lyric') {
      const id = url.searchParams.get('id');
      if (id === '210049') return plain({code: 200, nolyric: true});
      return plain({code: 200, lrc: {lyric: '[00:00.00]屋顶\n[00:10.00]在屋顶唱着你的歌'},
        tlyric: {lyric: '[00:00.00]Roof'}, romalrc: {lyric: '[00:00.00]roofu'}});
    }
    return null;
  });

  // 歌单详情与 120 首曲目的两页分页（每页 100）
  const playlist = await invoke('detail', {itemId: 'playlist:3778678'});
  assert.equal(playlist.id, 'playlist:3778678');
  assert.deepEqual(playlist.authors, ['测试用户']);
  assert.equal(playlist.trackCount, 120);
  assert.equal(playlist.cover.url, 'https://p1.music.126.net/cover-pl.jpg');
  const page1 = await invoke('chapters', {itemId: 'playlist:3778678', page: 1});
  assert.equal(page1.items.length, 100);
  assert.equal(page1.items[0].id, '900000');
  assert.equal(page1.items[0].title, '曲目 1');
  assert.equal(page1.items[0].durationMs, 1000);
  assert.equal(page1.items[0].cover.url, 'https://p3.music.126.net/cover-page.jpg');
  assert.equal(page1.nextPage, 2);
  const page2 = await invoke('chapters', {itemId: 'playlist:3778678', page: 2});
  assert.equal(page2.items.length, 20);
  assert.equal(page2.items[0].id, '900100');
  assert.equal(page2.nextPage, null);
  const page3 = await invoke('chapters', {itemId: 'playlist:3778678', page: 3});
  assert.deepEqual(page3, {items: [], nextPage: null});

  // 单曲详情与章节、专辑、歌手
  const song = await invoke('detail', {itemId: 'song:5257138'});
  assert.equal(song.id, 'song:5257138');
  assert.equal(song.description.includes('周杰伦'), true);
  assert.equal(song.description.includes('福气'), true);
  assert.deepEqual((await invoke('chapters', {itemId: 'song:5257138', page: 1})).items.map(row => row.id), ['5257138']);
  assert.ok((await invoke('chapters', {itemId: 'song:5257138', page: 1})).items[0].vip !== true);
  assert.equal((await invoke('chapters', {itemId: 'song:210049', page: 1})).items[0].vip, true);

  const album = await invoke('detail', {itemId: 'album:32311'});
  assert.equal(album.id, 'album:32311');
  assert.equal(album.description, '专辑描述');
  assert.deepEqual((await invoke('chapters', {itemId: 'album:32311', page: 1})).items.map(row => row.id), ['210049', '5257138']);

  const artist = await invoke('detail', {itemId: 'artist:6452'});
  assert.equal(artist.id, 'artist:6452');
  assert.deepEqual(artist.authors, ['周杰伦']);
  assert.deepEqual((await invoke('chapters', {itemId: 'artist:6452', page: 1})).items.map(row => row.id), ['210049', '5257138']);

  // 播放地址：HTTP 转 HTTPS、MIME 与过期时间；音质设置生效
  const normal = await invoke('resolve', {itemId: 'playlist:3778678', chapterId: '5257138'});
  assert.equal(normal.kind, 'audio');
  assert.equal(normal.sources.length, 1);
  assert.equal(normal.sources[0].url, 'https://m701.music.126.net/20261225/normal/song.mp3?vuutv=token');
  assert.equal(normal.sources[0].mimeType, 'audio/mpeg');
  assert.equal(normal.sources[0].label, '极高音质');
  assert.equal(Number.isSafeInteger(normal.sources[0].expiresAt), true);

  // 宿主直接播放单曲：chapterId 缺省、等于 itemId、或为数字时都能解析
  const direct = await invoke('resolve', {itemId: 'song:5257138'});
  assert.equal(direct.sources[0].mimeType, 'audio/mpeg');
  const prefixedChapter = await invoke('resolve', {itemId: 'song:5257138', chapterId: 'song:5257138'});
  assert.equal(prefixedChapter.sources.length, 1);
  const numericChapter = await invoke('resolve', {itemId: 'song:5257138', chapterId: 5257138});
  assert.equal(numericChapter.sources.length, 1);

  const lossless = await invoke('resolve', {
    itemId: 'playlist:3778678', chapterId: '5257138', settings: {level: 'lossless'},
  });
  assert.equal(lossless.sources[0].mimeType, 'audio/flac');
  assert.equal(lossless.sources[0].label, '无损音质');

  // 歌词与纯音乐
  const lyrics = await invoke('lyrics', {itemId: 'playlist:3778678', chapterId: '5257138'});
  assert.equal(lyrics.format, 'lrc');
  assert.match(lyrics.text, /在屋顶唱着你的歌/);
  assert.equal(lyrics.translation, '[00:00.00]Roof');
  assert.equal(lyrics.romaji, '[00:00.00]roofu');
  const instrumental = await invoke('lyrics', {itemId: 'playlist:3778678', chapterId: '210049'});
  assert.deepEqual(instrumental, {format: 'lrc', text: '', instrumental: true});
  const directLyrics = await invoke('lyrics', {itemId: 'song:5257138'});
  assert.match(directLyrics.text, /在屋顶唱着你的歌/);

  // 无效歌单、错误曲目归属
  await assert.rejects(invoke('detail', {itemId: 'playlist:999999999'}), {code: 'NOT_FOUND'});
  await assert.rejects(invoke('resolve', {itemId: 'song:5257138', chapterId: '210049'}), {code: 'NOT_FOUND'});
  await assert.rejects(invoke('detail', {itemId: 'song:abc'}), {code: 'BAD_INPUT'});
  await assert.rejects(invoke('resolve', {itemId: 'playlist:3778678'}), {code: 'BAD_INPUT'});
});

test('VIP 歌曲：不抛错，返回可跳转检索的预览模式', async () => {
  const {invoke} = await makeFixture(async url => {
    if (url.pathname === '/api/song/enhance/player/url/v1') {
      return plain({code: 200, data: [{id: 210049, url: null, br: 0, code: -110, fee: 1, expi: 1200}]});
    }
    return null;
  });
  const result = await invoke('resolve', {
    itemId: 'playlist:3778678', chapterId: '210049', title: '布拉格广场', artist: '蔡依林 / 周杰伦',
  });
  assert.equal(result.kind, 'audio');
  assert.deepEqual(result.sources, []);
  assert.equal(result.previewOnly, true);
  assert.match(result.notice, /VIP/);
  assert.equal(result.fallbackQuery, '布拉格广场 蔡依林 / 周杰伦');
});

test('二维码登录、网页登录回退、歌单库与退出', async () => {
  let poll = 0;
  const {invoke, host} = await makeFixture(async (url, input) => {
    if (url.pathname === '/api/login/qrcode/unikey') {
      assert.equal(input.method, 'POST');
      assert.equal(url.searchParams.get('type'), '1');
      return plain({code: 200, unikey: 'a405cb0e-5a05-4590-b310-b3312e53dd12'});
    }
    if (url.pathname === '/api/login/qrcode/client/login') {
      poll += 1;
      if (poll === 1) return plain({code: 801, message: '等待扫码'});
      if (poll === 2) return plain({code: 802, message: '已扫码'});
      return {
        status: 200,
        headers: {'set-cookie': ['MUSIC_U=fixture-session; Path=/; Domain=.music.163.com; HttpOnly']},
        body: JSON.stringify({code: 803, message: '登录成功'}),
      };
    }
    if (url.pathname === '/api/nuser/account/get') {
      const cookie = headerValue(input, 'cookie');
      if (!cookie.includes('MUSIC_U=fixture-session')) return plain({code: 200, account: null, profile: null});
      return plain({code: 200, account: {id: 12345, userName: 'fixture-user'},
        profile: {userId: 12345, nickname: '云村测试员', vipType: 11, avatarUrl: 'http://p1.music.126.net/avatar.jpg'}});
    }
    if (url.pathname === '/api/user/playlist') {
      const cookie = headerValue(input, 'cookie');
      assert.ok(cookie.includes('MUSIC_U=fixture-session'));
      assert.equal(url.searchParams.get('uid'), '12345');
      const offset = Number(url.searchParams.get('offset'));
      if (offset === 0) {
        return plain({code: 200, more: true, playlist: [{
          id: 1001, name: '我喜欢的音乐', coverImgUrl: 'http://p1.music.126.net/liked.jpg',
          trackCount: 5, creator: {nickname: '云村测试员'}, specialType: 5,
        }, {
          id: 1002, name: '跑步歌单', coverImgUrl: 'http://p1.music.126.net/run.jpg',
          trackCount: 12, creator: {nickname: '云村测试员'}, description: '晨跑',
        }]});
      }
      return plain({code: 200, more: false, playlist: [{
        id: 1003, name: '收藏歌单', coverImgUrl: 'https://p1.music.126.net/fav.jpg',
        trackCount: 20, creator: {nickname: '其他用户'},
      }]});
    }
    return null;
  });

  const ui = await invoke('loginUi');
  assert.equal(ui.qrLogin, true);
  assert.equal(ui.captureWebCookies, true);
  assert.deepEqual(ui.requiredCookies, ['MUSIC_U']);
  assert.equal(ui.webLoginUrl, 'https://music.163.com/#/login');

  assert.equal((await invoke('profile')).loggedIn, false);
  await assert.rejects(invoke('library', {page: 1}), {code: 'AUTH_REQUIRED'});
  assert.equal((await invoke('accountProfile')).signedIn, false);

  const start = await invoke('qrLoginStart');
  assert.equal(start.qrId, 'a405cb0e-5a05-4590-b310-b3312e53dd12');
  assert.equal(start.qrText, 'https://music.163.com/login?codekey=a405cb0e-5a05-4590-b310-b3312e53dd12');
  assert.equal(start.expiresIn, 300);

  assert.equal((await invoke('qrLoginPoll', {qrId: start.qrId})).status, 'pending');
  assert.equal((await invoke('qrLoginPoll', {qrId: start.qrId})).status, 'scanned');
  const confirmed = await invoke('qrLoginPoll', {qrId: start.qrId});
  assert.equal(confirmed.status, 'confirmed');
  assert.equal(confirmed.user.nickname, '云村测试员');
  assert.match(confirmed.cookie, /MUSIC_U=fixture-session/);
  assert.match(await host.cookies.get('https://music.163.com'), /MUSIC_U=fixture-session/);

  assert.equal((await invoke('profile')).nickname, '云村测试员');
  const profile = await invoke('accountProfile');
  assert.equal(profile.signedIn, true);
  assert.equal(profile.displayName, '云村测试员');
  assert.equal(profile.vipActive, true);
  assert.equal(profile.avatarUrl, 'https://p1.music.126.net/avatar.jpg');

  const first = await invoke('library', {page: 1});
  assert.deepEqual(first.items.map(row => row.id), ['playlist:1001', 'playlist:1002']);
  assert.equal(first.items[0].subtitle, '我喜欢的音乐');
  assert.equal(first.items[0].cover.url, 'https://p1.music.126.net/liked.jpg');
  assert.equal(first.nextPage, 2);
  const second = await invoke('library', {page: 2});
  assert.deepEqual(second.items.map(row => row.id), ['playlist:1003']);
  assert.equal(second.nextPage, null);

  await invoke('logout');
  assert.equal(await host.cookies.get('https://music.163.com'), '');
  assert.equal((await invoke('profile')).loggedIn, false);
  assert.equal((await invoke('accountProfile')).signedIn, false);
});

test('网络与接口错误映射：429 重试、403 验证、404 与 JSON 解析', async () => {
  const {invoke} = await makeFixture(async url => {
    if (url.pathname === '/api/song/detail') {
      return {status: 429, headers: {'retry-after': '30'}, body: ''};
    }
    if (url.pathname === '/api/v6/playlist/detail') {
      return {status: 403, body: '<html>denied</html>'};
    }
    if (url.pathname === '/api/v1/album/1') {
      return {status: 404, body: ''};
    }
    if (url.pathname === '/api/v1/artist/1') {
      return {status: 200, body: 'not json'};
    }
    if (url.pathname === '/api/personalized/newsong') {
      return plain({code: -460, message: '网络环境存在异常'});
    }
    return null;
  });
  await assert.rejects(invoke('detail', {itemId: 'song:1'}), error => {
    return error.code === 'RATE_LIMITED' && error.retryAfterMs === 30000;
  });
  await assert.rejects(invoke('detail', {itemId: 'playlist:1'}), error => {
    return error.code === 'ACCESS_DENIED' && error.verifyUrl === 'https://music.163.com/';
  });
  await assert.rejects(invoke('detail', {itemId: 'album:1'}), {code: 'NOT_FOUND'});
  await assert.rejects(invoke('detail', {itemId: 'artist:1'}), {code: 'PARSE_ERROR'});
  await assert.rejects(invoke('latest', {page: 1}), error => {
    return error.code === 'ACCESS_DENIED' && error.verifyUrl === 'https://music.163.com/';
  });
  await assert.rejects(invoke('detail', {itemId: 'bad:id'}), {code: 'BAD_INPUT'});
});

test('EM 音源：订阅 key 取链优先与官方回退', async () => {
  const emKey = 'fixture-em-key-1234567890';
  let emCalls = 0;
  let officialCalls = 0;
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.hostname === 'api.guazi.fun') {
      assert.equal(url.pathname, '/lx/url');
      assert.equal(url.searchParams.get('source'), 'wy');
      assert.equal(url.searchParams.get('songId'), '210049');
      assert.equal(url.searchParams.get('quality'), 'flac');
      assert.equal(headerValue(input, 'x-request-key'), emKey);
      emCalls += 1;
      return plain({code: 200, url: 'https://api.guazi.fun/lx/play/media?token=fixture',
        quality: 'flac', urlCache: 'fresh', urlExpiresAt: 1800000000});
    }
    if (url.pathname === '/api/song/enhance/player/url/v1') {
      officialCalls += 1;
      return plain({code: 200, data: [{id: 210049, url: null, code: -110, fee: 1, expi: 1200, level: 'standard'}]});
    }
    return null;
  });

  const fromEm = await invoke('resolve', {itemId: 'song:210049', chapterId: '210049',
    settings: {level: 'lossless', emKey, emMode: 'em'}});
  assert.equal(fromEm.sources.length, 1);
  assert.equal(fromEm.sources[0].url, 'https://api.guazi.fun/lx/play/media?token=fixture');
  assert.equal(fromEm.sources[0].mimeType, 'audio/flac');
  assert.equal(fromEm.sources[0].label, 'EM 无损音质 FLAC');
  assert.equal(fromEm.sources[0].expiresAt, 1800000000000);
  assert.equal(officialCalls, 0);
  assert.equal(emCalls, 1);

  const auto = await invoke('resolve', {itemId: 'song:210049', chapterId: '210049',
    settings: {level: 'lossless', emMode: 'auto',
      emKey: 'https://api.guazi.fun/lx/script?key=' + emKey}});
  assert.equal(auto.sources[0].url, 'https://api.guazi.fun/lx/play/media?token=fixture');
  assert.equal(officialCalls, 1);
  assert.equal(emCalls, 2);

  const off = await invoke('resolve', {itemId: 'song:210049', chapterId: '210049',
    settings: {level: 'lossless', emKey, emMode: 'off'}});
  assert.equal(off.previewOnly, true);
  assert.equal(off.sources.length, 0);
  assert.match(off.notice, /VIP/);
  assert.equal(officialCalls, 2);
  assert.equal(emCalls, 2);
});

test('搜索遇到风控时自动切换到带指纹的 weapi', async () => {
  let plainCalls = 0;
  let weapiCalls = 0;
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.pathname === '/api/cloudsearch/pc') {
      plainCalls += 1;
      return plain({code: -462, message: '请完成验证操作'});
    }
    if (url.pathname === '/weapi/cloudsearch/pc') {
      weapiCalls += 1;
      assert.equal(input.method, 'POST');
      assert.match(String(input.body), /(?:^|&)params=/);
      assert.match(headerValue(input, 'cookie'), /_ntes_nuid=[a-f0-9]{64}/);
      return plain({code: 200, result: {songCount: 1, songs: [freeSong]}});
    }
    return null;
  });
  const result = await invoke('search', {query: '屋顶', page: 1, filter: {type: ['song']}});
  assert.equal(result.items[0].id, 'song:5257138');
  assert.equal(result.items[0].title, '屋顶');
  assert.equal(result.nextPage, null);
  assert.equal(plainCalls, 1);
  assert.equal(weapiCalls, 1);
});

test('评论精选：歌手评论置顶，30 条热评不占歌手名额', async () => {
  const hotRows = [
    {
      commentId: 9001, user: {userId: 37179178, nickname: '陈粒', userType: 4, authStatus: 1},
      content: '我的心借了你的光是明是暗', likedCount: 1236525, timeStr: '2016-07-26',
      beReplied: [{user: {nickname: '听友'}, content: '被回复的话'}],
    },
    {
      commentId: 9002, user: {userId: 496126068, nickname: '陈粒开的小卖部', userType: 4, authStatus: 1},
      content: '粉丝评论', likedCount: 5, timeStr: '刚刚',
    },
    ...Array.from({length: 35}, (_, index) => ({
      commentId: 1001 + index,
      user: {userId: 20000 + index, nickname: '听友' + (index + 1), userType: 0, authStatus: 0},
      content: '这是一条写得很认真的精选评论，第 ' + (index + 1) + ' 条，说说听歌时的感受。',
      likedCount: 1000 - index,
      ...(index === 0 ? {time: 1798100000000} : {timeStr: '2 小时前'}),
    })),
  ];
  let hotCalls = 0;
  let normalCalls = 0;
  let profileCalls = 0;
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.pathname === '/weapi/v1/resource/hotcomments/R_SO_4_421423806') {
      hotCalls += 1;
      assert.equal(input.method, 'POST');
      const body = String(input.body || '');
      assert.match(body, /(?:^|&)params=/);
      assert.match(body, /(?:^|&)encSecKey=[a-f0-9]{256}(?:&|$)/i);
      const cookie = headerValue(input, 'cookie');
      assert.match(cookie, /_ntes_nuid=[a-f0-9]{64}/);
      assert.match(cookie, /NMTID=00O[a-f0-9]{38}/);
      assert.match(cookie, /MUSIC_A=/);
      return plain({code: 200, topComments: [], hotComments: hotRows});
    }
    if (url.pathname === '/weapi/v1/resource/comments/R_SO_4_421423806') {
      normalCalls += 1;
      return plain({code: 200, comments: []});
    }
    if (url.pathname === '/api/song/detail') {
      return plain({code: 200, songs: [{
        id: 421423806, name: '小半', artists: [{id: 1007170, name: '陈粒'}],
        album: {id: 30991134, name: '小梦大半'}, duration: 261426,
      }]});
    }
    if (url.pathname === '/weapi/v1/user/detail/37179178') {
      profileCalls += 1;
      return plain({code: 200, profile: {userId: 37179178, artistId: 1007170, artistName: '陈粒'}});
    }
    if (url.pathname === '/weapi/v1/user/detail/496126068') {
      profileCalls += 1;
      return plain({code: 200, profile: {userId: 496126068}});
    }
    return null;
  });

  const result = await invoke('comments', {itemId: 'song:421423806', page: 1});
  assert.equal(result.items.length, 31);
  assert.equal(result.items[0].id, '9001');
  assert.equal(result.items[0].author, '陈粒');
  assert.ok(result.items[0].content.startsWith('【歌手评论】\n'));
  assert.ok(result.items[0].content.endsWith('我的心借了你的光是明是暗'));
  assert.equal(result.items[0].replyAuthor, '听友');
  assert.equal(result.items[0].replyContent, '被回复的话');
  assert.equal(result.items[1].id, '1001');
  assert.match(result.items[1].timeLabel, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.equal(result.items.filter(item => item.content.startsWith('【歌手评论】')).length, 1);
  assert.equal(result.nextPage, null);
  assert.equal(result.hasMore, false);
  assert.equal(hotCalls, 1);
  assert.equal(normalCalls, 0);
  assert.equal(profileCalls, 2);

  const second = await invoke('comments', {itemId: 'song:421423806', page: 2});
  assert.equal(second.items.length, 0);
  assert.equal(second.nextPage, null);
  assert.equal(second.hasMore, false);
  assert.equal(hotCalls, 1);
});

test('评论精选：乐队官方置顶，乐队成员不当歌手，热评不足补普通评论', async () => {
  const hotRows = [
    {
      commentId: 8001, user: {userId: 3375937, nickname: '房东的猫房东的猫', userType: 4, authStatus: 1},
      content: '房东的猫官方账号写的一段歌手评论内容', likedCount: 5000, timeStr: '昨天',
    },
    {
      commentId: 8002, user: {userId: 58558558, nickname: '红鼻子小黑', userType: 2, authStatus: 1},
      content: '乐队成员个人账号写的一段普通评论内容', likedCount: 4000, timeStr: '昨天',
    },
    {
      commentId: 8003, user: {userId: 77003, nickname: '普通听友甲', userType: 0, authStatus: 0},
      content: '热评里一条认真写下的评论内容，值得留在精选里。', likedCount: 3000, timeStr: '2 天前',
    },
    {
      commentId: 8004, user: {userId: 77004, nickname: '普通听友乙', userType: 0, authStatus: 0},
      content: '热评里另一条认真写下的评论内容，也值得留在精选里。', likedCount: 2000, timeStr: '2 天前',
    },
  ];
  const normalRows = Array.from({length: 40}, (_, index) => ({
    commentId: 8100 + index,
    user: {userId: 88000 + index, nickname: '普通听友' + (index + 1), userType: 0, authStatus: 0},
    content: '普通评论里的一条长评论，用来把 30 条精选补满，第 ' + (index + 1) + ' 条。',
    likedCount: 1000 - index,
    timeStr: '3 天前',
  }));
  let normalCalls = 0;
  let profileCalls = 0;
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.pathname === '/weapi/v1/resource/hotcomments/R_SO_4_513360721') {
      return plain({code: 200, topComments: [], hotComments: hotRows});
    }
    if (url.pathname === '/weapi/v1/resource/comments/R_SO_4_513360721') {
      normalCalls += 1;
      assert.equal(input.method, 'POST');
      return plain({code: 200, comments: normalRows});
    }
    if (url.pathname === '/api/song/detail') {
      return plain({code: 200, songs: [{
        id: 513360721, name: '云烟成雨', artists: [{id: 1050282, name: '房东的猫'}],
        album: {id: 38519215, name: '房东的猫'}, duration: 240000,
      }]});
    }
    if (url.pathname === '/weapi/v1/user/detail/3375937') {
      profileCalls += 1;
      return plain({code: 200, profile: {userId: 3375937, artistId: 1050282, artistName: '房东的猫'}});
    }
    if (url.pathname === '/weapi/v1/user/detail/58558558') {
      profileCalls += 1;
      return plain({code: 200, profile: {userId: 58558558, artistId: 988888, artistName: '王心怡'}});
    }
    return null;
  });

  const result = await invoke('comments', {itemId: 'song:513360721', page: 1});
  assert.equal(result.items.length, 31);
  assert.equal(result.items[0].id, '8001');
  assert.ok(result.items[0].content.startsWith('【歌手评论】\n'));
  assert.equal(result.items.filter(item => item.content.startsWith('【歌手评论】')).length, 1);
  const member = result.items.find(item => item.id === '8002');
  assert.ok(member);
  assert.ok(!member.content.startsWith('【歌手评论】'));
  assert.equal(result.nextPage, null);
  assert.equal(result.hasMore, false);
  assert.equal(normalCalls, 1);
  assert.equal(profileCalls, 2);
});

test('首页：登录后直出我喜欢的音乐，未登录回退新歌', async () => {
  const ids = Array.from({length: 35}, (_, index) => 950000 + index);
  const songFor = id => ({
    id, name: '喜欢 ' + (id - 950000 + 1), fee: 8, dt: 1000 + (id - 950000),
    ar: [{name: '测试歌手'}], al: {id: 8000, name: '我喜欢的专辑', picUrl: 'http://p1.music.126.net/like.jpg'},
  });
  let newsongCalls = 0;
  const {host, invoke} = await makeFixture(async (url, input) => {
    if (url.pathname === '/api/nuser/account/get') {
      const cookie = headerValue(input, 'cookie');
      if (!cookie.includes('MUSIC_U=liked-session')) return plain({code: 200, account: null, profile: null});
      return plain({code: 200, account: {id: 12345, userName: 'fixture'},
        profile: {userId: 12345, nickname: '云村听众'}});
    }
    if (url.pathname === '/api/user/playlist') {
      assert.equal(url.searchParams.get('uid'), '12345');
      assert.equal(url.searchParams.get('limit'), '100');
      return plain({code: 200, more: false, playlist: [
        {id: 1001, name: '我喜欢的音乐', specialType: 5, trackCount: 35,
          coverImgUrl: 'http://p1.music.126.net/liked.jpg', creator: {nickname: '云村听众'}},
        {id: 1002, name: '别的歌单', specialType: 0, trackCount: 1, creator: {nickname: '云村听众'}},
      ]});
    }
    if (url.pathname === '/api/v6/playlist/detail') {
      assert.equal(url.searchParams.get('id'), '1001');
      return plain({code: 200, playlist: {id: 1001, name: '我喜欢的音乐', specialType: 5, trackCount: 35,
        coverImgUrl: 'http://p1.music.126.net/liked.jpg', creator: {nickname: '云村听众'}, description: '',
        trackIds: ids.map(id => ({id})), tracks: []}});
    }
    if (url.pathname === '/api/song/detail') {
      const requested = JSON.parse(url.searchParams.get('ids'));
      return plain({code: 200, songs: requested.map(Number).map(songFor).reverse()});
    }
    if (url.pathname === '/api/personalized/newsong') {
      newsongCalls += 1;
      return plain({code: 200, result: []});
    }
    return null;
  });
  await host.cookies.set('https://music.163.com', 'MUSIC_U=liked-session');
  const page1 = await invoke('latest', {page: 1});
  assert.equal(page1.items.length, 31);
  assert.equal(page1.items[0].id, 'playlist:1001');
  assert.equal(page1.items[0].kind, 'playlist');
  assert.equal(page1.items[0].title, '我喜欢的音乐');
  assert.equal(page1.items[0].trackCount, 35);
  assert.equal(page1.items[0].subtitle, '我喜欢的音乐');
  assert.equal(page1.items[1].id, 'song:950000');
  assert.equal(page1.items[1].title, '喜欢 1');
  assert.equal(page1.nextPage, 2);
  const page2 = await invoke('latest', {page: 2});
  assert.equal(page2.items.length, 5);
  assert.equal(page2.items[0].id, 'song:950030');
  assert.equal(page2.nextPage, null);
  assert.equal(newsongCalls, 0);

  await host.cookies.clear('https://music.163.com');
  await invoke('latest', {page: 1});
  assert.equal(newsongCalls, 1);
});

test('作品标识兼容：收藏/音库回传裸曲目 ID、命名空间 ID 与链接', async () => {
  const {invoke} = await makeFixture(async url => {
    if (url.pathname === '/api/song/detail') {
      return plain({code: 200, songs: [freeSong]});
    }
    return null;
  });
  const raw = await invoke('detail', {itemId: '5257138'});
  assert.equal(raw.id, '5257138');
  assert.equal(raw.kind, 'song');
  assert.equal(raw.title, '屋顶');

  const fromUrl = await invoke('detail', {itemId: 'https://music.163.com/song?id=5257138'});
  assert.equal(fromUrl.id, 'https://music.163.com/song?id=5257138');
  assert.equal(fromUrl.kind, 'song');

  const namespaced = await invoke('detail', {itemId: 'netease:song:5257138'});
  assert.equal(namespaced.id, 'netease:song:5257138');
  assert.equal(namespaced.kind, 'song');

  const chapters = await invoke('chapters', {itemId: '5257138', page: 1});
  assert.equal(chapters.items[0].id, '5257138');
});
