// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import * as zugang from '../zugang.ts';
import * as ll from '../litellm.ts';
import * as profile from '../profile.ts';
import * as rollen from '../rollen.ts';
import * as modelwahl from '../modelwahl.ts';
import * as vergleich from '../vergleich.ts';
import path from 'node:path';
import fs from 'node:fs';
import { ttsCfg, diktatRolle, elevenStt, azureStt, groqStt, sttLang, bereinigeDiktat, halluzinationFiltern, entstille, istStill } from '../sprache.ts';
import os from 'node:os';
import { spawn } from 'node:child_process';
import * as usage from '../usage.ts';
import * as lim from '../limits.ts';
import type { Haupt } from '../main.ts';
import http from 'node:http';
import { WEITER } from './weiter.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// Ein abgelehnter ElevenLabs-Schlüssel (401) wird zehn Minuten lang nicht mehr gefragt.
// Vorher lief jede Diktatstück in den Fehler und kostete Zeit, obwohl der Schlüssel tot war.
let elevenSperreBis = 0;

export async function routenAnbieter(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
    // ---- LiteLLM: Rollen und Modelle ----
    if (url.pathname === '/api/rollen' && m === 'GET') { const v: any = await haupt.llView(false); return haupt.json(res, 200, { rollen: v.ok ? v.roles.filter((r: any) => !r.empty || zugang.parse(haupt.db.getSetting('zugang'))[String(r.name).replace(/^rolle-/, '')]).map((r: any) => ({ name: r.name, anzeige: r.anzeige, art: r.art, desc: r.desc || '' })) : [] }); }
    if (url.pathname === '/api/profile' && m === 'GET') {
      const names = (((ll.configView(haupt.llDir(), haupt.llMeta()) as any).roles || []) as any[]).map((r) => r.name);
      const dir = profile.ordner(haupt.BASE_FOLDER, haupt.templatePath());
      return haupt.json(res, 200, { profile: profile.PROFILE.map((x) => ({ ...x, rolle: x.weg === 'direkt' ? profile.rolleIn(dir, x.datei) : '' })), ordner: dir, eingebaut: dir === profile.EINGEBAUT, teilrezepte: profile.teilrezepte(dir), rollen: names, standardAbo: zugang.parse(haupt.db.getSetting('zugang')).standard || null, vergleich: vergleich.lage() });
    }
    if (url.pathname === '/api/profile' && m === 'PUT') {
      const b = await haupt.readBody(req); const names = (((ll.configView(haupt.llDir(), haupt.llMeta()) as any).roles || []) as any[]).map((r) => r.name);
      const id = String(b.id || ''); const rolle = String(b.rolle || ''); const pf = profile.PROFILE.find((x) => x.id === id && x.weg === 'direkt');
      if (!pf) throw haupt.httpError(400, 'Unbekanntes Teilrezept'); if (!names.includes(rolle)) throw haupt.httpError(400, 'Rolle ' + rolle + ' gibt es in LiteLLM nicht');
      const dir = profile.vorlageSichern(haupt.templatePath()); try { profile.rolleSetzen(dir, pf.datei, rolle); } catch (e: any) { throw haupt.httpError(400, e.message); }
      rollen.resetCache(); return haupt.json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/zugang/sperre' && m === 'POST') {
      const b = await haupt.readBody(req); const rolle = String(b.rolle || '');
      if (!zugang.ROLLENKEY.test(rolle)) throw haupt.httpError(400, 'Unbekannte Rolle: ' + rolle);
      zugang.freigeben(rolle); console.log('Sperre des Abos für ' + rolle + ' von Hand aufgehoben, die Rolle nutzt wieder ihr Abo');
      return haupt.json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/zugang' && m === 'GET') return haupt.json(res, 200, { rollen: zugang.ROLLEN, angebote: [...zugang.ANGEBOTE, ...(((await haupt.aboVerbunden()).copilot ? haupt.copilotIds((await haupt.copilotModelle()).ids) : [])).map((id) => ({ id: 'copilot:' + id, name: 'GitHub Copilot, ' + id, provider: 'github_copilot', model: id, hinweis: 'Studentenplan: nur 200 Credits im Monat.' })), ], copilotTarif: haupt.copilotTarif(), auswahl: zugang.parse(haupt.db.getSetting('zugang')), pos: zugang.parsePos(haupt.db.getSetting('zugangPos')), sperre: Object.fromEntries([...new Set([...zugang.ROLLEN.map((r) => r.key), ...Object.keys(zugang.parse(haupt.db.getSetting('zugang')))])].map((k) => [k, zugang.gesperrt(k)]).filter((x) => x[1])), claude: await zugang.claudeStatus() });
    if (url.pathname === '/api/zugang' && m === 'POST') {
      const b = await haupt.readBody(req);
      if ([...haupt.live.values()].some((x: any) => x.prompting)) throw haupt.httpError(409, 'Ein Lauf ist aktiv, die Änderung gilt erst für den nächsten Lauf. Bitte warten.');
      if (b.auswahl !== undefined) {
        const neu: Record<string, string> = {}; for (const [k, v] of Object.entries<any>(b.auswahl)) { if (!v) continue; if (!zugang.ROLLENKEY.test(k) || !(zugang.ANGEBOTE.some((a) => a.id === v) || zugang.COPILOT_RX.test(String(v)))) throw haupt.httpError(400, 'Unbekannte Auswahl: ' + k); neu[k] = String(v); }
        haupt.db.setSetting('zugang', JSON.stringify(neu));
        for (const k of Object.keys(neu)) zugang.freigeben(k); // Abo von Hand (neu) gewählt: eine alte Sperre gilt nicht mehr, die Rolle nutzt wieder ihr Abo
      }
      if (b.pos !== undefined) {
        const alt = zugang.parsePos(haupt.db.getSetting('zugangPos')); const pos: Record<string, number> = { ...alt };
        for (const [k, v] of Object.entries<any>(b.pos)) { const n = Number(v); if (!zugang.ROLLENKEY.test(k) || !Number.isInteger(n) || n < 0 || n > 99) throw haupt.httpError(400, 'Unbekannte Position: ' + k); if (n) pos[k] = n; else delete pos[k]; }
        haupt.db.setSetting('zugangPos', JSON.stringify(pos));
      }
      if (b.copilotTarif === 'student' || b.copilotTarif === 'pro') haupt.db.setSetting('copilotTarif', b.copilotTarif);
      return haupt.json(res, 200, { auswahl: zugang.parse(haupt.db.getSetting('zugang')), pos: zugang.parsePos(haupt.db.getSetting('zugangPos')), copilotTarif: haupt.copilotTarif() });
    }
    if (url.pathname === '/api/litellm' && m === 'GET') return haupt.json(res, 200, await haupt.llView());
    if (url.pathname === '/api/litellm/preview' && m === 'POST') {
      const b = await haupt.readBody(req);
      const dir = haupt.db.getSetting('litellmDir') || ll.defaultDir;
      const file = path.join(dir, 'litellm_config.yaml');
      if (!fs.existsSync(file)) throw haupt.httpError(404, 'litellm_config.yaml nicht gefunden');
      try { const vor = fs.readFileSync(file, 'utf8'); const ops = Array.isArray(b.ops) ? b.ops : []; const t = ll.applyOps(vor, ops, dir); const mt = haupt.llMeta(); const gel = haupt.geleerteRollen(vor, t, ops); if (gel.length) mt.newRoles = [...new Set([...(mt.newRoles || []), ...gel])]; const view: any = ll.viewFromText(t, dir, mt); if (view?.roles) { const reg = haupt.rollenRegister(view.roles.map((r: any) => r.name)); view.roles = view.roles.map((r: any) => ({ ...r, ...reg[r.name] })); haupt.preisMerker(view); } return haupt.json(res, 200, { view }); }
      catch (e: any) { return haupt.json(res, 200, { problem: e.message }); }
    }
    if (url.pathname === '/api/litellm/apply' && m === 'POST') {
      const b = await haupt.readBody(req);
      const dir = haupt.db.getSetting('litellmDir') || ll.defaultDir;
      if ([...haupt.live.values()].some((x: any) => x.prompting)) throw haupt.httpError(409, 'Ein Lauf ist aktiv. Der Neustart von LiteLLM würde ihn unterbrechen, bitte warten.');
      const file = path.join(dir, 'litellm_config.yaml');
      if (!fs.existsSync(file)) throw haupt.httpError(404, 'litellm_config.yaml nicht gefunden');
      const ops = Array.isArray(b.ops) ? b.ops : [];
      if (!ops.length) throw haupt.httpError(400, 'Keine Änderungen');
      let neu: string;
      const before = fs.readFileSync(file, 'utf8');
      try { neu = ll.applyOps(before, ops, dir); } catch (e: any) { throw haupt.httpError(400, e.message); }
      const had = new Set(ll.parseConfig(before).entries.map((e) => e.name)); const has = new Set(ll.parseConfig(neu).entries.map((e) => e.name));
      // Rollen, denen nur der letzte Zugang genommen wurde (keine Entfernung der Rolle), bleiben als Entwurf bestehen
      const geleert = haupt.geleerteRollen(before, neu, ops);
      if (geleert.length) { const meta = haupt.llMeta(); meta.newRoles = [...new Set([...(meta.newRoles || []), ...geleert])]; haupt.llSaveMeta(meta); }
      rollen.resetCache(); const reg = haupt.rollenRegister([...had].filter((n) => !has.has(n) && !geleert.includes(n) && ll.ROLE_RX.test(n))); for (const n of Object.keys(reg)) if (!reg[n].loeschbar) throw haupt.httpError(409, rollen.anzeigeName(n) + ' lässt sich nicht entfernen. ' + reg[n].grund);
      const r = await ll.applyConfig(dir, neu);
      return haupt.json(res, r.ok ? 200 : 502, r.ok ? { ...r, view: await haupt.llView() } : { error: r.error, ...r });
    }
    // ---- Goose Anbieter und Anmeldung ----
    // Verbindung Goose zu LiteLLM: Der Master Key wird nur serverseitig aus der .env gelesen und nie ausgegeben.
    if (url.pathname === '/api/litellm/connection' && m === 'GET') {
      let key = ''; try { key = ll.masterKey(haupt.llDir()); } catch { /* keine .env */ }
      const out: any = { envKey: !!key, reachable: false, keyValid: null, gooseKey: null, gooseUp: haupt.goose.status === 'ready' };
      try { out.reachable = (await fetch(ll.LITELLM_URL + '/health/liveliness', { signal: AbortSignal.timeout(3000) })).ok; } catch { /* nicht erreichbar */ }
      if (out.reachable && key) { try { out.keyValid = (await fetch(ll.LITELLM_URL + '/v1/models', { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(5000) })).ok; } catch { out.keyValid = false; } }
      if (haupt.goose.status === 'ready') {
        try { const c: any = await haupt.goose.request('_goose/unstable/providers/config/read', { providerId: 'custom_litellm' }, 20000); const f = (c.fields || []).find((x: any) => x.key === 'CUSTOM_LITELLM_API_KEY'); out.gooseKey = !!(f && f.isSet); } catch { out.gooseKey = null; }
      }
      return haupt.json(res, 200, out);
    }
    if (url.pathname === '/api/litellm/connection/goose-key' && m === 'POST') {
      const key = ll.masterKey(haupt.llDir()); if (!key) throw haupt.httpError(404, 'In der .env steht kein LITELLM_MASTER_KEY');
      await haupt.goose.request('_goose/unstable/providers/config/save', { providerId: 'custom_litellm', fields: [{ key: 'CUSTOM_LITELLM_API_KEY', value: key }] }, 20000);
      return haupt.json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/litellm/connection/test' && m === 'POST') {
      // Echter Durchlauf: kurze Sitzung in Goose, eine Mini Frage, Sitzung wieder löschen.
      const t0 = Date.now(); let sid = '';
      try {
        fs.mkdirSync(haupt.LOOSE_FOLDER, { recursive: true });
        const r: any = await haupt.goose.newSession(haupt.LOOSE_FOLDER, { sessionTitle: 'Verbindungstest' });
        sid = r.sessionId;
        const done: any = await haupt.goose.prompt(sid, 'Antworte nur mit dem Wort ok.');
        return haupt.json(res, 200, { ok: done && done.stopReason === 'end_turn', ms: Date.now() - t0, model: (r.configOptions || []).find((o: any) => o.id === 'model')?.currentValue || '' });
      } catch (e: any) {
        return haupt.json(res, 200, { ok: false, ms: Date.now() - t0, error: String(e.message || e).slice(0, 400) });
      } finally { if (sid) { try { await haupt.goose.request('session/delete', { sessionId: sid }, 20000); } catch { /* ignorieren */ } } }
    }
    if (url.pathname === '/api/providers' && m === 'GET') {
      const st = await haupt.goose.request('_goose/unstable/providers/config/status', {}, 20000);
      const cat = await haupt.goose.request('_goose/unstable/providers/setup/catalog/list', {}, 20000);
      const configured = new Set((st.statuses || []).filter((x: any) => x.isConfigured).map((x: any) => x.providerId));
      const interesting = (cat.providers || []).filter((p: any) => /copilot|claude|codex|amp|gemini/.test(p.providerId)).map((p: any) => ({ id: p.providerId, name: p.name || p.providerId, desc: p.description, method: p.setupMethod, acp: !!p.acp, configured: configured.has(p.providerId) }));
      const cli = { claude: await zugang.claudeStatus(), gemini: await zugang.geminiStatus() };
      return haupt.json(res, 200, { active: haupt.db.getSetting('x') || null, configuredCount: configured.size, interesting, login: haupt.login, cli });
    }
    if (url.pathname === '/api/providers/copilot/login' && m === 'POST') {
      if (haupt.login.status === 'wait') return haupt.json(res, 200, { login: haupt.login });
      haupt.login = { status: 'wait', code: '', url: '', error: '', at: Date.now() };
      const onErr = (d: string) => { const mm = String(d).match(/visit\s+(https?:\/\/\S+)\s+and enter code\s+([A-Z0-9-]+)/i); if (mm) { haupt.login.url = mm[1]; haupt.login.code = mm[2]; } };
      haupt.goose.on('stderr', onErr);
      haupt.goose.request('_goose/unstable/providers/config/authenticate', { providerId: 'github_copilot' }, 0)
        .then(() => { haupt.login.status = 'done'; }).catch((e: any) => { haupt.login.status = 'error'; haupt.login.error = e.message; })
        .finally(() => haupt.goose.off('stderr', onErr));
      for (let i = 0; i < 30 && !haupt.login.code && haupt.login.status === 'wait'; i++) await new Promise((r) => setTimeout(r, 300));
      return haupt.json(res, 200, { login: haupt.login });
    }
    if (url.pathname === '/api/providers/cli-login' && m === 'POST') {
      const b = await haupt.readBody(req); if (b.cli !== 'claude' && b.cli !== 'gemini') throw haupt.httpError(400, 'Unbekannte Anmeldung');
      try { zugang.loginFenster(b.cli); } catch (e: any) { throw haupt.httpError(500, String(e.message || e)); }
      return haupt.json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/providers/login' && m === 'GET') return haupt.json(res, 200, { login: haupt.login });
    // ---- Diktat (lokales Whisper in Goose) ----
    if (url.pathname === '/api/dictation' && m === 'GET') {
      const ml = await haupt.goose.request('_goose/unstable/dictation/models/list', {}, 20000);
      const val = async (k: string) => { try { return (await haupt.goose.configRead(k))?.value ?? ''; } catch { return ''; } };
      return haupt.json(res, 200, { models: ml.models, model: await val('LOCAL_WHISPER_MODEL'), language: await val('LOCAL_WHISPER_LANGUAGE'), azure: !!ttsCfg().key, eleven: !!haupt.db.getSetting('ttsElevenKey'), elevenAbgelehnt: Date.now() < elevenSperreBis, sttEngine: haupt.db.getSetting('sttEngine') || 'auto', cleanRole: diktatRolle(), cleanPrompt: haupt.db.getSetting('dictCleanPrompt') || '', roles: ((await haupt.llView().catch(() => null))?.roles || []).map((r: any) => r.name) });
    }
    if (url.pathname === '/api/dictation/download' && m === 'POST') {
      const b = await haupt.readBody(req); if (!/^(tiny|base|small|medium)$/.test(String(b.modelId))) throw haupt.httpError(400, 'Unbekanntes Modell');
      await haupt.goose.request('_goose/unstable/dictation/models/download', { modelId: b.modelId }, 20000);
      return haupt.json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/dictation/settings' && m === 'PUT') {
      const b = await haupt.readBody(req);
      if (b.sttEngine === 'auto' || b.sttEngine === 'whisper' || b.sttEngine === 'eleven') haupt.db.setSetting('sttEngine', b.sttEngine);
      if (b.cleanRole !== undefined) { const cr = String(b.cleanRole); if (cr !== 'aus' && !ll.ROLE_RX.test(cr)) throw haupt.httpError(400, 'Ungültige Rolle'); haupt.db.setSetting('dictCleanRole', cr); }
      if (b.cleanPrompt !== undefined) {
        const p = String(b.cleanPrompt).trim();
        if (p.length > 2000) throw haupt.httpError(400, 'Die Anweisung ist zu lang (höchstens 2000 Zeichen)');
        haupt.db.setSetting('dictCleanPrompt', p);
      }
      if (b.model !== undefined) { if (!/^(tiny|base|small|medium)$/.test(String(b.model))) throw haupt.httpError(400, 'Unbekanntes Modell'); await haupt.goose.configUpsert('LOCAL_WHISPER_MODEL', b.model); }
      if (b.language !== undefined) { if (!/^[a-z]{2}$/.test(String(b.language))) throw haupt.httpError(400, 'Ungültige Sprache'); await haupt.goose.configUpsert('LOCAL_WHISPER_LANGUAGE', b.language); }
      return haupt.json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/dictation/transcribe' && m === 'POST') {
      const b = await haupt.readBody(req, 8_000_000);
      const audio = String(b.audio || ''); if (!audio) throw haupt.httpError(400, 'Keine Aufnahme');
      const mime = String(b.mimeType || 'audio/wav'); if (!/^audio\/[\w.+-]+$/.test(mime)) throw haupt.httpError(400, 'Ungültiger Audiotyp');
      const lang = String((await haupt.goose.configRead('LOCAL_WHISPER_LANGUAGE').catch(() => null))?.value || 'de');
      const eng = haupt.db.getSetting('sttEngine') || 'auto'; let roh: string | null = null; let quelle = 'whisper';
      // Der noch offene Satz des vorigen Blocks, damit der Übergang zwischen zwei Aufnahmen sauber anschließt.
      const rest = String(b.rest || '').slice(0, 600);
      const rohBuf = Buffer.from(audio, 'base64');
      let wav: Buffer | null = mime === 'audio/wav' ? rohBuf : null;
      let still = false;
      if (wav) {
        // Stille am Anfang und Ende wegschneiden. Whisper erfindet auf stillen Abschnitten
        // Schlussformeln wie "Vielen Dank" oder "Amen", die niemand gesagt hat; ohne die
        // stillen Ränder sinkt die Wahrscheinlichkeit dafür deutlich.
        const sauber = entstille(wav!);
        wav = sauber;
        still = istStill(wav);
        if (still) wav = Buffer.alloc(0);
      }
      if (still) {
        // Im Block ist kein Ton. Dann wird gar nicht erst erkannt: was nicht da ist, kann auch
        // nicht erfunden werden. Der offene Satz geht unverändert zurück.
        return haupt.json(res, 200, { text: rest ? await bereinigeDiktat('', rest) : '', roh: '', quelle: 'still' });
      }
      // Ab hier mit dem beschnittenen WAV arbeiten, damit alle Anbieter denselben Ausschnitt hören.
      const klang = wav && wav.length ? wav : rohBuf;
      const klangTyp = wav && wav.length ? 'audio/wav' : mime;
      if (eng === 'eleven' && haupt.db.getSetting('ttsElevenKey') && Date.now() > elevenSperreBis) {
        try { roh = await elevenStt(klang, klangTyp, lang); quelle = 'elevenlabs'; }
        catch (e: any) {
          const meldung = String(e.message || e);
          console.warn('ElevenLabs Diktat:', meldung);
          // Aufgebrauchtes Guthaben kommt als 401 und ist kein Schlüsselproblem: dann lange Pause.
          if (/Guthaben aufgebraucht/.test(meldung)) {
            elevenSperreBis = Date.now() + 6 * 3600 * 1000;
            console.warn('ElevenLabs Diktat: Guthaben aufgebraucht, sechs Stunden lang nicht mehr gefragt. Es übernimmt Azure oder das lokale Whisper.');
          } else if (/401/.test(meldung)) {
            elevenSperreBis = Date.now() + 10 * 60 * 1000;
            console.warn('ElevenLabs Diktat: Schlüssel wird abgelehnt, zehn Minuten lang nicht mehr gefragt. Es übernimmt Azure oder das lokale Whisper.');
          }
        }
      }
      if (roh === null && ttsCfg().key && eng !== 'whisper' && wav && wav.length < 1_900_000) { // bis etwa 60 Sekunden, darüber nimmt das lokale Whisper
        try { roh = await azureStt(wav, sttLang(lang)); roh = halluzinationFiltern(roh, wav); quelle = 'azure'; } catch (e: any) { console.warn('Azure Diktat:', e.message); }
      }
      if (roh === null) {
        // Zweiter Rückfall: Groq. Es erkennt Deutsch fast so gut wie Azure und antwortet in unter einer Sekunde.
        try { roh = await groqStt(klang, klangTyp, lang); roh = halluzinationFiltern(roh, klang); quelle = 'groq'; }
        catch (e: any) { console.warn('Groq Diktat:', e.message); }
      }
      if (roh === null) {
        // Letzter Weg: lokales Whisper. Es ist deutlich schlechter als Azure und Groq, deshalb steht jeder Fall im Protokoll.
        const modell = String((await haupt.goose.configRead('LOCAL_WHISPER_MODEL').catch(() => null))?.value || '?');
        console.warn('Diktat: lokales Whisper als Rückfall (Modell ' + modell + '), Azure, ElevenLabs und Groq sind ausgefallen.');
        try {
          const r = await haupt.goose.request('_goose/unstable/dictation/transcribe', { audio: klang.toString('base64'), mimeType: klangTyp, provider: 'local' }, 45000);
          roh = halluzinationFiltern(String(r?.text || ''), klang); quelle = 'whisper';
        } catch (e: any) {
          // Ist im Goose keine Erkennung eingeschaltet, hängt der Aufruf bis zur Frist und endet leer.
          console.warn('Diktat: lokales Whisper antwortet nicht (' + String(e?.message || e).slice(0, 120) + ')');
          throw haupt.httpError(502, 'Die Spracherkennung war nicht erreichbar. Bitte noch einmal sprechen.');
        }
      }
      // Bleibt nach dem Filtern nichts übrig, war im Block nur Rauschen: dann keine Bereinigung
      // anstoßen, sondern den offenen Satz unverändert zurückgeben.
      if (!String(roh || '').trim()) return haupt.json(res, 200, { text: rest, roh: '', quelle });
      return haupt.json(res, 200, { text: await bereinigeDiktat(roh, rest), roh, quelle });
    }
    // ---- GitHub (gh) und Git Identität ----
    if (url.pathname === '/api/github' && m === 'GET') {
      const home = os.homedir(); const out: any = { gh: false, loggedIn: false, account: '', scopes: '', helperGh: false, name: '', email: '', login: haupt.ghLogin };
      const sh = async (c: string, a: string[]) => { try { return await haupt.run(c, a, home, 15000); } catch (e: any) { return 'ERR ' + e.message; } };
      const v = await sh('gh', ['--version']); out.gh = !v.startsWith('ERR');
      if (out.gh) {
        const st = await sh('gh', ['auth', 'status']);
        const acc = st.match(/account\s+(\S+)/); out.loggedIn = !!acc && !/not logged/i.test(st); out.account = acc?.[1] || '';
        out.scopes = (st.match(/Token scopes:\s*(.+)/)?.[1] || '').replace(/'/g, '');
        const h = await sh('git', ['config', '--global', '--get-all', 'credential.https://github.com.helper']); out.helperGh = /gh/.test(h) && !h.startsWith('ERR');
      }
      const n = await sh('git', ['config', '--global', '--get', 'user.name']); out.name = n.startsWith('ERR') ? '' : n;
      const e = await sh('git', ['config', '--global', '--get', 'user.email']); out.email = e.startsWith('ERR') ? '' : e;
      return haupt.json(res, 200, out);
    }
    if (url.pathname === '/api/github/login' && m === 'POST') {
      if (haupt.ghLogin.status === 'wait') return haupt.json(res, 200, { login: haupt.ghLogin });
      haupt.ghLogin = { status: 'wait', code: '', url: '', error: '' };
      const pr = spawn('gh', ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web', '--scopes', 'repo,workflow,read:org'], { cwd: os.homedir(), windowsHide: true, env: { ...process.env, GH_PROMPT_DISABLED: '' } });
      const onData = (d: Buffer) => { const t = d.toString(); const c = t.match(/one-time code:\s*([A-Z0-9]{4}-[A-Z0-9]{4})/i); if (c) haupt.ghLogin.code = c[1]; const u = t.match(/(https:\/\/github\.com\/login\/device)/); if (u) haupt.ghLogin.url = u[1]; if (/press enter/i.test(t)) try { pr.stdin.write('\n'); } catch { /* */ } };
      pr.stdout.on('data', onData); pr.stderr.on('data', onData);
      const kill = setTimeout(() => { try { pr.kill(); } catch { /* */ } }, 15 * 60 * 1000);
      pr.on('exit', (code) => { clearTimeout(kill); haupt.ghLogin.status = code === 0 ? 'done' : 'error'; if (code !== 0 && !haupt.ghLogin.error) haupt.ghLogin.error = 'gh wurde mit Code ' + code + ' beendet'; });
      pr.on('error', (e) => { haupt.ghLogin.status = 'error'; haupt.ghLogin.error = e.message; });
      for (let i = 0; i < 30 && !haupt.ghLogin.code && haupt.ghLogin.status === 'wait'; i++) await new Promise((r) => setTimeout(r, 300));
      return haupt.json(res, 200, { login: haupt.ghLogin });
    }
    if (url.pathname === '/api/github/setup-git' && m === 'POST') {
      await haupt.run('gh', ['auth', 'setup-git', '--hostname', 'github.com'], os.homedir(), 20000);
      return haupt.json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/github/identity' && m === 'PUT') {
      const b = await haupt.readBody(req); const name = String(b.name || '').trim(); const email = String(b.email || '').trim();
      if (!name || name.length > 100 || /[\r\n]/.test(name)) throw haupt.httpError(400, 'Ungültiger Name');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw haupt.httpError(400, 'Ungültige E Mail Adresse');
      await haupt.run('git', ['config', '--global', 'user.name', name], os.homedir()); await haupt.run('git', ['config', '--global', 'user.email', email], os.homedir());
      return haupt.json(res, 200, { ok: true });
    }
    // ---- Konten, Schlüssel, Katalog, Rollenbeschreibung ----
    if (url.pathname === '/api/llm/account' && m === 'PUT') {
      const b = await haupt.readBody(req); const env = String(b.keyEnv || ''); if (!ll.validEnvName(env)) throw haupt.httpError(400, 'Ungültiger Schlüsselname');
      const meta = haupt.llMeta(); const a = (meta.accounts ||= {})[env] ||= {};
      if (typeof b.label === 'string') a.label = b.label.trim().slice(0, 60) || undefined;
      if (typeof b.billing === 'string') haupt.applyBilling(a, b);
      if (typeof b.limitKind === 'string' && /^(je Modell|je Konto|unbekannt)$/.test(b.limitKind)) a.limitKind = b.limitKind;
      if (b.rpm !== undefined) { const n = Number(b.rpm); a.rpm = Number.isInteger(n) && n > 0 && n < 100000 ? n : undefined; }
      haupt.llSaveMeta(meta); return haupt.json(res, 200, await haupt.llView(false));
    }
    if (url.pathname === '/api/llm/usage' && m === 'GET') {
      const meta = haupt.llMeta(); const credits: Record<string, { since?: string } | undefined> = {};
      for (const [k, a] of Object.entries(meta.accounts || {})) credits[k] = a.credit;
      const uv = usage.usageView(haupt.llDir(), credits, haupt.preiseOf(meta));
      return haupt.json(res, 200, { ...uv, blocks: usage.computeBlocks(haupt.llDir(), meta, uv) });
    }
    if (url.pathname === '/api/llm/limits' && m === 'PUT') {
      const b = await haupt.readBody(req); const env = String(b.keyEnv || ''); if (!ll.validEnvName(env)) throw haupt.httpError(400, 'Ungültiger Schlüsselname');
      let list; try { list = lim.cleanLimits(b.limits); } catch (e: any) { throw haupt.httpError(400, e.message); }
      const meta = haupt.llMeta(); ((meta.accounts ||= {})[env] ||= {}).limits = list; haupt.llSaveMeta(meta); haupt.syncBlocks(); return haupt.json(res, 200, await haupt.llView(false));
    }
    if (url.pathname === '/api/llm/price' && m === 'PUT') {
      const b = await haupt.readBody(req); const env = String(b.keyEnv || ''); if (!ll.validEnvName(env)) throw haupt.httpError(400, 'Ungültiger Schlüsselname');
      let model = '', pin = 0, pout = 0, limit = 0;
      try {
        model = ll.preisModell(b.model); pin = ll.preisZahl(b.pin); pout = ll.preisZahl(b.pout);
        if (b.limit !== undefined && b.limit !== null && b.limit !== '') limit = Number(String(b.limit).trim()) === 0 ? 0 : ll.preisZahl(b.limit);
      } catch (e: any) { throw haupt.httpError(400, e.message); }
      const meta = haupt.llMeta(); ll.setPreis(meta, env, model, pin, pout);
      if (limit > 0) { const a = ((meta.accounts ||= {})[env] ||= {}); a.limits = lim.setCostLimit(a.limits || [], limit); }
      haupt.llSaveMeta(meta); haupt.syncBlocks(); return haupt.json(res, 200, await haupt.llView(false));
    }
    if (url.pathname === '/api/llm/limits/defaults' && m === 'POST') {
      const b = await haupt.readBody(req); const env = String(b.keyEnv || ''); const meta = haupt.llMeta(); const v: any = ll.configView(haupt.llDir(), meta); if (!v.ok) throw haupt.httpError(404, v.error);
      const acc = v.accounts.find((a: any) => a.keyEnv === env); if (!acc) throw haupt.httpError(404, 'Konto nicht gefunden');
      const a = ((meta.accounts ||= {})[env] ||= {}); const r = lim.addDefaults(acc.provider, a.limits || []); a.limits = r.limits; haupt.llSaveMeta(meta);
      return haupt.json(res, 200, { added: r.added, note: r.note, view: await haupt.llView(false) });
    }
    if (url.pathname === '/api/llm/limits/fetch' && m === 'POST') {
      const b = await haupt.readBody(req); const env = String(b.keyEnv || ''); const dir = haupt.llDir(); const meta = haupt.llMeta(); const v: any = ll.configView(dir, meta); if (!v.ok) throw haupt.httpError(404, v.error);
      const acc = v.accounts.find((a: any) => a.keyEnv === env); if (!acc) throw haupt.httpError(404, 'Konto nicht gefunden');
      let r: { live: lim.Live; found: any[] };
      try {
        if (acc.provider === 'openrouter') r = await lim.fetchOpenRouter(dir, env);
        else if (acc.provider === 'groq') {
          const used = v.roles.flatMap((x: any) => x.accesses).filter((x: any) => x.keyEnv === env).map((x: any) => String(x.model).replace(/^groq\//, ''));
          const cat: string[] = meta.catalog?.[env]?.models || [];
          const model = String(b.model || '') || used[0] || cat.find((x) => /llama-3\.3-70b-versatile/.test(x)) || cat.find((x) => /llama-3\.1-8b-instant/.test(x)) || cat.find((x) => !/whisper|tts|guard|orpheus/.test(x));
          if (!model) throw new Error('Kein Modell bekannt. Erst den Katalog dieses Kontos abrufen.');
          r = await lim.fetchGroq(dir, env, model);
        } else throw new Error('Für diesen Anbieter gibt es keinen Abruf. Nutze die Vorgaben oder trage die Werte selbst ein.');
      } catch (e: any) { throw haupt.httpError(502, e.name === 'TimeoutError' ? 'Zeitüberschreitung beim Anbieter' : e.message); }
      const a = ((meta.accounts ||= {})[env] ||= {}); a.limits = lim.mergeAuto(a.limits || [], r.found, acc.provider === 'openrouter'); a.live = r.live; haupt.llSaveMeta(meta);
      return haupt.json(res, 200, { found: r.found.length, view: await haupt.llView(false) });
    }
    if (url.pathname === '/api/llm/role' && (m === 'PUT' || m === 'DELETE')) {
      const b = await haupt.readBody(req); const name = String(b.name || ''); if (!ll.ROLE_RX.test(name)) throw haupt.httpError(400, 'Ungültiger Rollenname');
      const meta = haupt.llMeta(); const v: any = ll.configView(haupt.llDir(), meta); const inConfig = !!v.ok && v.roles.some((r: any) => r.name === name && !r.empty);
      if (m === 'DELETE') {
        if (inConfig) throw haupt.httpError(409, name + ' hat Zugänge in der Konfiguration. Entferne die Rolle über „Rolle entfernen“.');
        if (meta.roles) delete meta.roles[name]; if (meta.roleReq) delete meta.roleReq[name]; meta.newRoles = (meta.newRoles || []).filter((n) => n !== name);
        haupt.llSaveMeta(meta); return haupt.json(res, 200, await haupt.llView(false));
      }
      if (b.create) {
        if (inConfig || (meta.newRoles || []).includes(name)) throw haupt.httpError(409, 'Die Rolle ' + name + ' gibt es schon');
        meta.newRoles = [...(meta.newRoles || []), name];
      }
      if (typeof b.desc === 'string') (meta.roles ||= {})[name] = b.desc.trim().slice(0, 300);
      if (Array.isArray(b.req)) (meta.roleReq ||= {})[name] = [...new Set<string>(b.req.map(String).filter((x: string) => ll.REQ_KEYS.includes(x)))];
      haupt.llSaveMeta(meta); return haupt.json(res, 200, await haupt.llView(false));
    }
    // Auto. Zuweisen (Vorhaben Nr. 77): alle Rollen nach fester Regel mit dem passendsten Modell belegen.
    // Die Warnung davor zeigt die Oberfläche. Hier wird alles in einem Zug geprüft, angewendet und gespeichert.
    if (url.pathname === '/api/llm/auto-zuweisen' && m === 'POST') {
      if ([...haupt.live.values()].some((x: any) => x.prompting)) throw haupt.httpError(409, 'Ein Lauf ist aktiv. Der Neustart von LiteLLM würde ihn unterbrechen, bitte warten.');
      const dir = haupt.llDir(); const file = path.join(dir, 'litellm_config.yaml');
      if (!fs.existsSync(file)) throw haupt.httpError(404, 'litellm_config.yaml nicht gefunden');
      await Promise.race([haupt.ensureCatalogs(), new Promise((r) => setTimeout(r, 8000))]);
      const meta = haupt.llMeta(); const v: any = ll.configView(dir, meta); if (!v.ok) throw haupt.httpError(404, v.error);
      const or = await haupt.orMeta(false).catch(() => null);
      const envs = new Set(ll.envNames(dir));
      const liste = modelwahl.kandidaten(v, meta, or).filter((k) => envs.has(k.keyEnv));
      if (!liste.length) throw haupt.httpError(409, 'Keine Modelle verfügbar. Lege zuerst unter Modelle einen Zugang mit Schlüssel an.');
      const { ops, zugeteilt } = modelwahl.ops(liste, v.roles || []);
      if (!ops.length) return haupt.json(res, 200, { ok: true, zugeteilt, hinweis: 'Alle Rollen sind schon passend belegt.', view: await haupt.llView() });
      let neu: string;
      try { neu = ll.applyOps(fs.readFileSync(file, 'utf8'), ops, dir); } catch (e: any) { throw haupt.httpError(400, e.message); }
      const r = await ll.applyConfig(dir, neu);
      if (!r.ok) throw haupt.httpError(502, r.error || 'Die Zuweisung ließ sich nicht speichern.');
      rollen.resetCache();
      return haupt.json(res, 200, { ok: true, zugeteilt, view: await haupt.llView() });
    }
    // Prüft einen Schlüssel beim Anbieter, ohne ihn zu speichern. Der Wert verlässt nur diesen Prozess Richtung Anbieter.
    if (url.pathname === '/api/llm/key/test' && m === 'POST') {
      const b = await haupt.readBody(req); const provider = String(b.provider || 'anthropic'); const apiBase = String(b.apiBase || '').trim();
      if (!/^(groq|openrouter|gemini|nvidia_nim|anthropic|openai-kompatibel)$/.test(provider)) throw haupt.httpError(400, 'Unbekannter Anbieter');
      try { const n = await ll.testKey(provider, apiBase, String(b.value || '').trim()); return haupt.json(res, 200, { ok: true, count: n }); }
      catch (e: any) { throw haupt.httpError(400, 'Der Schlüssel wurde abgelehnt: ' + String(e.message || e)); }
    }
    if (url.pathname === '/api/llm/key' && m === 'POST') {
      const b = await haupt.readBody(req); const dir = haupt.llDir(); const env = String(b.keyEnv || '').trim();
      if (!ll.validEnvName(env)) throw haupt.httpError(400, 'Ungültiger Variablenname. Er muss in Großbuchstaben mit Unterstrichen stehen und KEY oder TOKEN enthalten, zum Beispiel GROQ_API_KEY_2.');
      if (ll.envNames(dir).includes(env)) throw haupt.httpError(409, env + ' gibt es schon. Zum Ändern den Knopf Ersetzen nutzen.');
      const provider = String(b.provider || ''); const apiBase = String(b.apiBase || '').trim();
      if (!/^(groq|openrouter|gemini|nvidia_nim|anthropic|openai-kompatibel)$/.test(provider)) throw haupt.httpError(400, 'Unbekannter Anbieter');
      if (provider === 'openai-kompatibel' && !/^https?:\/\/[^\s"']+$/.test(apiBase)) throw haupt.httpError(400, 'Für einen OpenAI kompatiblen Anbieter fehlt die Adresse');
      const r = await ll.applyEnv(dir, () => ll.setEnvVar(dir, env, String(b.value || '')));
      if (!r.ok) throw haupt.httpError(502, r.error!);
      const meta = haupt.llMeta(); const a = (meta.accounts ||= {})[env] ||= {};
      a.provider = provider === 'openai-kompatibel' ? 'host:' + new URL(apiBase).host : provider; a.apiBase = provider === 'openai-kompatibel' ? apiBase : undefined;
      if (b.label) a.label = String(b.label).trim().slice(0, 60); if (typeof b.billing === 'string') haupt.applyBilling(a, b); if (b.limitKind) a.limitKind = String(b.limitKind);
      haupt.llSaveMeta(meta);
      void haupt.ensureCatalogs(env);
      return haupt.json(res, 200, { ...r, view: await haupt.llView() });
    }
    if (url.pathname === '/api/llm/key' && m === 'PUT') {
      const b = await haupt.readBody(req); const dir = haupt.llDir(); const env = String(b.keyEnv || '');
      if (!ll.envNames(dir).includes(env)) throw haupt.httpError(404, 'Diese Variable steht nicht in der .env');
      const r = await ll.applyEnv(dir, () => ll.setEnvVar(dir, env, String(b.value || '')));
      if (!r.ok) throw haupt.httpError(502, r.error!);
      return haupt.json(res, 200, { ...r, view: await haupt.llView() });
    }
    if (url.pathname === '/api/llm/key' && m === 'DELETE') {
      const b = await haupt.readBody(req); const dir = haupt.llDir(); const env = String(b.keyEnv || '');
      const v: any = ll.configView(dir, haupt.llMeta()); const a = (v.accounts || []).find((x: any) => x.keyEnv === env);
      if (!a) throw haupt.httpError(404, 'Konto nicht gefunden');
      if (a.used) throw haupt.httpError(409, env + ' wird noch in der Konfiguration genutzt (' + [...a.roles, ...(a.legacyUses ? ['alte Einträge'] : [])].join(', ') + ').');
      const r = await ll.applyEnv(dir, () => ll.removeEnvVar(dir, env));
      if (!r.ok) throw haupt.httpError(502, r.error!);
      const meta = haupt.llMeta(); if (meta.accounts) delete meta.accounts[env]; if (meta.catalog) delete meta.catalog[env]; haupt.llSaveMeta(meta);
      return haupt.json(res, 200, { ...r, view: await haupt.llView() });
    }
    if (url.pathname === '/api/llm/catalog' && m === 'GET') {
      await Promise.race([haupt.ensureCatalogs(), new Promise((r) => setTimeout(r, 8000))]);
      const meta = haupt.llMeta(); const v: any = ll.configView(haupt.llDir(), meta); if (!v.ok) throw haupt.httpError(404, v.error);
      const or = await haupt.orMeta(false);
      const byNorm = new Map<string, ll.OrMeta & { id: string }>();
      for (const [id, om] of Object.entries(or?.models || {})) { const k = ll.normModel(id); const old = byNorm.get(k); if (!old || (id.endsWith(':free') && !old.id.endsWith(':free'))) byNorm.set(k, { ...om, id }); }
      const used = new Map<string, string[]>();
      for (const r of v.roles || []) for (const ac of r.accesses || []) used.set(ac.model + '|' + ac.keyEnv, [...(used.get(ac.model + '|' + ac.keyEnv) || []), r.name]);
      const out: any[] = [];
      for (const a of v.accounts) for (const id of meta.catalog?.[a.keyEnv]?.models || []) {
        const model = ll.litellmModelId(a.provider, id);
        const exact = a.provider === 'openrouter' ? or?.models[id] : undefined;
        const near = !exact ? byNorm.get(ll.normModel(id)) : undefined;
        const om = exact || near; const tags = ll.modelTags(id, om); const ov = ll.preisVon(meta, a.keyEnv, id);
        const priced = exact ? exact.pin > 0 || exact.pout > 0 : false;
        const zero = !!exact && !priced;
        const cls: ll.Billing = zero ? 'frei' : priced && a.billing === 'frei' ? 'bezahlt' : a.billing;
        const paid = cls === 'guthaben' || cls === 'bezahlt';
        out.push({ keyEnv: a.keyEnv, provider: a.provider, id, model, tags, cls, paid, free: cls === 'frei', surprise: priced && a.billing === 'frei', price: ov ? { pin: ov.pin, pout: ov.pout } : exact ? { pin: exact.pin * 1e6, pout: exact.pout * 1e6 } : null, name: om?.name || '', desc: om?.desc || '', created: om?.created || 0, expires: om?.expires || '', idx: om?.idx ?? null, source: ov ? 'eigen' : exact ? 'openrouter' : near ? 'ähnlich' : 'name', usedIn: used.get(model + '|' + a.keyEnv) || [], neu: !!meta.catalog?.[a.keyEnv]?.neu?.[id] });
      }
      // Abo Konten: eigene Einträge, die Wahl gilt je Rolle (Planer, Umsetzer, Prüfer) und läuft über Goose statt LiteLLM
      const zg = zugang.parse(haupt.db.getSetting('zugang')); const ver = await haupt.aboVerbunden(); const cop = ver.copilot ? await haupt.copilotModelle() : { ids: [] as string[], at: '', error: '' };
      const aboUsed = (id: string) => zugang.ROLLEN.filter((r) => zg[r.key] === id).map((r) => r.name);
      const aboEntry = (env: string, id: string, name: string, desc: string) => ({ keyEnv: env, provider: 'abo', id, model: id, tags: ll.modelTags(name, undefined), cls: 'abo', paid: false, free: false, surprise: false, price: null, name, desc, created: 0, expires: '', idx: null, source: 'name', usedIn: aboUsed(id), neu: false });
      const aboInfo: any[] = [];
      for (const a of zugang.ANGEBOTE) { const isC = a.provider === 'claude-code'; if (isC ? !ver.claude : !ver.gemini) continue; out.push(aboEntry(isC ? 'ABO:claude' : 'ABO:gemini', a.id, a.name.replace(/ \(ungetestet\)$/, ''), a.hinweis)); }
      const cids = haupt.copilotIds(cop.ids);
      for (const id of cids) out.push(aboEntry('ABO:copilot', 'copilot:' + id, id === 'auto' ? 'Auto (GitHub wählt das Modell)' : id, id === 'auto' ? 'Im Studentenplan ist laut GitHub nur die automatische Modellwahl möglich. Ungetestet: ob Goose den Namen auto annimmt. Es gelten 200 AI Credits im Monat, Verbrauch auf github.com/settings/copilot.' : 'Läuft über das Copilot Abo (Tarif Pro).'));
      if (ver.claude) aboInfo.push({ keyEnv: 'ABO:claude', label: 'Claude Abo', at: '', n: zugang.ANGEBOTE.filter((a) => a.provider === 'claude-code').length, error: '', fest: true, verbunden: true });
      if (ver.copilot) aboInfo.push({ keyEnv: 'ABO:copilot', label: 'GitHub Copilot (' + (haupt.copilotTarif() === 'student' ? 'Student' : 'Pro') + ')', at: cop.at, n: cids.length, error: cop.error, verbunden: true });
      if (ver.gemini) aboInfo.push({ keyEnv: 'ABO:gemini', label: 'Google Gemini Abo', at: '', n: zugang.ANGEBOTE.filter((a) => a.provider === 'gemini-cli').length, error: '', fest: true, verbunden: true });
      const favs = new Set(meta.favs || []);
      for (const o of out) o.fav = favs.has(o.model + '|' + o.keyEnv);
      return haupt.json(res, 200, { zugang: zg, models: out, orAt: or?.at || '', katalog: [...v.accounts.map((a: any) => { const c = meta.catalog?.[a.keyEnv]; return { keyEnv: a.keyEnv, label: a.label, at: c?.at || '', n: c?.models?.length || 0, error: c?.error || '', verbunden: !!ll.readEnvValue(haupt.llDir(), a.keyEnv) }; }), ...aboInfo], laedt: !!haupt.catRun });
    }
    if (url.pathname === '/api/llm/fav' && m === 'PUT') {
      const b = await haupt.readBody(req); const k = String(b.model || '') + '|' + String(b.keyEnv || ''); if (k.length < 5 || k.length > 300) throw haupt.httpError(400, 'Ungültiges Modell');
      const meta = haupt.llMeta(); const set = new Set(meta.favs || []); if (b.fav) set.add(k); else set.delete(k); meta.favs = [...set]; haupt.llSaveMeta(meta);
      return haupt.json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/llm/meta/refresh' && m === 'POST') { const or = await haupt.orMeta(true); return haupt.json(res, 200, { at: or?.at || '', count: Object.keys(or?.models || {}).length }); }
    if (url.pathname === '/api/llm/catalog/refresh' && m === 'POST') {
      const b = await haupt.readBody(req); const dir = haupt.llDir(); const meta = haupt.llMeta(); const v: any = ll.configView(dir, meta); if (!v.ok) throw haupt.httpError(404, v.error);
      const targets = b.keyEnv ? v.accounts.filter((a: any) => a.keyEnv === b.keyEnv) : v.accounts;
      if (!targets.length) throw haupt.httpError(404, 'Konto nicht gefunden');
      if (haupt.catRun) await haupt.catRun;
      await haupt.refreshCatalogs(targets);
      return haupt.json(res, 200, await haupt.llView(false));
    }
    if (url.pathname === '/api/litellm/reassign' && m === 'POST') {
      const b = await haupt.readBody(req);
      const dir = haupt.db.getSetting('litellmDir') || ll.defaultDir;
      if ([...haupt.live.values()].some((x: any) => x.prompting)) throw haupt.httpError(409, 'Ein Lauf ist aktiv. Der Neustart von LiteLLM würde ihn unterbrechen, bitte warten.');
      const file = path.join(dir, 'litellm_config.yaml');
      if (!fs.existsSync(file)) throw haupt.httpError(404, 'litellm_config.yaml nicht gefunden');
      let neu: string;
      try { neu = ll.reassign(fs.readFileSync(file, 'utf8'), String(b.role || ''), String(b.from || '')); } catch (e: any) { throw haupt.httpError(400, e.message); }
      const r = await ll.applyConfig(dir, neu);
      return haupt.json(res, r.ok ? 200 : 502, r.ok ? { ...r, view: ll.configView(dir) } : { error: r.error, ...r });
    }
    return WEITER;
}
