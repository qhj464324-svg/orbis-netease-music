import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import createPlugin from '../plugins/netease-music/index.js';
import {createTestHost} from '../sdk/host-helpers.mjs';
import {validateManifest, validateMethods, validateResult} from '../sdk/validate.mjs';

const manifest = validateManifest(JSON.parse(await readFile(new URL('../plugins/netease-music/manifest.json', import.meta.url), 'utf8')));

function plain(data, status = 200, headers = {}) {
  return {status, headers, body: JSON.stringify(data)};
}
function headerValue(input, name) {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(input.headers ?? {})) {
    if (key.toLowerCase() === wanted) return value;
  }
  return '';
}
function qqSongRow(mid = '003oF0Pc0ahSx4', id = 95742, name = '屋顶') {
  return {
    mid, id, name, title: name, interval: 319,
    singer: [{id: 4569, mid: '003Zrf984VCsV6', name: '温岚'}, {id: 4558, mid: '0025NhlN2yWrP4', name: '周杰伦'}],
    album: {id: 8075, mid: '003PLavJ236DGO', name: '爱回温'},
    file: {media_mid: '000gz2Hb30CquT', size_128mp3: 5105979, size_320mp3: 12764663, size_flac: 36288385},
    pay: {pay_play: 0, pay_month: 1},
  };
}
function sodaTrack(id = '7036414012917024769', name = '孤勇者') {
  return {
    id, name, duration: 200000,
    artists: [{id: '6817628640944064514', name: '陈奕迅', user_artist_type: 1}],
    album: {id: '6835876016292907009', name: '孤勇者', url_cover: {urls: ['https://p3.douyinpic.com/cover.jpg']}},
    stats: {count_collected: 1000000, count_comment: 50000},
    commerce_info: {payment_type: 3, playable_condition: "membership_type == 'svip'"},
    label_info: {only_vip_playable: true},
  };
}
function makeSodaCarTrack(id, name, collected = 100, artist = '翻唱歌手') {
  return {
    entity: {track: {
      base_info: {id, name, duration_ms: 200000},
      related_info: {
        artist_links: [{id: 'a' + id, name: artist}],
        album_link: {id: 'al' + id, name},
      },
      display_info: {cover_url: {url: 'https://p3.douyinpic.com/cover-' + id + '.jpg'}},
      media_stats: {count_collected: collected, count_comment: collected > 1000 ? 1000 : 10},
      commerce_info: {payment_type: collected > 1000 ? 3 : 2},
      label_info: {},
    }},
  };
}

async function makeFixture(route, options = {}) {
  const host = createTestHost({
    manifest,
    unrestricted: options.unrestricted === true,
    async request(input) {
      const result = await route(new URL(input.url), input);
      return result ?? {status: 404, body: ''};
    },
  });
  const plugin = validateMethods(createPlugin(host), manifest);
  const invoke = async (method, input = {}) => validateResult(method, await plugin[method](input), manifest, input);
  return {host, plugin, invoke};
}

test('三平台聚合搜索：默认同时搜索，正版歌曲排在翻唱前', async () => {
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.pathname === '/api/cloudsearch/pc') {
      const form = new URLSearchParams(input.body);
      assert.equal(form.get('type'), '1');
      return plain({code: 200, result: {songCount: 1, songs: [{
        id: 1901371647, name: '孤勇者', fee: 0, dt: 200000,
        ar: [{id: 1, name: '陈奕迅'}], al: {id: 2, name: '孤勇者', picUrl: 'https://p1.music.126.net/a.jpg'},
        pop: 1000,
      }]}});
    }
    if (url.pathname === '/soso/fcgi-bin/client_search_cp') {
      return plain({code: 0, data: {song: {totalnum: 1, list: [qqSongRow('003oF0Pc0ahSx4', 95742, '孤勇者')]}}});
    }
    if (url.pathname === '/api/luna/v1/platform/search/') {
      return plain({err_no: 0, data: {result_groups: [{
        id: 'tracks', has_more: false,
        data: [
          makeSodaCarTrack('7036414012917024769', '孤勇者', 1000000, '陈奕迅'),
          makeSodaCarTrack('7000000000000000001', '孤勇者（翻唱）', 100, '翻唱歌手'),
        ],
      }]}});
    }
    return null;
  });

  const result = await invoke('search', {
    query: '孤勇者', page: 1, filter: {type: ['song']}, settings: {searchScope: 'all'},
  });
  assert.equal(result.items.length, 4);
  assert.equal(result.items[0].sourceName, '网易云音乐');
  assert.equal(result.items[0].subSourceId, 'netease');
  assert.equal(result.items[1].sourceName, 'QQ音乐');
  assert.equal(result.items[1].subSourceId, 'qq');
  assert.equal(result.items[2].sourceName, '汽水音乐');
  assert.equal(result.items[2].subSourceId, 'soda');
  assert.equal(result.items[2].metadata.official, true);
  assert.equal(result.items[3].id, 'soda:song:7000000000000000001');
  assert.equal(result.items[3].metadata.official, false);
});

test('来源账号：声明三个平台子源，并按 subSourceId 选择登录方式', async () => {
  const {invoke} = await makeFixture(async () => null);
  const ui = await invoke('loginUi');
  assert.deepEqual(ui.subSources.map(row => row.id), ['netease', 'qq', 'soda']);
  assert.deepEqual(ui.subSources.map(row => row.label), ['网易云音乐', 'QQ音乐', '汽水音乐']);
  assert.equal(ui.defaultSubSource, 'netease');

  const qqUi = await invoke('loginUi', {subSourceId: 'qq'});
  assert.equal(qqUi.qrLogin, true);
  assert.equal(qqUi.webLoginUrl, 'https://y.qq.com/');
  assert.equal(qqUi.defaultSubSource, 'qq');

  const sodaUi = await invoke('loginUi', {subSourceId: 'soda'});
  assert.equal(sodaUi.qrLogin, true);
  assert.equal(sodaUi.defaultSubSource, 'soda');
});



test('首页平台：自动按登录优先级，也可固定平台', async () => {
  const {invoke, host} = await makeFixture(async (url, input) => {
    if (url.pathname === '/api/personalized/newsong') {
      return plain({code: 200, result: [{song: {
        id: 101, name: '网易云首页', dt: 200000,
        ar: [{id: 1, name: '网易云歌手'}], al: {id: 2, name: '网易云专辑', picUrl: 'https://p1.music.126.net/a.jpg'},
      }}]});
    }
    if (url.pathname === '/cgi-bin/musicu.fcg') {
      const body = JSON.parse(input.body);
      if (body.req_0 && body.req_0.module === 'music.srfDissInfo.aiDissInfo') {
        return plain({code: 0, req_0: {code: 0, data: {songlist: [{
          mid: '003oF0Pc0ahSx4', id: 95742, name: 'QQ音乐首页', interval: 200,
          singer: [{id: 1, mid: '0025NhlN2yWrP4', name: 'QQ音乐歌手'}],
          album: {id: 2, mid: '003PLavJ236DGO', name: 'QQ音乐专辑'},
          file: {media_mid: '000gz2Hb30CquT'}, pay: {pay_play: 0},
        }]}}});
      }
    }
    if (url.pathname === '/luna/pc/feed/song-tab') {
      const track = {
        id: '7036414012917024769', name: '汽水音乐首页', duration: 200000,
        artists: [{id: '6817628640944064514', name: '汽水歌手'}],
        album: {id: '6835876016292907009', name: '汽水专辑', url_cover: {urls: ['https://p3.douyinpic.com/cover.jpg']}},
        stats: {count_collected: 1000000, count_comment: 1000},
        commerce_info: {payment_type: 3}, label_info: {only_vip_playable: true},
      };
      return plain({has_more: true, items: [{id: track.id, type: 'track', entity: {track_wrapper: {track}}}]});
    }
    return null;
  });

  const fallback = await invoke('latest', {page: 1, settings: {platform: 'auto'}});
  assert.equal(fallback.items[0].sourceName, '网易云音乐');

  await host.cookies.set('https://api.qishui.com', 'sessionid=soda-session');
  const soda = await invoke('latest', {page: 1, settings: {platform: 'auto'}});
  assert.equal(soda.items[0].sourceName, '汽水音乐');

  await host.cookies.set('https://y.qq.com', 'uin=12345; qm_keyst=fixture-key');
  const qq = await invoke('latest', {page: 1, settings: {platform: 'auto'}});
  assert.equal(qq.items[0].sourceName, 'QQ音乐');

  await host.cookies.set('https://music.163.com', 'MUSIC_U=netease-session');
  const netease = await invoke('latest', {page: 1, settings: {platform: 'auto'}});
  assert.equal(netease.items[0].sourceName, '网易云音乐');

  const fixedQq = await invoke('latest', {page: 1, settings: {platform: 'qq'}});
  assert.equal(fixedQq.items[0].sourceName, 'QQ音乐');
  const fixedSoda = await invoke('latest', {page: 1, settings: {platform: 'soda'}});
  assert.equal(fixedSoda.items[0].sourceName, '汽水音乐');
  const fixedNetease = await invoke('latest', {page: 1, settings: {platform: 'netease'}});
  assert.equal(fixedNetease.items[0].sourceName, '网易云音乐');
});


test('LX 音源导入：自动自测搜索/详情/歌词/取链，并可优先取链', async () => {
  const script = `
/**
 * @name 夹具LX源
 * @version 1.2.3
 */
const { EVENT_NAMES, on, send, utils } = globalThis.lx
const digest = utils.crypto.md5('abc')
const aes = utils.crypto.aesEncrypt(
  utils.buffer.from('hello'),
  'aes-128-cbc',
  '0123456789abcdef',
  'abcdef0123456789'
).toString('hex')
on(EVENT_NAMES.request, ({source, action, info}) => {
  if (action !== 'musicUrl') return Promise.reject(new Error('unsupported action'))
  return Promise.resolve('https://music.163.com/lx/' + source + '/' + info.musicInfo.songmid + '/' + digest + '/' + aes + '.mp3')
})
send(EVENT_NAMES.inited, {
  sources: {
    wy: { name: '夹具LX源', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac'] },
  },
})
`;
  const {invoke, host} = await makeFixture(async (url, input) => {
    if (url.pathname === '/lx-source.js') {
      return {status: 200, headers: {'content-type': 'application/javascript'}, body: script};
    }
    if (url.pathname === '/api/cloudsearch/pc') {
      const form = new URLSearchParams(input.body);
      assert.equal(form.get('s'), '周杰伦');
      return plain({code: 200, result: {songCount: 1, songs: [{
        id: 5257138, name: '屋顶', fee: 0, dt: 200000,
        ar: [{id: 1, name: '周杰伦'}], al: {id: 2, name: '屋顶', picUrl: 'https://p1.music.126.net/a.jpg'},
      }]}});
    }
    if (url.pathname === '/api/song/detail') {
      const ids = JSON.parse(url.searchParams.get('ids'));
      assert.deepEqual(ids.map(String), ['5257138']);
      return plain({code: 200, songs: [{
        id: 5257138, name: '屋顶', fee: 0, dt: 200000,
        ar: [{id: 1, name: '周杰伦'}], al: {id: 2, name: '屋顶', picUrl: 'https://p1.music.126.net/a.jpg'},
      }]});
    }
    if (url.pathname === '/api/song/lyric') {
      assert.equal(url.searchParams.get('id'), '5257138');
      return plain({code: 200, lrc: {lyric: '[00:00.00]屋顶\n[00:10.00]在屋顶唱着你的歌'}});
    }
    if (url.pathname === '/api/nuser/account/get') {
      return plain({code: 200, account: null, profile: null});
    }
    if (url.pathname === '/api/song/enhance/player/url/v1') {
      return plain({code: 200, data: [{
        id: 5257138, url: 'https://m701.music.126.net/normal/song.mp3',
        br: 320000, code: 200, level: 'exhigh', type: 'mp3',
      }]});
    }
    return null;
  });
  const settings = {
    lxMode: 'fallback', lxSelfTest: true, lxTestQuery: '周杰伦', lxScript: script,
  };
  const search = await invoke('search', {query: '周杰伦', page: 1, filter: {type: 'song'}, settings});
  assert.ok(search.items.length > 0);
  const state = JSON.parse(await host.storage.get('lx.state.v1'));
  assert.equal(state.result.ok, true);
  assert.equal(state.result.tested.search, true);
  assert.equal(state.result.tested.detail, true);
  assert.equal(state.result.tested.lyrics, true);
  assert.equal(state.result.tested.musicUrl, true);
  assert.equal(state.result.sourceName, '夹具LX源');
  assert.ok(state.result.url.includes('music.163.com/lx/wy/5257138/900150983cd24fb0d6963f7d28e17f72/ffcb80bec2437fc2e30b0ef0a8ec5b64.mp3'));
  const account = await invoke('accountProfile', {settings, subSourceId: 'netease'});
  assert.match(account.quotaSummary, /LX音源：自检通过/);
  const resolved = await invoke('resolve', {
    itemId: 'song:5257138', preferredLevel: 'higher', settings: {...settings, lxMode: 'prefer'},
  });
  assert.equal(resolved.kind, 'audio');
  assert.match(resolved.sources[0].label, /LX音源/);
  assert.match(resolved.sources[0].url, /music\.163\.com\/lx\/wy\/5257138\/900150983cd24fb0d6963f7d28e17f72\/ffcb80bec2437fc2e30b0ef0a8ec5b64\.mp3/);
  const urlSearch = await invoke('search', {
    query: '周杰伦', page: 1, filter: {type: 'song'},
    settings: {...settings, lxScript: '', lxScriptUrl: 'https://music.163.com/lx-source.js'},
  });
  assert.ok(urlSearch.items.length > 0);
  const urlState = JSON.parse(await host.storage.get('lx.state.v1'));
  assert.equal(urlState.result.ok, true);
  assert.equal(urlState.result.meta.name, '夹具LX源');
});


test('LX 音源 QQ 映射：tx 源自测与优先取链', async () => {
  const script = `
const { EVENT_NAMES, on, send } = globalThis.lx
on(EVENT_NAMES.request, ({source, action, info}) => {
  if (action !== 'musicUrl') return Promise.reject(new Error('unsupported action'))
  return Promise.resolve('https://music.163.com/lx/' + source + '/' + info.musicInfo.songmid + '/' + info.musicInfo.songid + '.mp3')
})
send(EVENT_NAMES.inited, {
  sources: { tx: { name: 'TX夹具源', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] } },
})
`;
  const {invoke, host} = await makeFixture(async (url, input) => {
    if (url.pathname === '/soso/fcgi-bin/client_search_cp') {
      assert.equal(url.searchParams.get('w'), '周杰伦');
      return plain({code: 0, data: {song: {totalnum: 1, list: [qqSongRow('003oF0Pc0ahSx4', 95742, '屋顶')]}}});
    }
    if (url.pathname === '/v8/fcg-bin/fcg_play_single_song.fcg') {
      assert.equal(url.searchParams.get('songmid'), '003oF0Pc0ahSx4');
      return plain({code: 0, data: [qqSongRow('003oF0Pc0ahSx4', 95742, '屋顶')]});
    }
    if (url.pathname === '/cgi-bin/musicu.fcg') {
      const body = JSON.parse(input.body);
      if (body.req_0 && body.req_0.module === 'music.musichallSong.PlayLyricInfo') {
        return plain({code: 0, req_0: {code: 0, data: {lyric: Buffer.from('[00:00.00]屋顶').toString('base64')}}});
      }
    }
    return null;
  });
  const settings = {lxMode: 'prefer', lxSelfTest: true, lxTestQuery: '周杰伦', lxScript: script};
  const search = await invoke('search', {
    query: '周杰伦', page: 1, filter: {type: 'song'}, settings: {...settings, searchScope: 'qq'},
  });
  assert.ok(search.items.length > 0);
  const state = JSON.parse(await host.storage.get('lx.state.v1'));
  assert.equal(state.result.ok, true);
  assert.equal(state.result.platform, 'qq');
  assert.equal(state.result.sourceKey, 'tx');
  assert.ok(state.result.url.includes('music.163.com/lx/tx/003oF0Pc0ahSx4/95742.mp3'));
  const resolved = await invoke('resolve', {
    itemId: 'qq:song:003oF0Pc0ahSx4', preferredLevel: 'higher', settings,
  });
  assert.equal(resolved.kind, 'audio');
  assert.match(resolved.sources[0].label, /LX音源/);
  assert.match(resolved.sources[0].url, /music\.163\.com\/lx\/tx\/003oF0Pc0ahSx4\/95742\.mp3/);
});


test('只配置 LX：首页默认随机 LX 歌曲，搜索/详情/取链都标为 LX', async () => {
  const script = `
const { EVENT_NAMES, on, send } = globalThis.lx
on(EVENT_NAMES.request, ({source, action, info}) => {
  if (action !== 'musicUrl') return Promise.reject(new Error('unsupported action'))
  return Promise.resolve('https://music.163.com/lx/' + source + '/' + info.musicInfo.songmid + '.mp3')
})
send(EVENT_NAMES.inited, {
  sources: { wy: { name: 'LX首页源', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] } },
})
`;
  const song = {
    id: 5257138, name: '屋顶', fee: 0, dt: 200000,
    ar: [{id: 1, name: '周杰伦'}], al: {id: 2, name: '屋顶', picUrl: 'https://p1.music.126.net/a.jpg'},
  };
  const {invoke, host} = await makeFixture(async (url, input) => {
    if (url.pathname === '/api/cloudsearch/pc') {
      return plain({code: 200, result: {songCount: 1, songs: [song]}});
    }
    if (url.pathname === '/api/song/detail') {
      return plain({code: 200, songs: [song]});
    }
    if (url.pathname === '/api/song/lyric') {
      return plain({code: 200, lrc: {lyric: '[00:00.00]屋顶'}});
    }
    return null;
  });
  const settings = {
    platform: 'auto', searchScope: 'all', lxMode: 'fallback',
    lxSelfTest: true, lxTestQuery: '周杰伦', lxScript: script,
  };
  const latest = await invoke('latest', {page: 1, settings});
  assert.ok(latest.items.length > 0);
  assert.equal(latest.items[0].sourceName, 'LX音源');
  assert.equal(latest.items[0].subSourceId, 'lx');
  assert.ok(latest.items[0].id.startsWith('lx:song:'));
  assert.equal(latest.items[0].metadata.lxSource, true);
  const search = await invoke('search', {
    query: '屋顶', page: 1, filter: {type: 'song'}, settings,
  });
  assert.ok(search.items.length > 0);
  assert.equal(search.items[0].sourceName, 'LX音源');
  assert.equal(search.items[0].subSourceId, 'lx');
  assert.ok(search.items[0].id.startsWith('lx:song:'));
  const detail = await invoke('detail', {itemId: search.items[0].id, settings});
  assert.equal(detail.id, search.items[0].id);
  assert.equal(detail.sourceName, 'LX音源');
  assert.equal(detail.subSourceId, 'lx');
  const resolved = await invoke('resolve', {itemId: search.items[0].id, settings});
  assert.equal(resolved.kind, 'audio');
  assert.match(resolved.sources[0].label, /LX音源/);
  assert.match(resolved.sources[0].url, /music\.163\.com\/lx\/wy\/5257138\.mp3/);
  await host.cookies.set('https://music.163.com', 'MUSIC_U=fixture-session');
  const explicit = await invoke('search', {
    query: '屋顶', page: 1, filter: {type: 'song'},
    settings: {...settings, searchScope: 'lx'},
  });
  assert.equal(explicit.items[0].sourceName, 'LX音源');
});

test('LX 音源失败：不支持的源声明会自检失败并回退官方', async () => {
  const script = `
const { EVENT_NAMES, on, send } = globalThis.lx
on(EVENT_NAMES.request, () => Promise.resolve('https://music.163.com/lx/unsupported.mp3'))
send(EVENT_NAMES.inited, {
  sources: { kw: { name: '只有酷我', type: 'music', actions: ['musicUrl'], qualitys: ['128k'] } },
})
`;
  const {invoke, host} = await makeFixture(async (url) => {
    if (url.pathname === '/api/cloudsearch/pc') {
      return plain({code: 200, result: {songCount: 1, songs: [{
        id: 5257138, name: '屋顶', fee: 0, dt: 200000,
        ar: [{id: 1, name: '周杰伦'}], al: {id: 2, name: '屋顶'},
      }]}});
    }
    if (url.pathname === '/api/nuser/account/get') {
      return plain({code: 200, account: null, profile: null});
    }
    if (url.pathname === '/api/song/enhance/player/url/v1') {
      return plain({code: 200, data: [{
        id: 5257138, url: 'https://m701.music.126.net/normal/song.mp3',
        br: 320000, code: 200, level: 'exhigh', type: 'mp3',
      }]});
    }
    return null;
  });
  const settings = {lxMode: 'fallback', lxSelfTest: true, lxScript: script};
  const search = await invoke('search', {query: '周杰伦', page: 1, filter: {type: 'song'}, settings});
  assert.ok(search.items.length > 0);
  const state = JSON.parse(await host.storage.get('lx.state.v1'));
  assert.equal(state.result.ok, false);
  assert.match(state.result.error, /wy \/ tx/);
  const account = await invoke('accountProfile', {settings, subSourceId: 'netease'});
  assert.match(account.quotaSummary, /LX音源：自检失败/);
  const resolved = await invoke('resolve', {itemId: 'song:5257138', settings});
  assert.equal(resolved.kind, 'audio');
  assert.equal(resolved.sources[0].label, '极高音质');
});

test('QQ 音乐扫码登录：二维码、已扫码、授权码交换与凭证回写', async () => {
  let polls = 0;
  const {invoke, host} = await makeFixture(async (url, input) => {
    if (url.hostname === 'xui.ptlogin2.qq.com' && url.pathname === '/ssl/ptqrshow') {
      return {
        status: 200,
        headers: {'set-cookie': ['qrsig=fixture-qq-qrsig; Path=/; Domain=.ptlogin2.qq.com']},
        body: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      };
    }
    if (url.hostname === 'xui.ptlogin2.qq.com' && url.pathname === '/ssl/ptqrlogin') {
      assert.match(headerValue(input, 'cookie'), /qrsig=fixture-qq-qrsig/);
      polls += 1;
      if (polls === 1) {
        return {status: 200, headers: {}, body: "ptuiCB('67','0','','0','已扫码','')"};
      }
      return {status: 200, headers: {}, body: "ptuiCB('0','0','https://ssl.ptlogin2.graph.qq.com/check_sig?pttype=1&uin=12345','0','登录成功','')"};
    }
    if (url.hostname === 'ssl.ptlogin2.graph.qq.com' && url.pathname === '/check_sig') {
      return {
        status: 302,
        headers: {
          location: 'https://graph.qq.com/oauth2.0/login_jump',
          'set-cookie': [
            'p_uin=o0012345; Path=/; Domain=.qq.com',
            'p_skey=fixture-p-skey; Path=/; Domain=.qq.com',
            'pt_oauth_token=fixture-oauth-token; Path=/; Domain=.qq.com',
          ],
        },
        body: '',
      };
    }
    if (url.hostname === 'graph.qq.com' && url.pathname === '/oauth2.0/login_jump') {
      return {status: 200, headers: {}, body: 'login jump ok'};
    }
    if (url.hostname === 'graph.qq.com' && url.pathname === '/oauth2.0/authorize') {
      const form = new URLSearchParams(input.body);
      assert.equal(form.get('client_id'), '100497308');
      assert.match(headerValue(input, 'cookie'), /p_skey=fixture-p-skey/);
      const callback = 'https://y.qq.com/portal/wx_redirect.html?code=ABCDEF0123456789ABCDEF0123456789&state='
        + encodeURIComponent(form.get('state') || '');
      return {
        status: 302,
        url: callback,
        headers: {location: callback},
        body: '',
      };
    }
    if (url.hostname === 'y.qq.com' && url.pathname === '/portal/wx_redirect.html') {
      return {status: 200, headers: {}, body: 'callback ok'};
    }
    if (url.hostname === 'u.y.qq.com' && url.pathname === '/cgi-bin/musicu.fcg') {
      const body = JSON.parse(input.body);
      assert.equal(body.req.module, 'QQConnectLogin.LoginServer');
      assert.equal(body.req.method, 'QQLogin');
      return plain({code: 0, req: {code: 0, data: {
        str_musicid: '12345', musickey: 'fixture-music-key', loginType: 2, nick: 'QQ扫码测试员',
      }}});
    }
    if (url.hostname === 'c.y.qq.com' && url.pathname === '/rsc/fcgi-bin/fcg_get_profile_homepage.fcg') {
      assert.equal(url.searchParams.get('userid'), '12345');
      return plain({code: 0, data: {nickname: 'QQ扫码测试员'}});
    }
    return null;
  }, {unrestricted: true});

  const start = await invoke('qrLoginStart', {subSourceId: 'qq'});
  assert.equal(start.context.platform, 'qq');
  assert.equal(typeof start.imageBase64, 'string');
  assert.ok(start.imageBase64.length > 0);
  assert.equal(start.context.qrsig, 'fixture-qq-qrsig');

  const scanned = await invoke('qrLoginPoll', {qrId: start.qrId, context: start.context});
  assert.equal(scanned.status, 'scanned');
  const confirmed = await invoke('qrLoginPoll', {qrId: start.qrId, context: scanned.context});
  assert.equal(confirmed.status, 'confirmed', JSON.stringify(confirmed));
  assert.equal(confirmed.user.nickname, 'QQ扫码测试员');
  assert.match(confirmed.cookie, /uin=12345/);
  assert.match(confirmed.cookie, /qm_keyst=fixture-music-key/);
  assert.match(await host.cookies.get('https://y.qq.com'), /qm_keyst=fixture-music-key/);
  const profile = await invoke('profile', {subSourceId: 'qq'});
  assert.equal(profile.loggedIn, true);
  assert.equal(profile.nickname, 'QQ扫码测试员');
});

test('QQ 音乐：网页登录入口、资料、播放、歌词与歌手评论置顶', async () => {
  let poll = 0;
  const lyric = Buffer.from('[00:00.00]屋顶\n[00:10.00]在屋顶唱着你的歌').toString('base64');
  const trans = Buffer.from('[00:00.00]Roof').toString('base64');
  const commentPage = (page) => {
    const rows = [];
    for (let i = 0; i < 15; i += 1) {
      const n = page * 15 + i;
      rows.push({
        CmId: 'qq-c-' + n,
        Nick: page === 0 && i === 0 ? '周杰伦' : '听众' + n,
        IdentityType: page === 0 && i === 0 ? 3 : 0,
        Content: page === 0 && i === 0 ? '歌手评论内容' : '普通热评 ' + n,
        PraiseNum: 1000 - n,
        PubTime: 1700000000 + n,
        SeqNo: 'seq-' + n,
        SubComments: [],
      });
    }
    return rows;
  };
  const {invoke, host} = await makeFixture(async (url, input) => {
    if (url.pathname === '/v8/fcg-bin/fcg_play_single_song.fcg') {
      return plain({code: 0, data: [qqSongRow()]});
    }
    if (url.pathname === '/cgi-bin/musicu.fcg') {
      const body = JSON.parse(input.body);
      const module = body.req_0 && body.req_0.module;
      if (module === 'music.vkey.GetVkey') {
        return plain({code: 0, req_0: {code: 0, data: {
          sip: ['https://isure.stream.qqmusic.qq.com/'], expiration: 7200,
          midurlinfo: [{filename: 'M800000gz2Hb30CquT.mp3', purl: 'M800000gz2Hb30CquT.mp3?vkey=fixture'}],
        }}});
      }
      if (module === 'music.musichallSong.PlayLyricInfo') {
        return plain({code: 0, req_0: {code: 0, data: {lyric, trans}}});
      }
      if (module === 'music.globalComment.CommentRead') {
        const param = body.req_0.param;
        if (param.HotType === 1) {
          return plain({code: 0, req_0: {code: 0, data: {
            CommentList: {Comments: commentPage(param.PageNum === 1 ? 1 : 0), HasMore: 1},
          }}});
        }
        return plain({code: 0, req_0: {code: 0, data: {
          CommentList: {Comments: commentPage(2), HasMore: 0},
        }}});
      }
    }
    if (url.pathname === '/rsc/fcgi-bin/fcg_get_profile_homepage.fcg') {
      assert.equal(url.searchParams.get('userid'), '12345');
      return plain({code: 0, data: {nickname: 'QQ测试员', headpic: 'https://y.qq.com/avatar.jpg'}});
    }
    return null;
  });

  const ui = await invoke('loginUi', {settings: {platform: 'qq'}});
  assert.equal(ui.webLoginUrl, 'https://y.qq.com/');
  assert.equal(ui.captureWebCookies, true);
  assert.deepEqual(ui.requiredCookies, ['uin']);

  await host.cookies.set('https://y.qq.com', 'uin=12345; qm_keyst=fixture-key');
  const profile = await invoke('profile', {settings: {platform: 'qq'}});
  assert.equal(profile.loggedIn, true);
  assert.equal(profile.nickname, 'QQ测试员');
  const profileBySubSource = await invoke('profile', {subSourceId: 'qq'});
  assert.equal(profileBySubSource.loggedIn, true);
  assert.equal(profileBySubSource.nickname, 'QQ测试员');

  const detail = await invoke('detail', {itemId: 'qq:song:003oF0Pc0ahSx4', settings: {platform: 'qq'}});
  assert.equal(detail.title, '屋顶');
  assert.deepEqual(detail.authors, ['温岚', '周杰伦']);

  const resolved = await invoke('resolve', {itemId: 'qq:song:003oF0Pc0ahSx4', settings: {platform: 'qq'}});
  assert.equal(resolved.sources.length, 1);
  assert.match(resolved.sources[0].url, /^https:\/\/isure\.stream\.qqmusic\.qq\.com\//);
  assert.equal(resolved.sources[0].mimeType, 'audio/mpeg');

  const lyrics = await invoke('lyrics', {itemId: 'qq:song:003oF0Pc0ahSx4', settings: {platform: 'qq'}});
  assert.match(lyrics.text, /在屋顶唱着你的歌/);
  assert.match(lyrics.translation, /Roof/);

  const comments = await invoke('comments', {itemId: 'qq:song:003oF0Pc0ahSx4', page: 1, settings: {platform: 'qq'}});
  assert.equal(comments.items[0].content.startsWith('【歌手评论】'), true);
  assert.equal(comments.items[0].author, '周杰伦');
  assert.equal(comments.items.length, 31);
});

test('汽水音乐：扫码登录、首页推荐、播放、歌词与精选评论', async () => {
  let polls = 0;
  const comments = [];
  for (let i = 0; i < 31; i += 1) {
    comments.push({
      id: 'soda-c-' + i,
      content: i === 0 ? '歌手评论内容' : '普通评论 ' + i,
      count_digged: 1000 - i,
      time_created: 1700000000 + i,
      user: {nickname: i === 0 ? '陈奕迅' : '听众' + i, id: 'u' + i},
      user_artist_info: {user_artist_type: i === 0 ? 2 : 0},
    });
  }
  const track = sodaTrack();
  const feedTrack = {
    id: '7036414012917024769', name: '孤勇者', duration: 200000,
    artists: [{id: '6817628640944064514', name: '陈奕迅'}],
    album: {id: '6835876016292907009', name: '孤勇者', url_cover: {urls: ['https://p3.douyinpic.com/cover.jpg']}},
    stats: {count_collected: 1000000, count_comment: 50000},
    commerce_info: {payment_type: 3}, label_info: {only_vip_playable: true},
  };
  const {invoke, host} = await makeFixture(async (url, input) => {
    if (url.pathname === '/passport/web/get_qrcode/') {
      assert.equal(url.searchParams.get('passport_jssdk_type'), 'lite');
      return plain({data: {
        error_code: 0, token: 'soda-token-1234567890',
        qrcode: 'data:image/png;base64,iVBORw0KGgo=', expire_time: Math.floor(Date.now() / 1000) + 300,
      }}, 200, {'set-cookie': ['passport_csrf_token=fixture; Path=/']});
    }
    if (url.pathname === '/passport/web/check_qrconnect/') {
      polls += 1;
      if (polls === 1) return plain({data: {error_code: 0, status: 'new'}});
      if (polls === 2) return plain({data: {error_code: 0, status: 'scanned'}});
      return plain({data: {error_code: 0, status: 'confirmed', session_cookie: 'sessionid=fixture-session; Path=/'}});
    }
    if (url.pathname === '/luna/pc/me') {
      if (!headerValue(input, 'cookie').includes('sessionid=fixture-session')) {
        return plain({status_code: 1000016, status_info: {status_msg: '未登录'}});
      }
      return plain({my_info: {
        id: '1', nickname: '汽水测试员',
        medium_avatar_url: {urls: ['https://p3.douyinpic.com/avatar.jpg']},
      }});
    }
    if (url.pathname === '/luna/pc/feed/song-tab') {
      return plain({has_more: true, items: [{id: feedTrack.id, type: 'track', entity: {track_wrapper: {track: feedTrack}}}]});
    }
    if (url.pathname === '/luna/h5/track_v2') {
      assert.equal(url.searchParams.get('track_id'), '7036414012917024769');
      return plain({
        track,
        track_player: {video_model: JSON.stringify({
          video_duration: 200,
          video_list: [{
            main_url: 'https://v95-se-zjwztc-luna.douyinvod.com/audio.m4a',
            video_meta: {quality: 'highest', vtype: 'mp4', real_bitrate: 256000},
          }],
        })},
        lyric: {content: '[1000,500]<0,100,0>都是勇敢的\n[2000,500]<0,100,0>你额头的伤口'},
      });
    }
    if (url.pathname === '/luna/pc/comments') {
      return plain({comments, count: 31, has_more: false});
    }
    return null;
  });

  const ui = await invoke('loginUi', {settings: {platform: 'soda'}});
  assert.equal(ui.qrLogin, true);
  const start = await invoke('qrLoginStart', {settings: {platform: 'soda'}});
  assert.equal(start.imageBase64, 'iVBORw0KGgo=');
  assert.equal(start.qrId, 'soda-token-1234567890');
  assert.equal(start.context.platform, 'soda');

  assert.equal((await invoke('qrLoginPoll', {qrId: start.qrId, context: start.context})).status, 'pending');
  assert.equal((await invoke('qrLoginPoll', {qrId: start.qrId, context: start.context})).status, 'scanned');
  const confirmed = await invoke('qrLoginPoll', {qrId: start.qrId, context: start.context});
  assert.equal(confirmed.status, 'confirmed');
  assert.match(confirmed.cookie, /sessionid=fixture-session/);
  assert.equal(confirmed.user.nickname, '汽水测试员');
  assert.match(await host.cookies.get('https://api.qishui.com'), /sessionid=fixture-session/);

  const profile = await invoke('profile', {settings: {platform: 'soda'}});
  assert.equal(profile.loggedIn, true);
  assert.equal(profile.nickname, '汽水测试员');

  const latest = await invoke('latest', {page: 1, settings: {platform: 'soda'}});
  assert.equal(latest.items.length, 1);
  assert.equal(latest.items[0].title, '孤勇者');
  assert.equal(latest.items[0].sourceName, '汽水音乐');

  const detail = await invoke('detail', {itemId: 'soda:song:7036414012917024769', settings: {platform: 'soda'}});
  assert.equal(detail.title, '孤勇者');
  assert.deepEqual(detail.authors, ['陈奕迅']);

  const resolved = await invoke('resolve', {itemId: 'soda:song:7036414012917024769', settings: {platform: 'soda'}});
  assert.equal(resolved.sources.length, 1);
  assert.match(resolved.sources[0].url, /^https:\/\/v95-se-zjwztc-luna\.douyinvod\.com\//);
  assert.equal(resolved.sources[0].mimeType, 'audio/mp4');
  assert.notEqual(resolved.sources[0].trial, true);

  const lyrics = await invoke('lyrics', {itemId: 'soda:song:7036414012917024769', settings: {platform: 'soda'}});
  assert.match(lyrics.text, /\[00:01\.00\]都是勇敢的/);
  assert.match(lyrics.text, /\[00:02\.00\]你额头的伤口/);

  const commentResult = await invoke('comments', {itemId: 'soda:song:7036414012917024769', page: 1, settings: {platform: 'soda'}});
  assert.equal(commentResult.items[0].content.startsWith('【歌手评论】'), true);
  assert.equal(commentResult.items[0].author, '陈奕迅');
  assert.equal(commentResult.items.length, 31);
});
