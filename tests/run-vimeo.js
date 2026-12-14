// Vimeo address and player-page parsing (the pure parts of finding a whole Vimeo video without playing it).
const M = require('../extension/media.js');
let failed = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (extra ? '  ' + extra : '')); if (!ok) failed++; };
const ref = u => JSON.stringify(M.vimeoRef(u));

check('page address with hash', ref('https://vimeo.com/1153410123/28099a5524?fl=pl&fe=vl') === '{"id":"1153410123","hash":"28099a5524"}', ref('https://vimeo.com/1153410123/28099a5524?fl=pl&fe=vl'));
check('public page address, no hash', ref('https://vimeo.com/76979871') === '{"id":"76979871","hash":""}');
check('embed with ?h=', ref('https://player.vimeo.com/video/1153410123?h=28099a5524&title=0') === '{"id":"1153410123","hash":"28099a5524"}');
check('embed without hash', ref('https://player.vimeo.com/video/76979871') === '{"id":"76979871","hash":""}');
check('channel page', M.vimeoRef('https://vimeo.com/channels/staffpicks/76979871').id === '76979871');
check('showcase video takes the video id, not the showcase id', M.vimeoRef('https://vimeo.com/showcase/1234567/video/76979871').id === '76979871');
check('not Vimeo', M.vimeoRef('https://example.com/video/76979871') === null && M.vimeoRef('https://vimeo.com/features') === null && M.vimeoRef('nonsense') === null);
check('player address rebuilt', M.vimeoPlayerUrl({ id: '1', hash: 'abc' }) === 'https://player.vimeo.com/video/1?h=abc' && M.vimeoPlayerUrl({ id: '1', hash: '' }) === 'https://player.vimeo.com/video/1');

const cfg = { request: { files: { hls: { default_cdn: 'b', cdns: { a: { url: 'https://a/x.m3u8' }, b: { url: 'https://b/x.m3u8', avc_url: 'https://b/avc.m3u8' } } }, dash: { default_cdn: 'a', cdns: { a: { url: 'https://a/x.mpd' } } } } }, video: { title: 'A {brace} "quote"', duration: 61, thumbs: { '640': 'https://i/640.jpg' } } };
const html = '<script>var x = {"a":1};\nwindow.playerConfig = ' + JSON.stringify(cfg) + ';\nvar y = {"b":2};</script>';
const p = M.parseVimeoPlayer(html);
check('player page: picks the default CDN, prefers the AVC address', p && p.hls === 'https://b/avc.m3u8' && p.dash === 'https://a/x.mpd', JSON.stringify(p));
check('player page: title (with braces and quotes), duration, poster', p && p.title === 'A {brace} "quote"' && p.duration === 61 && p.poster === 'https://i/640.jpg');
check('player page without a stream gives null', M.parseVimeoPlayer('<html>Sorry</html>') === null && M.parseVimeoPlayer('window.playerConfig = {"request":{"files":{}}}') === null && M.parseVimeoPlayer('') === null);
process.exit(failed ? 1 : 0);
