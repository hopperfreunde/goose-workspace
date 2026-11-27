import net from 'node:net'; import http from 'node:http'; import assert from 'node:assert/strict';
import * as bp from '../server/browserproxy.ts';
let fails = 0; const t = async (n, f) => { try { await f(); console.log('ok   ', n); } catch (e) { fails++; console.log('FAIL ', n, '\n     ', e.message); } };
// Adresstabelle
const pub = ['8.8.8.8','1.1.1.1','93.184.216.34','172.32.0.1','100.128.0.1','2606:4700:4700::1111','::ffff:8.8.8.8'];
const priv = ['127.0.0.1','127.1.2.3','10.0.0.1','172.16.0.1','172.31.255.255','192.168.1.1','169.254.169.254','100.64.0.1','100.127.255.255','0.0.0.0','224.0.0.1','255.255.255.255','203.0.113.5','198.51.100.1','192.0.2.1','198.18.0.1','::1','::','fe80::1','fc00::1','fd12::1','::ffff:127.0.0.1','::ffff:7f00:1','::ffff:10.0.0.1','2002:7f00:1::','2001:db8::1','2001:0:1::1','64:ff9b::7f00:1','[::1]','kein ip','999.1.1.1','1.2.3'];
await t('öffentliche Adressen erlaubt', () => { for (const a of pub) assert.equal(bp.istOeffentlich(a), true, a); });
await t('lokale und besondere Adressen gesperrt', () => { for (const a of priv) assert.equal(bp.istOeffentlich(a), false, a); });
const res = (m) => async (h) => { if (!(h in m)) throw new Error('nx'); return m[h]; };
await t('Name auf Loopback gesperrt', async () => assert.equal((await bp.pruefeZiel('evil.test', 443, res({ 'evil.test': ['127.0.0.1'] }))).ok, false));
await t('Name mit einer gesperrten Adresse unter mehreren gesperrt', async () => assert.equal((await bp.pruefeZiel('mix.test', 443, res({ 'mix.test': ['8.8.8.8', '10.0.0.1'] }))).ok, false));
await t('Name auf öffentliche Adresse erlaubt', async () => assert.deepEqual(await bp.pruefeZiel('ok.test', 443, res({ 'ok.test': ['8.8.8.8'] })), { ok: true, ip: '8.8.8.8' }));
await t('nicht auflösbarer Name gesperrt', async () => assert.equal((await bp.pruefeZiel('nix.test', 443, res({}))).ok, false));
await t('gesperrter Port', async () => assert.equal((await bp.pruefeZiel('8.8.8.8', 25)).ok, false));
await t('localhost über Systemauflösung gesperrt', async () => assert.equal((await bp.pruefeZiel('localhost', 80)).ok, false));
await t('verschleierte Schreibweise 2130706433 gesperrt', async () => assert.equal((await bp.pruefeZiel('2130706433', 80)).ok, false));
await t('verschleierte Schreibweise 0x7f.1 gesperrt', async () => assert.equal((await bp.pruefeZiel('0x7f.1', 80)).ok, false));
await t('Name mit @ oder Schrägstrich gesperrt', async () => { assert.equal((await bp.pruefeZiel('a@127.0.0.1', 80)).ok, false); assert.equal((await bp.pruefeZiel('a/b', 80)).ok, false); });
// Proxy live
let treffer = 0; const geheim = http.createServer((q, s) => { treffer++; s.writeHead(200, { 'content-type': 'text/plain' }); s.end('GEHEIM host=' + q.headers.host + ' pfad=' + q.url); });
await new Promise((ok) => geheim.listen(0, '127.0.0.1', ok)); const GP = geheim.address().port;
let verbunden = []; const wechsel = { n: 0 };
const proxy = await bp.startProxy({
  aufloeser: async (h) => { if (h === 'public.test') return ['8.8.8.8']; if (h === 'evil.test') return ['127.0.0.1']; if (h === 'rebind.test') return wechsel.n++ === 0 ? ['8.8.8.8'] : ['127.0.0.1']; throw new Error('nx'); },
  verbinden: (ip, port) => { verbunden.push(ip + ':' + port); return net.connect({ host: '127.0.0.1', port: GP }); },
});
const connect = (ziel) => new Promise((ok) => { const s = net.connect(proxy.port, '127.0.0.1'); let buf = ''; s.on('data', (d) => { buf += d; if (buf.includes('\r\n\r\n')) { ok({ s, kopf: buf.split('\r\n')[0] }); } }); s.on('error', () => ok({ s, kopf: 'FEHLER' })); s.write('CONNECT ' + ziel + ' HTTP/1.1\r\nHost: ' + ziel + '\r\n\r\n'); });
for (const z of [`127.0.0.1:${GP}`, `localhost:${GP}`, `[::1]:${GP}`, `evil.test:${GP}`, '10.0.0.5:80', '169.254.169.254:80', 'public.test:25']) await t('CONNECT ' + z + ' gesperrt', async () => { const r = await connect(z); assert.match(r.kopf, / 403 /); r.s.destroy(); });
await t('kein Treffer beim geschützten Server', () => assert.equal(treffer, 0));
await t('CONNECT auf öffentlichen Namen ist ein Tunnel', async () => { const r = await connect('public.test:80'); assert.match(r.kopf, / 200 /); const got = await new Promise((ok) => { let b = ''; r.s.on('data', (d) => { b += d; if (b.includes('GEHEIM')) ok(b); }); r.s.write('GET /x HTTP/1.1\r\nHost: public.test\r\nConnection: close\r\n\r\n'); }); assert.match(got, /pfad=\/x/); r.s.destroy(); });
await t('Verbunden wurde mit der geprüften Adresse', () => assert.ok(verbunden.includes('8.8.8.8:80'), JSON.stringify(verbunden)));
await t('DNS Rebinding: zweite Auflösung wird nie benutzt', async () => { verbunden = []; const r = await connect('rebind.test:80'); assert.match(r.kopf, / 200 /); r.s.destroy(); await new Promise((o) => setTimeout(o, 50)); assert.deepEqual(verbunden, ['8.8.8.8:80']); });
const get = (url) => new Promise((ok, err) => { const u = new URL(url); const q = http.request({ host: '127.0.0.1', port: proxy.port, method: 'GET', path: url, headers: { host: u.host } }, (r) => { let b = ''; r.on('data', (d) => b += d); r.on('end', () => ok({ status: r.statusCode, body: b })); }); q.on('error', err); q.end(); });
await t('HTTP auf 127.0.0.1 gesperrt', async () => { const r = await get(`http://127.0.0.1:${GP}/geheim`); assert.equal(r.status, 403); });
await t('HTTP auf localhost gesperrt', async () => { const r = await get(`http://localhost:${GP}/geheim`); assert.equal(r.status, 403); });
await t('HTTP auf öffentlichen Namen wird weitergereicht', async () => { const r = await get('http://public.test/seite?a=1'); assert.equal(r.status, 200); assert.match(r.body, /host=public\.test pfad=\/seite\?a=1/); });
await t('kein Treffer beim geschützten Server außer der erlaubten Anfrage', () => assert.equal(treffer, 2));
await t('Zähler', () => { assert.deepEqual(proxy.zaehler, { erlaubt: 3, blockiert: 9 }); });
await proxy.close(); geheim.close();
console.log(fails ? fails + ' Fehler' : 'alle Tests bestanden'); process.exit(fails ? 1 : 0);
