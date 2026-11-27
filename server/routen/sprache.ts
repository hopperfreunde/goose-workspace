// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import { ttsAnbieter, TTS_KEY, ttsSynth, sapi, ttsInfo, TTS_VOICE, ttsStimmenListe, ttsHat } from '../sprache.ts';
import type { Haupt } from '../main.ts';
import http from 'node:http';
import { WEITER } from './weiter.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

export async function routenSprache(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
    if (m === 'POST' && url.pathname === '/api/tts') {
      const b = await haupt.readBody(req); const text = String(b.text || '').slice(0, 1500); if (!text.trim()) throw haupt.httpError(400, 'Text fehlt');
      const lang = b.lang === 'en-US' ? 'en-US' : 'de-DE'; const an = ttsAnbieter();
      if (TTS_KEY[an]) {
        try { const mp3 = await ttsSynth(an, text, lang); res.writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'no-store', 'x-tts': an }); return res.end(mp3); } catch (e: any) { console.warn('Sprachausgabe ' + an + ':', e.message); }
      }
      const wav = await sapi(text, lang); res.writeHead(200, { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-tts': 'windows' }); return res.end(wav);
    }
    if (url.pathname === '/api/tts/settings' && m === 'GET') return haupt.json(res, 200, ttsInfo());
    if (url.pathname === '/api/tts/settings' && m === 'PUT') {
      const b = await haupt.readBody(req); const sl = TTS_KEY[String(b.slot)] ? String(b.slot) : 'azure';
      if (typeof b.key === 'string') haupt.db.setSetting(TTS_KEY[sl], b.key.trim());
      if (sl === 'azure' && typeof b.region === 'string' && b.region.trim()) haupt.db.setSetting('ttsAzureRegion', b.region.trim().toLowerCase());
      if (typeof b.voice === 'string' && b.voice.trim()) haupt.db.setSetting(TTS_VOICE[sl], b.voice.trim());
      if (typeof b.anbieter === 'string' && /^(auto|browser|windows|azure|eleven|openai)$/.test(b.anbieter)) haupt.db.setSetting('ttsProvider', b.anbieter);
      return haupt.json(res, 200, ttsInfo());
    }
    if (url.pathname === '/api/tts/voices' && m === 'GET') { const sl = TTS_KEY[String(url.searchParams.get('slot'))] ? String(url.searchParams.get('slot')) : 'azure'; return haupt.json(res, 200, { voices: await ttsStimmenListe(sl), live: ttsHat(sl) }); }
    if (url.pathname === '/api/tts/test' && m === 'POST') {
      const tb = await haupt.readBody(req); const sl = TTS_KEY[String(tb.slot)] ? String(tb.slot) : 'azure';
      const tv = /^[A-Za-z0-9-]{2,64}$/.test(String(tb.voice || '')) ? String(tb.voice) : undefined;
      const tx = String(tb.text || 'Das ist ein Test der Stimme.').slice(0, 300);
      try { const mp3 = await ttsSynth(sl, tx, 'de-DE', tv); if (tb.play) { res.writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' }); return res.end(mp3); } return haupt.json(res, 200, { ok: true, bytes: mp3.length }); } catch (e: any) { throw haupt.httpError(502, e.message); }
    }
    return WEITER;
}
