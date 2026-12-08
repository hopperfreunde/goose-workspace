// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import fs from 'node:fs';
import * as plan from '../plan.ts';
import * as fassungen from '../fassungen.ts';
import { selbstView, einspielPruefung, vertraeglichkeit, einspielGeplant, setGeplant, sammleEinspielen, uebernehmeInHauptzweig, starteAusserhalb } from '../einspielen.ts';
import * as gedaechtnis from '../gedaechtnis.ts';
import * as ideen from '../ideen.ts';
import { withWeg, wegOf } from '../laeufer/verlauf.ts';
import * as tor from '../tor.ts';
import * as werkbank from '../werkbank.ts';
import { runner } from '../laeufer/runner.ts';
import * as lernen from '../lernen.ts';
import { messungenView, worktreeOf } from '../laeufer/pruefen.ts';
import path from 'node:path';
import { RS, setStopLinie, linieWaehlen, stopZiel, lastTurnText } from '../laeufer/zustand.ts';
import * as planner from '../planner.ts';
import * as kontext from '../kontext.ts';
import * as aehnlich from '../aehnlich.ts';
import * as einschaetzerwache from '../einschaetzerwache.ts';
import * as kriterienwache from '../kriterienwache.ts';
import * as ablauf from '../ablauf.ts';
import * as ziel from '../ziel.ts';
import * as vorschau from '../vorschau.ts';
import * as groesseRoute from './groesse.ts';
import { routenWerkstatt } from './werkstatt.ts';
import { routenPruefstand } from './pruefstand.ts';
import type { Haupt } from '../main.ts';
import http from 'node:http';
import { WEITER } from './weiter.ts';
import * as verschieben from '../verschieben.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// Namen der beigelegten Dateien für Verlauf und Dokumentation. Der Inhalt selbst geht nur ans Modell,
// damit die Vorhabenbeschreibung nicht mit einem Log volläuft.
const anhangNamen = (raw: any) => (Array.isArray(raw) ? raw : []).map((a: any) => String(a?.name || '').replace(/[\r\n`]/g, ' ').trim()).filter(Boolean).slice(0, 6).join(', ');

export async function routenVorhaben(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
    // Vorhabenliste (Dateien unter plan/ im Projektordner). Regeln und Prüfungen in plan.ts.
    if (parts[1] === 'projects' && parts[2] && parts[3] === 'plan') {
      const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
      if (!fs.existsSync(p.folder)) throw haupt.httpError(409, 'Der Projektordner existiert nicht mehr');
      const bodyOf = async () => (m === 'GET' || m === 'DELETE' ? {} : await haupt.readBody(req, 600_000));
      try {
        const b: any = await bodyOf(); const pl = plan.loadPlan(p.folder); const selbst = await selbstView(p.folder); const gHinweis = gedaechtnis.hinweis(p.folder);
        let standAb: Record<string, { ok: number; von: number }> | null = null; const out = (code = 200, extra: any = {}) => { gedaechtnis.aktualisieren(p.folder, pl.items, ideen.list(p.folder).length); return haupt.json(res, code, { ...withWeg(plan.view(pl, p.folder)), abnahme: standAb ?? (standAb = tor.abnahmeStand(p.folder, pl)), lauf: runner.view(p.id), lern: lernen.treffsicherheit(lernen.read(p.folder)), summe: lernen.summe(lernen.read(p.folder)), messungen: messungenView(p.folder, pl), ideen: ideen.list(p.folder), selbst, gedaechtnis: gHinweis, exists: fs.existsSync(path.join(p.folder, 'plan', 'vorhaben.json')), ...extra }); };
        if (!parts[4] && m === 'GET') return out();
        // Abbrechen-Knopf: beendet den laufenden Einschaetzer-Aufruf dieses Projekts wirklich (LiteLLM-Call wird abgebrochen).
        // Ohne laufenden Aufruf gibt es nichts abzubrechen, dann 409 mit klarer Meldung.
        if (parts[4] === 'cancel' && !parts[5] && m === 'POST') {
          const ctl = haupt.planerLaufOffen(p.id);
          if (!ctl) throw haupt.httpError(409, 'Es läuft gerade keine Einschätzung für dieses Projekt, es gibt nichts abzubrechen.');
          ctl.abort();
          return out(200, { abgebrochen: true });
        }
        // Orchestrator: nächstes Vorhaben abfragen, Release übernehmen
        if (parts[4] === 'next' && !parts[5] && m === 'GET') return haupt.json(res, 200, { next: plan.nextItem(pl) });
        if (parts[4] === 'lauf' && !parts[5] && m === 'POST') {
          const a = String(b.action || '');
          const fresh = () => { const f = plan.loadPlan(p.folder); pl.items = f.items; pl.order = f.order; pl.next = f.next; return out(); }; // die Schleife speichert selbst, deshalb neu lesen
          if (a === 'start') {
            // Ein Start darf nie stumm bleiben: Läuft danach nichts, bekommt die Oberfläche den Grund statt einer wirkungslosen Antwort.
            if (RS(p.id).starting) throw haupt.httpError(409, 'Der Start läuft bereits, bitte kurz warten');
            await runner.start(p.id);
            const rr = RS(p.id);
            // Ohne laufendes Vorhaben und ohne Startvorgang hat der Klick nichts bewirkt: dann den Grund nennen, nie still 200 zurückgeben.
            if (!rr.cur && !rr.starting) throw haupt.httpError(409, rr.note || 'Es ließ sich kein Vorhaben starten. Prüfe die Vorhabenliste auf blockierte Vorhaben.');
            return fresh();
          }
          if (a === 'stop') { runner.stop(p.id, false); return fresh(); }
          if (a === 'stopnow') { runner.stop(p.id, true); return fresh(); }
          if (a === 'pruefen') { runner.recheck(p.id); return fresh(); }
          if (a === 'option') {
            if (typeof b.stopOnDev === 'boolean') haupt.db.setSetting('planStopOnDev', b.stopOnDev ? 'on' : 'off');
            if (b.steuerung === 'rezept' || b.steuerung === 'ablauf') haupt.db.setSetting('planSteuerung', b.steuerung);
            if (b.stopLinie && typeof b.stopLinie === 'object') {
              // Eine veraltete Linie (Ziel inzwischen erledigt oder verworfen) ist kein Fehler des Nutzers,
              // sondern fällt still auf «automatisch» zurück. Sonst wäre der Schalter im Projekt blockiert.
              setStopLinie(p.id, linieWaehlen(pl.items, b.stopLinie)); const rr = RS(p.id); if (rr.active) rr.stopNach = stopZiel(p.id); haupt.broadcast({ type: 'plan', projectId: p.id });
            }
            if (b.devFactor != null) { const f = Number(b.devFactor); if (!(f >= 1.1 && f <= 10)) throw haupt.httpError(400, 'Die Schwelle liegt zwischen 1,1 und 10'); haupt.db.setSetting('planDevFactor', String(f)); }
            return out();
          }
          throw haupt.httpError(400, 'Unbekannte Aktion');
        }
        if (parts[4] === 'release' && !parts[5] && m === 'POST') { const done = plan.releaseAll(pl); plan.savePlan(p.folder, pl); return out(200, { abgenommen: done }); }
        // In ein anderes Projekt verschieben (Rechtsklick in der offenen Liste, wenn ein Eintrag im falschen Projekt landete).
        // Die Liste gehört dem Projekt; Verschieben heißt austragen und drüben mit neuer Nummer eintragen, siehe verschieben.ts.
        if (parts[4] === 'verschieben' && !parts[5] && m === 'POST') {
          const z = haupt.db.project(String(b.ziel || ''));
          if (!z) throw haupt.httpError(404, 'Das Zielprojekt gibt es nicht mehr');
          const r = verschieben.verschiebe(p, z, b.ids ?? (b.id ? [b.id] : []));
          haupt.einschaetzerLog(p.folder, 'Verschoben nach «' + z.name + '»: ' + r.verschoben.map((x: any) => x.alt + ' wird ' + x.neu).join(', '));
          const frisch = plan.loadPlan(p.folder); pl.items = frisch.items; pl.order = frisch.order; pl.next = frisch.next; // Quellliste neu einlesen
          gedaechtnis.aktualisieren(z.folder, plan.loadPlan(z.folder).items, ideen.list(z.folder).length);
          haupt.broadcast({ type: 'plan', projectId: z.id });
          return out(200, { verschoben: r.verschoben, verbund: r.verbund, projekt: { id: z.id, name: z.name } });
        }
        // Tags für ältere Vorhaben nachtragen: eine kleine Anfrage an den Einschätzer, höchstens 60 Vorhaben je Durchgang
        if (parts[4] === 'tags' && !parts[5] && m === 'POST') {
          const ohne = pl.items.filter((i) => !i.gruppe && !(i.tags || []).length && i.status !== 'verworfen').slice(0, 60);
          if (!ohne.length) return out(200, { gesetzt: 0 });
          const cx = await haupt.plannerContext(); const ri = haupt.einschaetzerRolle(cx.roles); if (!ri) throw haupt.httpError(409, 'Für den Einschätzer ist weder rolle-einschaetzer noch rolle-planer in LiteLLM belegt.');
          const msgs = [
            { role: 'system', content: 'Du vergibst Tags für Vorhaben eines Softwareprojekts. Tag Liste: ' + plan.TAG_LISTE.join(', ') + '. Je Vorhaben ein bis drei Tags, bevorzugt aus der Liste; passt keiner, nimm Sonstiges. Antworte ausschließlich mit einem JSON Objekt der Form {"tags":{"v-1":["UI"],"v-2":["Server","Daten"]}}.' },
            { role: 'user', content: ohne.map((i) => i.id + ' | ' + i.titel + ' | ' + (i.bereich || '')).join('\n') },
          ];
          let raw: any; const reply = await haupt.plannerChat(cx.key, ri.name, msgs, true);
          try { raw = planner.extractJson(reply); } catch (e: any) { throw haupt.httpError(502, 'Der Einschätzer lieferte kein auswertbares JSON: ' + e.message); }
          let n = 0; for (const i of ohne) { const t = planner.cleanTags(raw?.tags?.[i.id]); if (t.length) { i.tags = t; n++; } }
          plan.savePlan(p.folder, pl); return out(200, { gesetzt: n });
        }
        if (parts[4] === 'evaluate' && !parts[5] && m === 'POST') {
          const text = String(b.text ?? '').trim(); if (!text) throw haupt.httpError(400, 'Bitte beschreibe, was du haben möchtest');
          if (text.length > 8000) throw haupt.httpError(413, 'Die Beschreibung ist zu lang (höchstens 8000 Zeichen)');
          // Angehängte Dateien kommen erst nach dieser Grenze dazu: das Textfeld bleibt bei 8000 Zeichen,
          // die Beilagen reist der Server als eigenen Text mit (gekürzt, siehe anhaengeZuText).
          // Falsches Projekt: Nennt die Beschreibung ein anderes Projekt, gehört das Vorhaben dorthin. Sonst arbeitet
          // der Lauf später im fremden Programm, findet die Stelle nicht und erfindet sie (Nr. 5: Stopplinie in Tamagotchi,
          // angelegt in Goose Workspace). Das kostet keinen Modellaufruf, die Prüfung ist reine Wortrechnung. Sie sperrt
          // nichts: Ein Filter, der ein Vorhaben abweist, wäre schlimmer als der Fehler. Der Hinweis steht über der
          // Einschätzung, und der Lauf prüft am Ordner noch einmal nach (siehe runner.ts).
          const fremd = einschaetzerwache.anderesProjekt(text, p.name, haupt.db.projects());
          const fremdHinweis = fremd
            ? 'Achtung: Die Beschreibung nennt das Projekt «' + fremd + '», angelegt wird das Vorhaben aber in «' + p.name + '». Jedes Vorhaben läuft im Programm seines eigenen Projekts – hier würde der Lauf im falschen Code suchen. Lege es in «' + fremd + '» an, wenn es dorthin gehört.'
            : '';
          if (fremd) haupt.einschaetzerLog(p.folder, 'Beschreibung nennt das fremde Projekt ' + fremd + ': Hinweis an den Nutzer');
          const anhang = haupt.anhaengeZuText(b.anhaenge);
          const cx = await haupt.plannerContext(); const ri = haupt.einschaetzerRolle(cx.roles); if (!ri) throw haupt.httpError(409, 'Für den Einschätzer ist weder rolle-einschaetzer noch rolle-planer in LiteLLM belegt. Belege eine davon im Reiter Rollen.'); const role = ri.name;
          const zuId = plan.cleanZu(pl, b.zu); const zuIt = zuId ? pl.items.find((x) => x.id === zuId)! : null;
          const verlauf = await haupt.chatVerlauf(b.chat, p.id, text);
          haupt.einschaetzerLog(p.folder, 'Einschätzen: ' + verlauf.n + ' Nachrichten aus Chat ' + String(b.chat || '-') + ' (' + verlauf.text.length + ' Zeichen), neue Beschreibung ' + text.length + ' Zeichen' + (anhang ? ', mit ' + anhangNamen(b.anhaenge) : '') + (zuIt ? ', Nachbesserung zu ' + zuIt.id : ''));
          const ms = lernen.read(p.folder);
          const kode = await kontext.fuerEinschaetzer(p.folder, text);
          haupt.einschaetzerLog(p.folder, 'Code Kontext fuer den Einschaetzer: ' + kode.length + ' Zeichen');
          // Ohne Code im Projektordner darf die Einschätzung keine Stelle behaupten. Sie wird trotzdem angelegt,
          // aber mit leerer, ehrlicher Sondierung und einem Hinweis, damit niemand erfundene Dateien für Befunde hält.
          const ohneCode = !kontext.hatCode(kode);
          if (ohneCode) haupt.einschaetzerLog(p.folder, 'Kein Programmcode im Projektordner: Sondierung wird nicht behauptet');
          // Der Einschätzer soll den Widerspruch selbst ansprechen, statt ihn zu übergehen: sonst beschreibt er eine
          // Stelle in einem Programm, das hier gar nicht liegt. Der Hinweis steht als Programmzeile vor der Beschreibung.
          const beschreibung = (fremd ? 'HINWEIS DES PROGRAMMS: Diese Beschreibung nennt das Projekt «' + fremd + '», angelegt wird sie in «' + p.name + '». Sprich das im Feld hinweis an und nimm keine Stelle im Code von «' + p.name + '» an, wenn die Beschreibung dort nicht passt.\n\n' : '')
            + (anhang ? text + '\n\n' + anhang : text);
          const msgs = planner.buildMessages(beschreibung, pl.items, cx.roles.filter((r) => r.name !== 'rolle-einschaetzer'), p.name, zuIt ? { id: zuIt.id, titel: zuIt.titel, doc: plan.readDoc(p.folder, zuIt.id) } : undefined, lernen.rueckmeldung(ms), pl.pakete, verlauf.text, kode);
          const raw: any = await haupt.mitPlanerLauf(p.id, req, res, (ctl) => haupt.plannerJson(cx.key, role, msgs, ctl));
          // Aufbereiten eines Entwurfs: prüfen, rechnen, Ähnlichkeit ergänzen. Wird auch für den zweiten Durchgang gebraucht.
          const aufbereiten = (roh: any) => {
            const n = planner.normalizeDrafts(roh, cx.roles, pl.items, cx.price, role + ' (' + ri.model + ')');
            for (const d of n.drafts) {
              d.schaetzung.kosten = lernen.weiteSpanne(lernen.kalibriere(d.schaetzung.kosten, d.art, lernen.faktoren(ms, wegOf(d))));
              // Zwei Netze: das Modell nennt aehnlich_zu, die Wortrechnung ergaenzt, was es uebersieht
              const nah = aehnlich.finde(d.titel + ' ' + d.beschreibung, pl.items);
              d.aehnlich = [...new Set([...d.aehnlich, ...nah.map((x) => x.id)])].filter((id) => id !== zuIt?.id);
            }
            return n;
          };
          try {
            let n = aufbereiten(raw); let wache = kriterienwache.maengel(n.drafts);
            // Die Wache: Beschreibt ein Abnahmekriterium Technik statt Erlebnis, geht der Entwurf einmal zurück an den
            // Einschätzer. Nur so bleibt das Kriterium am Gerät prüfbar; ein Test beweist das Bild auf dem Tablet nicht.
            if (wache.length) {
              haupt.einschaetzerLog(p.folder, 'Wache: ' + wache.length + ' technische Abnahmekriterien (' + wache.slice(0, 6).map((m) => m.k + ' ' + m.wort).join(', ') + '), Nachfrage an den Einschätzer');
              const nachfrage = [...msgs, { role: 'assistant', content: JSON.stringify(raw).slice(0, 12000) }, { role: 'user', content: kriterienwache.zusatz(wache) }];
              try {
                const roh2 = await haupt.mitPlanerLauf(p.id, req, res, (ctl) => haupt.plannerJson(cx.key, role, nachfrage, ctl));
                const n2 = aufbereiten(roh2); const rest = kriterienwache.maengel(n2.drafts);
                if (n2.drafts.length && rest.length < wache.length) { n = n2; wache = rest; haupt.einschaetzerLog(p.folder, 'Wache: umgeschrieben, noch ' + rest.length + ' offen'); }
                else haupt.einschaetzerLog(p.folder, 'Wache: zweiter Entwurf nicht besser (' + rest.length + ' offen), der erste bleibt');
              }
              catch (e: any) {
                // «Jetzt unterbrechen» bleibt ein Abbruch und wird nicht zu einem Entwurf erklärt
                if (e?.status === 499) throw e;
                haupt.einschaetzerLog(p.folder, 'Wache: Nachfrage fehlgeschlagen (' + String(e?.message || e).slice(0, 160) + '), der erste Entwurf bleibt');
              }
            }
            const wacheHinweis = wache.length
              ? 'Noch technisch formuliert: ' + [...new Set(wache.map((m) => m.k))].slice(0, 4).join(', ') + '. Formuliere diese Punkte als Handlung und Beobachtung am Gerät, sonst ist das Vorhaben nicht abnehmbar.'
              : '';
            const ohneCodeHinweis = ohneCode ? 'Achtung: Im Projektordner liegt kein Programmcode. Die Einschätzung ist ungeprüft, die Sondierung bleibt leer; trage zuerst den Ordner mit dem Programm im Projekt ein.' : '';
            const drafts = ohneCode ? n.drafts.map((d) => einschaetzerwache.entwurfOhneCode(d)) : n.drafts;
            return haupt.json(res, 200, { drafts, fremdHinweis, hinweis: [fremdHinweis, wacheHinweis, ohneCodeHinweis, n.hinweis].filter(Boolean).join(' '), planer: { rolle: role, modell: ri.model } });
          }
          catch (e: any) { throw haupt.httpError(502, e.message); }
        }
        if (parts[4] === 'accept' && !parts[5] && m === 'POST') {
          const entries = Array.isArray(b.entries) ? b.entries : []; if (!entries.length || entries.length > 200) throw haupt.httpError(400, 'Es werden 1 bis 200 Einträge übernommen');
          const cx = await haupt.plannerContext();
          const raw = { eintraege: entries.map((e: any) => ({ art: e?.art, titel: e?.titel, beschreibung: e?.beschreibung, bereich: e?.bereich, schwere: e?.schwere, machbarkeit: e?.schaetzung?.machbarkeit, rueckmeldung: e?.schaetzung?.rueckmeldung,
            schritte: (e?.schaetzung?.schritte || []).map((s: any) => ({ titel: s?.titel, rolle: s?.rolle, tokens_ein: s?.ein, tokens_aus: s?.aus })), problemrisiko: e?.schaetzung?.problemrisiko, gruppe: e?.gruppe, teil: e?.teil, gruppeKurz: e?.gruppeKurz, leitziel: e?.leitziel, happy: e?.slice?.happy, schichten: e?.slice?.schichten, nogos: e?.slice?.nogos, abhaengig_von: e?.abhaengig, abhaengig_von_neu: e?.abhaengigNeu, tags: e?.tags, paket: e?.paket })) };
          const n = planner.normalizeDrafts(raw, cx.roles, pl.items, cx.price, String(entries[0]?.schaetzung?.planer || 'Planer').slice(0, 200), 200);
          const lm = lernen.read(p.folder); for (const d of n.drafts) d.schaetzung.kosten = lernen.weiteSpanne(lernen.kalibriere(d.schaetzung.kosten, d.art, lernen.faktoren(lm, wegOf(d))));
          const ids = plan.acceptDrafts(p.folder, pl, n.drafts, { zu: b.zu, chat: b.chat }); plan.savePlan(p.folder, pl); return out(201, { created: ids });
        }
        // Einen einzelnen Vorschlag mit dem Einschätzer besprechen. Die anderen Vorschläge bleiben unberührt.
        if (parts[4] === 'drafts' && parts[5] === 'discuss' && !parts[6] && m === 'POST') {
          const d = b.draft;
          if (!d || typeof d !== 'object' || !String(d.titel ?? '').trim()) throw haupt.httpError(400, 'Kein Vorschlag zum Besprechen');
          const text = String(b.text ?? '').trim();
          if (!text) throw haupt.httpError(400, 'Bitte schreibe etwas');
          if (text.length > 6000) throw haupt.httpError(413, 'Der Text ist zu lang (höchstens 6000 Zeichen)');
          const anhang = haupt.anhaengeZuText(b.anhaenge);
          const cx = await haupt.plannerContext(); const ri = haupt.einschaetzerRolle(cx.roles);
          if (!ri) throw haupt.httpError(409, 'Für den Einschätzer ist weder rolle-einschaetzer noch rolle-planer in LiteLLM belegt. Belege eine davon im Reiter Rollen.');
          const role = ri.name; const art = d.art === 'fehler' ? 'fehler' : 'feature';
          const pseudo: any = { id: 'v-0', titel: String(d.titel).slice(0, 200), art, status: 'offen', schaetzung: d.schaetzung };
          const talk = Array.isArray(d?.schaetzung?.diskussion) ? d.schaetzung.diskussion : [];
          const msgs = planner.buildDiscussMessages(pseudo, String(d.beschreibung ?? ''), talk, anhang ? text + '\n\n' + anhang : text, cx.roles.filter((r) => r.name !== 'rolle-einschaetzer'), p.name, false);
          const raw: any = await haupt.mitPlanerLauf(p.id, req, res, (ctl) => haupt.plannerJson(cx.key, role, msgs, ctl));
          const antwort = planner.answerOf(raw) || '(keine Antwort)';
          const ne = planner.reassess(d.schaetzung, raw, cx.roles, cx.price, role + ' (' + ri.model + ')');
          if (ne) { ne.kosten = lernen.weiteSpanne(lernen.kalibriere(ne.kosten, art, lernen.faktoren(lernen.read(p.folder), wegOf({ schaetzung: ne })))); (ne as any).diskussion = [...talk, { wer: 'du', text }, { wer: 'planer', text: antwort }].slice(-24); }
          haupt.einschaetzerLog(p.folder, 'Gespräch am Vorschlag «' + String(d.titel).slice(0, 80) + '»: ' + text.length + ' Zeichen' + (anhang ? ', mit ' + anhangNamen(b.anhaenge) : '') + (ne ? ', Einschätzung neu' : ', Einschätzung unverändert'));
          return haupt.json(res, 200, { antwort, geaendert: !!ne, schaetzung: ne || null });
        }
        // Wo liegt der Code für die Vorhaben dieses Projekts? Reine Auskunft, verändert nichts.
        if (parts[4] === 'ziele' && !parts[5] && m === 'GET') {
          const eng = await ablauf.exec('git', ['-c', 'core.quotepath=off', 'ls-files', '--', 'server', 'web/src', 'tools'], p.folder, 20000, {});
          let anzahl = ziel.zaehle(eng.out);
          if (!anzahl) { const weit = await ablauf.exec('git', ['-c', 'core.quotepath=off', 'ls-files'], p.folder, 20000, {}); anzahl = ziel.zaehle(weit.out, false); }
          const k = ziel.kandidaten(haupt.db.projects(), p.id);
          return haupt.json(res, 200, { eigener: { dateien: anzahl, kopie: ziel.istWebuiKopie(p.folder) }, kandidaten: k.map((x) => ({ ...x, warum: ziel.warum(x), passt: ziel.passt(pl.items.map((i: plan.Item) => i.titel + ' ' + (plan.readDoc(p.folder, i.id) || '')).join('\n'), x) })) });
        }
        // Versionsverlauf der laufenden Installation: aktueller Stand und alle gesicherten Stände (neueste zuerst)
        if (parts[4] === 'staende' && !parts[5] && m === 'GET') {
          if (!selbst) throw haupt.httpError(409, 'Dieses Projekt ist kein Entwicklungsstand der Weboberfläche');
          const lies = (f: string) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
          const rf = path.join(haupt.ROOT, '.rueckfall'); let namen: string[] = []; try { namen = fs.readdirSync(rf).filter((n) => /^[0-9TZ-]+$/.test(n)).sort().reverse(); } catch { /* */ }
          return haupt.json(res, 200, { aktuell: lies(path.join(haupt.ROOT, 'stand.json')), staende: namen.map((n) => ({ name: n, ...(lies(path.join(rf, n, 'meta.json')) || { art: 'einspielen', erstellt: null }), stand: lies(path.join(rf, n, 'stand.json')) })) });
        }
        // Vorabpruefung: darf aus diesem Chat heraus eingespielt werden? Es wird nichts veraendert.
        // Selbstumbau: geprüften Stand dieses Projekts in die laufende Installation einspielen (oder den letzten Stand zurückholen)
        if (parts[4] === 'einspielen' && parts[5] === 'pruefen' && !parts[6] && m === 'GET') {
          return haupt.json(res, 200, await einspielPruefung(p));
        }
        // Doppelungen in der offenen Liste: Paare, die sich stark aehneln. Reine Auskunft, veraendert nichts.
        if (parts[4] === 'doppelt' && !parts[5] && m === 'GET') { return haupt.json(res, 200, { paare: aehnlich.paare(pl.items) }); }
        // Vertraeglichkeit der vorgemerkten Vorhaben: passen ihre Zweige zusammen konfliktfrei in den Hauptzweig?
        if (parts[4] === 'vertraeglich' && !parts[5] && m === 'GET') { return haupt.json(res, 200, await vertraeglichkeit(p.folder, pl)); }
        // Zusammenfuehren ohne Einspielen: die vorgemerkten Zweige in den Hauptzweig, sonst nichts. Fuer ein Projekt,
        // das nicht die Weboberflaeche selbst ist, ist das der letzte Schritt; danach warten die Vorhaben auf «Passt».
        if (parts[4] === 'uebernehmen' && !parts[5] && m === 'POST') {
          if (!plan.vorgemerkt(pl).length) throw haupt.httpError(409, 'Es ist nichts für den Hauptzweig vorgemerkt');
          if (runner.view(p.id)?.cur) throw haupt.httpError(409, 'Es läuft noch ein Vorhaben. Halte es an oder warte, bis es fertig ist.');
          const vt = await vertraeglichkeit(p.folder, pl);
          if (!vt.ok) throw haupt.httpError(409, 'Die vorgemerkten Zweige passen nicht zusammen: ' + vt.gruende.join(' '));
          const gemacht = await uebernehmeInHauptzweig(p.folder, pl);
          const frisch = plan.loadPlan(p.folder); pl.items = frisch.items; pl.order = frisch.order; pl.next = frisch.next;
          return out(200, { uebernommen: gemacht });
        }
        if (parts[4] === 'einspielen' && !parts[5] && m === 'POST') {
          // Als Allererstes und ohne Wartepunkt davor: ein zweiter Klick im selben Augenblick scheitert hier.
          let letzteEnde: any = null; try { letzteEnde = JSON.parse(fs.readFileSync(path.join(haupt.ROOT, '.runtime', 'einspielen.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { /* noch nie */ }
          if (fs.existsSync(path.join(haupt.ROOT, '.runtime', 'einspielen.lock')) || einspielGeplant(letzteEnde)) throw haupt.httpError(409, 'Es wird schon eingespielt. Bitte warten, die App startet gleich neu.');
          setGeplant({ at: Date.now(), bis: Date.now() + (Math.max(0, Math.min(600, Number(b.warten) || 0)) + 300) * 1000 });
          let behalten = false;
          try {
          const zurueck = b.rueckfall === true; const stName = String(b.name || '');
          // Einen neuen Stand gibt es nur nach bestandener Vorabpruefung; ein Rueckfall wird eigens geprueft.
          if (zurueck) {
            if (!selbst) throw haupt.httpError(409, 'Dieses Projekt ist kein Entwicklungsstand der Weboberfläche');
            if (!/^[0-9TZ-]+$/.test(stName) || !fs.existsSync(path.join(haupt.ROOT, '.rueckfall', stName, 'server'))) throw haupt.httpError(400, 'Bitte einen Stand aus dem Versionsverlauf wählen');
            if (selbst.laeuft) throw haupt.httpError(409, 'Es wird gerade eingespielt');
          } else {
            const pr = await einspielPruefung(p, true);
            if (!pr.darf) throw haupt.httpError(409, 'Es darf nicht eingespielt werden: ' + pr.gruende.join(' '));
            // Vorgemerkte Vorhaben zuerst pruefen und in den Hauptzweig zusammenfuehren; erst danach wandern die Dateien.
            const vt = plan.vorgemerkt(pl).length ? await vertraeglichkeit(p.folder, pl) : { ok: true, gruende: [] as string[] };
            if (!vt.ok) throw haupt.httpError(409, 'Es darf nicht eingespielt werden: ' + vt.gruende.join(' '));
            await sammleEinspielen(p.folder, pl);
          }
          // Aus dem Chat heraus wird immer zeitversetzt eingespielt: der Helfer wartet, startet den Einspieler,
          // wacht ueber den Neustart und holt den alten Stand zurueck, wenn die App nicht wieder hochkommt.
          // Ohne Wartezeit waere der Chat mitten im Satz abgerissen und niemand wuerde den Neustart bemerken.
          const warten = Math.max(0, Math.min(600, Number(b.warten) || 0));
          // Wer gerade arbeitet, wird vom Neustart unterbrochen. Diese Chats werden angehalten (und nach dem Neustart
          // wieder angestossen, ausser der Aufrufer will es nicht): siehe haltAnFuerEinspielen.
          const halt = !zurueck ? await haupt.haltAnFuerEinspielen({ anstupsen: b.anstupsen !== false, auchLaeufe: true }) : { haengt: [] as string[] };
          const haengt = halt.haengt;
          const helfer = path.join(haupt.ROOT, 'tools', 'einspielen-spaeter.mjs');
          const args = !zurueck && fs.existsSync(helfer)
            ? [helfer, p.folder, String(Math.round(warten > 0 ? warten : 20)), ...(haengt.length ? ['--ohne', haengt.join(',')] : []), '--angehalten']
            : [path.join(haupt.ROOT, 'tools', 'einspielen.mjs'), ...(zurueck ? ['--rueckfall', stName] : [p.folder])];
          starteAusserhalb(args);
          behalten = true;
          return out(202, { gestartet: true, warten });
          } finally { if (!behalten) setGeplant(null); }
        }
        // Projektgedächtnis: Entscheidung festhalten (aus einer Chatantwort)
        if (parts[4] === 'entscheidung' && !parts[5] && m === 'POST') { const ch = b.chat ? haupt.db.chat(String(b.chat)) : null; gedaechtnis.entscheidung(p.folder, String(b.text ?? ''), ch ? 'Chat «' + ch.title + '»' : 'Oberfläche'); return out(201, { ok: true }); }
        // Ideenablage: ohne Planer, ohne Tokens, auch während eines Laufs
        if (parts[4] === 'ideen' && !parts[5] && m === 'POST') { const it = ideen.add(p.folder, b); return out(201, { created: it.id }); }
        if (parts[4] === 'ideen' && parts[5] && !parts[6] && m === 'DELETE') { if (!ideen.remove(p.folder, parts[5])) throw haupt.httpError(404, 'Idee nicht gefunden'); return out(); }
        // Direktvorhaben: Änderung aus einem Chat, nicht eingeschätzt; steht sofort in der Abnahme und ist für den Hauptzweig vorgemerkt
        if (parts[4] === 'direkt' && !parts[5] && m === 'POST') {
          const ch = b.chat ? haupt.db.chat(String(b.chat)) : null; let zweig: string | null = null;
          const wt = /\.wt[\\/]chat-([\w-]+)[\\/]?$/.exec(String(b.ordner ?? ch?.folder ?? ''));
          if (wt) zweig = 'chat/' + wt[1]; else if (typeof b.zweig === 'string' && /^chat\/[\w-]{1,40}$/.test(b.zweig)) zweig = b.zweig;
          if (zweig) { try { await haupt.git(p.folder, ['rev-parse', '--verify', '--quiet', zweig]); } catch { zweig = null; } }
          const it = plan.createDirekt(p.folder, pl, { ...b, chat: ch ? ch.id : b.chat }, { zweig, chatTitel: ch ? ch.title : '' }); plan.savePlan(p.folder, pl);
          return out(201, { created: it.id, zweig, eingespielt: !!it.eingespielt });
        }
        // Größenwächter: Übersicht für Dashboard und Vorhabenliste, Kürzen nur nach Bestätigung als Vorhaben
        if (parts[4] === 'groesse' && !parts[5] && m === 'GET') return haupt.json(res, 200, groesseRoute.uebersicht(p.folder, pl, url.searchParams.has('frisch')));
        if (parts[4] === 'groesse' && parts[5] === 'kuerzen' && !parts[6] && m === 'POST') { const r = groesseRoute.kuerzenAnlegen(p.folder, pl, b.datei); if (r.neu) plan.savePlan(p.folder, pl); return out(r.neu ? 201 : 200, { created: r.id, neu: r.neu }); }
        if (parts[4] === 'items' && !parts[5] && m === 'POST') { const it = plan.createItem(p.folder, pl, b); plan.savePlan(p.folder, pl); return out(201, { created: it.id }); }
        // Arbeitspakete: anlegen (mit Vorhaben), zuordnen, umbenennen, auflösen, einreihen (optional mit Stopplinie am Paketende)
        if (parts[4] === 'pakete' && !parts[5] && m === 'POST') { const k = plan.createPaket(pl, b.name, b.ids); plan.savePlan(p.folder, pl); return out(201, { created: k.id }); }
        if (parts[4] === 'pakete' && parts[5] === 'zuordnen' && m === 'POST') { plan.setPaket(pl, b.paket ? String(b.paket) : null, Array.isArray(b.ids) ? b.ids.map(String) : []); plan.savePlan(p.folder, pl); return out(); }
        if (parts[4] === 'pakete' && parts[5] && !parts[6] && m === 'PATCH') { plan.renamePaket(pl, parts[5], b.name); plan.savePlan(p.folder, pl); return out(); }
        if (parts[4] === 'pakete' && parts[5] && !parts[6] && m === 'DELETE') { plan.deletePaket(pl, parts[5]); plan.savePlan(p.folder, pl); return out(); }
        if (parts[4] === 'pakete' && parts[5] && parts[6] === 'einreihen' && m === 'POST') {
          const r = plan.paketEinreihen(pl, parts[5]); plan.savePlan(p.folder, pl);
          if (b.stopp) setStopLinie(p.id, { an: true, nach: r.letzte });
          return out(200, { ids: r.ids, letzte: r.letzte });
        }
        if (parts[4] === 'order' && !parts[5] && m === 'POST') { plan.reorder(pl, Array.isArray(b.order) ? b.order.map(String) : [], b.niedrig); plan.savePlan(p.folder, pl); return out(); }
        if (parts[4] === 'items' && parts[5] && (parts[6] === 'discuss' || parts[6] === 'change') && !parts[7] && m === 'POST') {
          // Gespräch mit dem Planer über ein Vorhaben (discuss) oder nachträgliche Änderung mit neuer Einschätzung (change)
          const it = pl.items.find((x) => x.id === parts[5]); if (!it) throw haupt.httpError(404, 'Vorhaben nicht gefunden');
          const text = String(b.text ?? '').trim(); if (!text) throw haupt.httpError(400, 'Bitte schreibe etwas');
          if (text.length > 6000) throw haupt.httpError(413, 'Der Text ist zu lang (höchstens 6000 Zeichen)');
          const anhang = haupt.anhaengeZuText(b.anhaenge); const namen = anhangNamen(b.anhaenge);
          const aend = parts[6] === 'change'; if (aend) plan.assertChangeable(it);
          const cx = await haupt.plannerContext(); const ri = haupt.einschaetzerRolle(cx.roles); if (!ri) throw haupt.httpError(409, 'Für den Einschätzer ist weder rolle-einschaetzer noch rolle-planer in LiteLLM belegt. Belege eine davon im Reiter Rollen.'); const role = ri.name;
          const talk = Array.isArray(it.schaetzung?.diskussion) ? it.schaetzung.diskussion : [];
          const msgs = planner.buildDiscussMessages(it, plan.readDoc(p.folder, it.id), talk, anhang ? text + '\n\n' + anhang : text, cx.roles.filter((r) => r.name !== 'rolle-einschaetzer'), p.name, aend);
          const raw: any = await haupt.mitPlanerLauf(p.id, req, res, (ctl) => haupt.plannerJson(cx.key, role, msgs, ctl));
          // Erst nach erfolgreicher Antwort schreiben, damit ein Fehler nichts halb verändert
          if (aend) plan.appendChange(p.folder, pl, it, namen ? text + '\n\nAngehängte Dateien: ' + namen : text);
          plan.addTalk(it, 'du', (aend ? 'Änderung vorgeschlagen: ' : '') + text + (namen ? '\n\nAngehängte Dateien: ' + namen : ''));
          plan.addTalk(it, 'planer', planner.answerOf(raw) || '(keine Antwort)');
          const ne = planner.reassess(it.schaetzung, raw, cx.roles, cx.price, role + ' (' + ri.model + ')'); if (ne) { ne.kosten = lernen.kalibriere(ne.kosten, it.art, lernen.faktoren(lernen.read(p.folder), wegOf({ schaetzung: ne }))); it.schaetzung = { ...ne, diskussion: it.schaetzung.diskussion }; }
          it.geaendert = new Date().toISOString(); plan.savePlan(p.folder, pl); return out();
        }
        if (parts[4] === 'items' && parts[5] && parts[6] === 'revision' && !parts[7] && m === 'POST') {
          // Revision aus der Abnahme: Text des Nutzers (neue Einschätzung oder Unzufriedenheit), dann erst wird das Vorhaben wieder eingereiht
          const it = pl.items.find((x) => x.id === parts[5]); if (!it) throw haupt.httpError(404, 'Vorhaben nicht gefunden');
          const text = String(b.text ?? '').trim(); if (!text) throw haupt.httpError(400, 'Bitte beschreibe kurz, was nicht passt oder wie du es neu einschätzt');
          if (text.length > 6000) throw haupt.httpError(413, 'Der Text ist zu lang (höchstens 6000 Zeichen)');
          const anhang = haupt.anhaengeZuText(b.anhaenge); const namen = anhangNamen(b.anhaenge);
          const art = b.art === 'einschaetzung' ? 'einschaetzung' : 'unzufrieden';
          if (it.status !== 'umgesetzt') throw haupt.httpError(409, 'Eine Revision gibt es nur für Vorhaben in der Abnahme');
          // Neue Einschätzung des Einschätzers, ein Fehlschlag hält die Revision nicht auf
          let raw: any = null; let ne: any = null; let role = ''; let ri: any = null; let cx: any = null;
          try {
            cx = await haupt.plannerContext(); ri = haupt.einschaetzerRolle(cx.roles); role = ri ? ri.name : '';
            if (ri) {
              const talk0 = Array.isArray(it.schaetzung?.diskussion) ? it.schaetzung.diskussion : [];
              const msgs = planner.buildDiscussMessages(it, plan.readDoc(p.folder, it.id), talk0, (art === 'einschaetzung' ? 'Revision aus der Abnahme, neue Einschätzung des Nutzers: ' : 'Revision aus der Abnahme: Der Nutzer ist mit der Umsetzung nicht zufrieden. ') + (anhang ? text + '\n\n' + anhang : text), cx.roles.filter((r: any) => r.name !== 'rolle-einschaetzer'), p.name, true);
              raw = await haupt.mitPlanerLauf(p.id, req, res, (ctl) => haupt.plannerJson(cx.key, role, msgs, ctl));
            }
          } catch { raw = null; }
          plan.revisionEinreichen(p.folder, pl, it, namen ? text + '\n\nAngehängte Dateien: ' + namen : text, art);
          if (raw) {
            plan.addTalk(it, 'planer', planner.answerOf(raw) || '(keine Antwort)');
            ne = planner.reassess(it.schaetzung, raw, cx.roles, cx.price, role + ' (' + ri.model + ')');
            if (ne) { ne.kosten = lernen.kalibriere(ne.kosten, it.art, lernen.faktoren(lernen.read(p.folder), wegOf({ schaetzung: ne }))); it.schaetzung = { ...ne, diskussion: it.schaetzung.diskussion }; }
          } else plan.addTalk(it, 'planer', 'Der Einschätzer war gerade nicht erreichbar. Die Revision steht trotzdem wieder in der Vorhabenliste.');
          plan.savePlan(p.folder, pl); return out();
        }
        if (parts[4] === 'items' && parts[5] && parts[6] === 'autopruefung' && !parts[7] && m === 'POST') {
          // Autoüberprüfung: ein starkes Modell (rolle-stark) prüft im Code und, wenn möglich, in der Oberfläche, warum das Vorhaben nicht stimmt
          const it = pl.items.find((x) => x.id === parts[5]); if (!it) throw haupt.httpError(404, 'Vorhaben nicht gefunden');
          if (it.gruppe) throw haupt.httpError(400, 'Ein aufgeteiltes Feature prüft man an seinen Teilen');
          if (it.autopruefung?.laeuft && Date.now() - Date.parse(it.autopruefung.at) < 30 * 60000) throw haupt.httpError(409, 'Die Autoüberprüfung läuft schon');
          const klage = String(b.text ?? '').trim().slice(0, 3000);
          const nr = it.id.slice(2); const doc = 'plan/vorhaben/' + it.id + '.md';
          const wo = it.commit ? 'Der Commit ' + it.commit + (it.zweig ? ' auf dem Zweig ' + it.zweig : '') + ' enthält die Änderung.' : 'Die Arbeit liegt auf dem Zweig ' + plan.zweigVon(it) + ' oder ist schon im Hauptzweig (suche mit git log nach "Nr. ' + nr + '" und dem Titel).';
          const prompt = [
            'Autoüberprüfung zu Nr. ' + nr + ' «' + it.titel + '» (' + (it.art === 'fehler' ? 'Fehler' : 'Feature') + '). Der Nutzer meint, das Vorhaben sei nicht richtig umgesetzt.',
            'Die Beschreibung mit den Abnahmekriterien steht in ' + doc + '. Lies sie zuerst. ' + wo,
            klage ? 'Das sagt der Nutzer: ' + klage : '',
            'Aufgabe: Prüfe selbst, ob die Abnahmekriterien erfüllt sind. Lies den geänderten Code und lass Typprüfung oder Build laufen, wenn es sinnvoll ist. Betrifft es die Oberfläche, probiere sie, soweit du Browser- oder Bildwerkzeuge hast (die laufende App steht auf Port 4777, der Änderungsserver auf 4791), sonst prüfe die Oberfläche am Code. Gehe zuerst nach dem, was dem Nutzer auffällt.',
            'Ändere keine Dateien und mache keine Commits. Antworte am Ende kurz und auf Deutsch in drei Zeilen: «Befund: …», «Ursache: …» (Datei und Stelle, wenn bekannt), «Lösungsvorschlag: …». Maximal drei Sätze je Zeile.',
          ].filter(Boolean).join('\n\n');
          const chat = haupt.createChat(p.id, false); haupt.db.setTitle(chat.id, 'Autoüberprüfung Nr. ' + nr + ' · ' + it.titel);
          it.autopruefung = { laeuft: true, chat: chat.id, at: new Date().toISOString() }; plan.addTalk(it, 'du', 'Autoüberprüfung gestartet (starkes Modell prüft Code und Oberfläche)'); plan.savePlan(p.folder, pl);
          const projektId = p.id; const folder = p.folder; const itemId = it.id;
          const fertig = (txt: string) => { try { const pl2 = plan.loadPlan(folder); const i2 = pl2.items.find((x) => x.id === itemId); if (i2) { i2.autopruefung = { laeuft: false, chat: chat.id, at: new Date().toISOString() }; plan.addTalk(i2, 'planer', 'Autoüberprüfung: ' + txt); plan.savePlan(folder, pl2); } } catch { /* */ } haupt.broadcast({ type: 'plan', projectId: projektId }); };
          (async () => {
            try {
              await haupt.createQueue; const c2 = haupt.db.chat(chat.id); if (!c2?.session_id) throw new Error(haupt.L(chat.id).error || 'Sitzung konnte nicht angelegt werden');
              try { const rr = await haupt.goose.setConfigOption(c2.session_id, 'model', 'rolle-stark'); haupt.L(chat.id).configOptions = rr?.configOptions || haupt.L(chat.id).configOptions; } catch { /* Stufe bleibt wie eingestellt */ }
              const res = await haupt.runPrompt(c2, prompt);
              const txt = lastTurnText(chat.id).trim();
              fertig(res.ok && txt ? txt.slice(0, 2800) : 'Die Prüfung ist abgebrochen oder blieb ohne Antwort. Der Chat «Autoüberprüfung Nr. ' + nr + '» zeigt, was passiert ist.');
            } catch (e: any) { fertig('Fehlgeschlagen: ' + String(e?.message || e).slice(0, 300)); }
          })();
          return out();
        }
        if (parts[4] === 'items' && parts[5]) {
          const id = parts[5]; const it = pl.items.find((x) => x.id === id); if (!it) throw haupt.httpError(404, 'Vorhaben nicht gefunden');
          if (!parts[6] && m === 'PATCH') { plan.updateItem(pl, it, b); plan.savePlan(p.folder, pl); return out(); }
          if (!parts[6] && m === 'DELETE') { plan.removeItem(p.folder, pl, it); plan.savePlan(p.folder, pl); return out(); }
          if (parts[6] === 'zweig' && m === 'GET') {
            const br = plan.zweigVon(it);
            try { await haupt.git(p.folder, ['rev-parse', '--verify', '--quiet', br]); } catch { return haupt.json(res, 200, { branch: br, da: false }); }
            const head = (await haupt.git(p.folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
            const ahead = Number((await haupt.git(p.folder, ['rev-list', '--count', head + '..' + br])).trim()) || 0;
            const lines = async (a: string[]) => { try { return (await haupt.git(p.folder, a)).split(/\r?\n/).filter(Boolean); } catch { return []; } };
            const commits = await lines(['log', '--format=%s', head + '..' + br]); const dateien = await lines(['diff', '--name-only', head + '...' + br]);
            let konflikt = '';
            if (ahead) { try { await haupt.git(p.folder, ['merge-tree', '--write-tree', head, br]); } catch (e: any) { if (!/usage|unknown option/i.test(String(e.message))) konflikt = String(e.message).split(/\r?\n/).filter(Boolean).slice(0, 3).join('; ') || 'Konflikt'; } }
            return haupt.json(res, 200, { branch: br, da: true, basis: head, ahead, commits: commits.slice(0, 10), dateien: dateien.slice(0, 40), konflikt, vorschau: vorschau.info(id) });
          }
          if (parts[6] === 'basis' && m === 'POST') {
            // Hauptzweig in den Zweig des Vorhabens einarbeiten, damit Konflikte vor der Übernahme sichtbar werden und nichts überschrieben wird
            const br = 'vorhaben/' + id; if (RS(p.id).cur?.itemId === id) throw haupt.httpError(409, 'An diesem Vorhaben läuft gerade ein Lauf. Erst stoppen.');
            try { await haupt.git(p.folder, ['rev-parse', '--verify', '--quiet', br]); } catch { throw haupt.httpError(409, 'Der Zweig ' + br + ' gibt es nicht (mehr).'); }
            const head = (await haupt.git(p.folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
            let dir = await worktreeOf(p.folder, br);
            if (!dir) { dir = p.folder + '.wt' + path.sep + id; try { await haupt.raeumeArbeitsordner(p.folder, dir); await haupt.git(p.folder, ['worktree', 'add', dir, br], 60000); } catch (e: any) { throw haupt.httpError(409, 'Arbeitsordner des Zweigs ließ sich nicht anlegen: ' + String(e.message).slice(0, 200)); } }
            const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
            try { await haupt.git(dir, [...ident, 'merge', '--no-edit', '-m', 'Hauptzweig ' + head + ' eingearbeitet (Goose Weboberfläche)', head], 120000); }
            catch (e: any) {
              let dat: string[] = []; try { dat = (await haupt.git(dir, ['diff', '--name-only', '--diff-filter=U'])).split(/\r?\n/).filter(Boolean); } catch { /* */ }
              try { await haupt.git(dir, ['merge', '--abort']); } catch { /* */ }
              throw haupt.httpError(409, 'Konflikt' + (dat.length ? ' in ' + dat.slice(0, 6).join(', ') : '') + '. Der Zweig blieb unverändert; dieses Vorhaben müsste neu umgesetzt werden.');
            }
            vorschau.stoppen(id); return haupt.json(res, 200, { ok: true });
          }
          if (parts[6] === 'vorschau' && m === 'DELETE') { vorschau.stoppen(id); return haupt.json(res, 200, { ok: true }); }
          if (parts[6] === 'vorschau' && m === 'POST') {
            const br = 'vorhaben/' + id;
            try { await haupt.git(p.folder, ['rev-parse', '--verify', '--quiet', br]); } catch { throw haupt.httpError(409, 'Der Zweig ' + br + ' gibt es nicht (mehr).'); }
            let dir = await worktreeOf(p.folder, br);
            if (!dir) { dir = p.folder + '.wt' + path.sep + id; try { await haupt.raeumeArbeitsordner(p.folder, dir); await haupt.git(p.folder, ['worktree', 'add', dir, br], 60000); } catch (e: any) { throw haupt.httpError(409, 'Arbeitsordner des Zweigs ließ sich nicht anlegen: ' + String(e.message).slice(0, 200)); } }
            try { const r = await vorschau.starten({ repo: p.folder, id, branch: br, dir, snapshot: (file) => { haupt.db.db.exec("VACUUM INTO '" + file.replace(/'/g, "''") + "'"); } }); return haupt.json(res, 200, r); }
            catch (e: any) { throw haupt.httpError(409, String(e.message).slice(0, 600)); }
          }
          if (parts[6] === 'vormerken' && m === 'POST') {
            // Fuer den Hauptzweig vormerken: der Zweig bleibt unangetastet, zusammengefuehrt wird erst beim gemeinsamen Einspielen.
            plan.vormerken(pl, it, b.an !== false); plan.savePlan(p.folder, pl);
            return out(200, { uebernommen: !!it.uebernommen, vorgemerkt: plan.vorgemerkt(pl) });
          }
          if (parts[6] === 'aus-verbund' && m === 'POST') {
            // Ein Teil loest sich aus seinem Verbund und steht danach als eigenes Vorhaben in der Liste.
            plan.loeseAusVerbund(p.folder, pl, it); plan.savePlan(p.folder, pl);
            return out(200, { eltern: it.eltern, teil: it.teil });
          }
          if (parts[6] === 'uebernehmen' && m === 'POST') {
            // Frueher wurde hier sofort gemergt. Jetzt wird nur vorgemerkt; gemergt wird beim gemeinsamen Einspielen,
            // damit mehrere Vorhaben in einem Zug in den Hauptzweig kommen.
            vorschau.stoppen(id);
            if (RS(p.id).cur?.itemId === id) throw haupt.httpError(409, 'An diesem Vorhaben läuft gerade ein Lauf. Erst stoppen.');
            plan.vormerken(pl, it, true); plan.savePlan(p.folder, pl);
            return out(200, { uebernommen: true, vorgemerkt: plan.vorgemerkt(pl) });
          }
          if (parts[6] === 'tor' && m === 'POST') { const r = tor.torEntscheiden(p.folder, pl, id, b.art, b.text); plan.savePlan(p.folder, pl); return out(200, r); }
          if (parts[6] === 'parkplatz' && m === 'POST') { const k = tor.parkplatzAdd(pl, id, b.text); plan.savePlan(p.folder, pl); return out(201, { id: k }); }
          if (parts[6] === 'parkplatz' && m === 'DELETE') { tor.parkplatzDel(pl, id, b.id || url.searchParams.get('id')); plan.savePlan(p.folder, pl); return out(); }
          if (parts[6] === 'parkplatz-text' && m === 'GET') return haupt.json(res, 200, { text: tor.parkplatzText(pl, id) });
          // Abnahme durch den Nutzer: Haken an einem Abnahmekriterium setzen oder entfernen (eigenes Feld, unberuehrt vom Pruefer)
          if (parts[6] === 'abnahme' && m === 'POST') { const r = tor.abnahmeSetzen(pl, id, b.text, b.an !== false, b.k); plan.savePlan(p.folder, pl); return out(200, r); }
          if (parts[6] === 'merge' && m === 'POST') { plan.mergeGroup(p.folder, pl, it); plan.savePlan(p.folder, pl); return out(); }
          if (parts[6] === 'split' && m === 'POST') { plan.splitItem(p.folder, pl, it, b.titles); plan.savePlan(p.folder, pl); return out(); }
          // Slices Werkbank (S14): verwerfen mit Grund und Reihenfolge offener Slices ändern
          if (parts[6] === 'slices-verwerfen' && m === 'POST') { const r = werkbank.verwerfen(pl, id, b.grund); plan.savePlan(p.folder, pl); return out(200, r); }
          if (parts[6] === 'slices-reihenfolge' && m === 'POST') { const w = werkbank.reihenfolge(pl, id, b.ids); plan.savePlan(p.folder, pl); return out(200, { reihenfolge: w }); }
          // Vorschläge des Einschätzers zu Umschneiden, Slice hinzufügen und Teilen. Ohne «uebernehmen» wird nur vorgeschlagen.
          if (parts[6] === 'slices' && parts[7] && m === 'POST') {
            const art = String(parts[7]); const uebernehmen = parts[8] === 'uebernehmen';
            if (art !== 'umschneiden' && art !== 'hinzufuegen' && art !== 'teilen') throw haupt.httpError(400, 'Unbekannter Schritt (umschneiden, hinzufuegen oder teilen)');
            // Beim Teilen ist die Kennung ein Slice, sonst das Feature mit Slices.
            const g = pl.items.find((x) => x.id === id);
            if (!g || (art === 'teilen' ? g.gruppe || !g.eltern : !g.gruppe)) throw haupt.httpError(409, art === 'teilen' ? 'Das ist kein Slice eines Features' : 'Das ist kein Feature mit Slices');
            const kids = g.gruppe ? werkbank.sortiert(pl, g) : [];
            if (uebernehmen) {
              const s = b.slices ?? b.vorschlaege;
              const neu = art === 'umschneiden' ? werkbank.umschneiden(p.folder, pl, id, s)
                : art === 'hinzufuegen' ? werkbank.hinzufuegen(p.folder, pl, id, s, b.nach)
                  : werkbank.teilen(p.folder, pl, id, s);
              plan.savePlan(p.folder, pl); return out(201, { created: neu });
            }
            const cx = await haupt.plannerContext(); const ri = haupt.einschaetzerRolle(cx.roles);
            if (!ri) throw haupt.httpError(409, 'Für den Einschätzer ist weder rolle-einschaetzer noch rolle-planer in LiteLLM belegt.');
            const msgs: { role: string; content: string }[] = art === 'umschneiden' ? werkbank.msgsUmschneiden(g, kids, plan.readDoc(p.folder, g.id))
              : art === 'hinzufuegen' ? werkbank.msgsHinzufuegen(g, kids, plan.readDoc(p.folder, g.id), b.nach ? pl.items.find((x) => x.id === String(b.nach)) ?? null : null, String(b.text ?? '').slice(0, 2000))
                : werkbank.msgsTeilen(it, plan.readDoc(p.folder, id));
            const raw: any = await haupt.mitPlanerLauf(p.id, req, res, (ctl) => haupt.plannerJson(cx.key, ri.name, msgs, ctl));
            const v = werkbank.cleanVorschlaege(raw, 8);
            if (!v.length) throw haupt.httpError(502, 'Der Einschätzer lieferte keine brauchbaren Slices: ' + String(raw && JSON.stringify(raw)).slice(0, 300));
            return haupt.json(res, 200, { slices: v, hinweis: String(raw?.hinweis ?? '').slice(0, 600) });
          }
          // Versionierte Beschreibung (S13): gültige Fassung, offener Vorschlag und Verlauf der alten Fassungen
          if (parts[6] === 'fassung' && !parts[7] && m === 'GET') return haupt.json(res, 200, { fassung: fassungen.fassungVon(it), vorschlag: it.vorschlag ? { ...it.vorschlag, text: fassungen.vorschlagText(p.folder, id) || '' } : null, alt: plan.readDoc(p.folder, id), verlauf: fassungen.verlauf(p.folder, id) });
          if (parts[6] === 'fassung' && parts[7] && m === 'GET') { const txt = fassungen.fassungText(p.folder, id, parts[7]); if (txt === null) throw haupt.httpError(404, 'Diese Fassung gibt es nicht mehr'); return haupt.json(res, 200, { n: Number(parts[7]), text: txt }); }
          if (parts[6] === 'fassung' && !parts[7] && m === 'POST') { if (!it.vorschlag) throw haupt.httpError(409, 'Es liegt kein Vorschlag vor'); const ue = fassungen.uebernehmen(p.folder, it); plan.savePlan(p.folder, pl); return out(200, ue); }
          if (parts[6] === 'fassung' && !parts[7] && m === 'DELETE') { if (!it.vorschlag) throw haupt.httpError(409, 'Es liegt kein Vorschlag vor'); fassungen.vorschlagWeg(p.folder, it); plan.savePlan(p.folder, pl); return out(200, { ok: true }); }
          if (parts[6] === 'doc' && m === 'GET') return haupt.json(res, 200, { text: plan.readDoc(p.folder, id), locked: it.status === 'fertig' || it.status === 'umgesetzt' });
          if (parts[6] === 'doc' && m === 'PUT') { plan.writeDoc(p.folder, pl, id, b.text); plan.savePlan(p.folder, pl); return haupt.json(res, 200, { ok: true }); }
        }
      } catch (e: any) { if (e instanceof plan.PlanError) throw haupt.httpError(e.status, e.message); if (e instanceof ideen.IdeaError) throw haupt.httpError(e.code, e.message); if (e instanceof gedaechtnis.MemError) throw haupt.httpError(e.code, e.message); throw e; }
    }
    // Messung verwerfen (Reiter Lauf): markiert einen Eintrag in plan/lernen.jsonl als verworfen. Der Eintrag bleibt
    // in der Datei nachvollziehbar, zaehlt aber nicht mehr zur Kalibrierung der Schaetzungen.
    if (parts[1] === 'projects' && parts[2] && parts[3] === 'messungen' && parts[4] === 'verwerfen' && !parts[5] && m === 'POST') {
      const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
      const b: any = await haupt.readBody(req);
      if (!lernen.verwerfen(p.folder, String(b.id || ''), String(b.at || ''))) throw haupt.httpError(404, 'Diese Messung steht nicht (mehr) in der Messdatei');
      return haupt.json(res, 200, { ok: true });
    }
    { const r = await routenWerkstatt(haupt, req, res, url, m, parts); if (r !== WEITER) return; }
    { const r = await routenPruefstand(haupt, req, res, url, m, parts); if (r !== WEITER) return; }
    return WEITER;
}
