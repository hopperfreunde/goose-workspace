// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import { type RunCur } from './zustand.ts';
import { type Pruefung, berichtRegler, post } from './verlauf.ts';
import * as pruefung from '../pruefung.ts';
import fs from 'node:fs';
import http from 'node:http';
import * as bericht from '../bericht.ts';
import * as plan from '../plan.ts';
import * as planner from '../planner.ts';
import * as lernen from '../lernen.ts';
import * as usage from '../usage.ts';
import * as profile from '../profile.ts';
import * as kriterien from '../kriterien.ts';
import * as pruefkarte from '../pruefkarte.ts';
import * as ll from '../litellm.ts';
import * as groesse from '../groesse.ts';
import * as selbstpruefung from '../selbstpruefung.ts';
import * as pruefweg from '../pruefweg.ts';
import * as erfahrung from '../erfahrung.ts';
import * as hueter from '../hueter.ts';
import * as urteil from './urteil.ts';
// Gates (Meta-Harness, Aufgabe 8): nur die JSON-Reparatur greift hier, alles andere bleibt unberührt.
import { leseGates, urteilMitReparatur } from './gates/verdrahtung.ts';
import type { Haupt } from '../main.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// Abnahme durch den Prüfer: Abnahmekriterien aus der Beschreibung gegen den Diff des Auftrags, Antwort als JSON
export async function verify(p: { folder: string }, c: RunCur, st: any, dir?: string, nurMaschine = false, vorPruefer?: () => void): Promise<Pruefung> {
  // Stufe 1, ohne Modell: Typprüfung und Build im Arbeitsverzeichnis der Umsetzung
  let maschine = ''; let groessenHinweis = ''; let mr: Awaited<ReturnType<typeof pruefung.laufen>> | null = null;
  const wdir = dir || (st?.integrations_branch ? await worktreeOf(p.folder, String(st.integrations_branch)) : '');
  if (wdir && fs.existsSync(wdir)) {
    try { await pruefung.zeilenenden(wdir, String(st?.basis_commit || '')); } catch { /* nur Komfort */ }
    const touched = await pruefung.schutzBeruehrt(p.folder, wdir, String(st?.basis_commit || ''));
    if (touched.length) return { urteil: 'FAIL', text: 'Geschützte Dateien wurden geändert: ' + touched.join(', ') + '. Diese Dateien betreffen das Einspielen und den Rückfall und darf ein Vorhaben nicht ändern. Stelle sie auf den Stand des Ausgangszweigs zurück (git checkout ' + String(st?.basis_commit || '').slice(0, 10) + ' -- <Datei>, neue Dateien löschen) und setze nur den Rest des Auftrags um.' };
    const enc = await pruefung.kodierungsFehler(wdir, String(st?.basis_commit || ''));
    if (enc.length) return { urteil: 'FAIL', text: 'Zeichensatzfehler in: ' + enc.join(', ') + '. Die Dateien müssen UTF-8 ohne BOM bleiben. Stelle die betroffenen Dateien auf den Basisstand zurück (git checkout ' + String(st?.basis_commit || '').slice(0, 10) + ' -- <Datei>) und ändere sie nur mit gezielten Ersetzungen im Edit Werkzeug, nie durch komplettes Neuschreiben mit PowerShell.' };
    mr = await pruefung.laufen(p.folder, wdir);
    if (!mr.ok) return { urteil: 'FAIL', text: mr.text, info: { mitPruefer: !nurMaschine, kriterien: [], maschine: mr } };
    if (!mr.uebersprungen) maschine = mr.text + '. ';
    // Größenwächter für jedes Projekt: über der Sperre fällt der Lauf durch, ab dem Hinweiswert steht es im Bericht
    const gr = groesse.pruefen(p.folder, wdir, String(st?.basis_commit || ''));
    if (!gr.ok) return { urteil: 'FAIL', text: gr.text, info: { mitPruefer: !nurMaschine, kriterien: [], maschine: mr, hinweis: gr.text } };
    groessenHinweis = gr.hinweis;
  }
  // Ohne Prüfer wird nichts über die Abnahmekriterien behauptet: die technische Kontrolle lief, mehr ist nicht bewiesen.
  if (nurMaschine) { karteMerken(p.folder, c.itemId, pruefkarte.ohnePruefer(kriterien.lesen(plan.readDoc(p.folder, c.itemId)).map((k) => k.text), 'UNGEPRUEFT')); return { urteil: 'UNGEPRUEFT', text: (maschine || 'Keine maschinelle Prüfung möglich. ') + 'Die Abnahmekriterien hat niemand geprüft (ohne Prüfer), sie gelten als ungeprüft.', info: { mitPruefer: false, kriterien: [], maschine: mr, hinweis: groessenHinweis || undefined } }; }
  vorPruefer?.();
  const v = await verifyKriterien(p, c, st, wdir);
  karteMerken(p.folder, c.itemId, pruefkarte.ausBericht({ urteil: v.urteil, info: { mitPruefer: true, abgeschnitten: v.abgeschnitten, kriterien: v.kriterien } }));
  return { urteil: v.urteil, einwand: v.einwand, text: maschine + v.text, info: { mitPruefer: true, kriterien: v.kriterien, maschine: mr, abgeschnitten: v.abgeschnitten, jsonRepariert: v.jsonRepariert, hinweis: [v.hinweis, groessenHinweis].filter(Boolean).join(' ') || undefined } };
}
// Prüfkarte am Vorhaben ablegen (S10). Sie ist nur ein Merkzettel für die Anzeige: Fehler hier dürfen den Lauf nicht kippen.
function karteMerken(folder: string, id: string, karte: pruefkarte.Pruefkarte) {
  try { const pl = plan.loadPlan(folder); pruefkarte.setzen(pl, id, karte); plan.savePlan(folder, pl); } catch { /* Karte verloren, Lauf läuft weiter */ }
}
// Gültig ist nur ein Urteil, nicht irgendein JSON: ein versehentlich mitgeschickter Werkzeugaufruf
// ({"command": ...}) ist ebenfalls gültiges JSON, aber keine Antwort. Wäre er gültig, gälte der Lauf als
// bestanden, ohne dass ein einziges Kriterium beantwortet wurde.
// Manche Modelle schreiben die Antwort in mehreren JSON-Objekten hintereinander (je Kriterium eines, am Ende die
// Prüfungen). Dann wird jedes vollständige Objekt gelesen und zusammengeführt, statt nur das erste zu nehmen –
// sonst bliebe der Rest der Kriterien unbeantwortet und der Lauf gälte trotzdem als bestanden.
function objekteImText(text: string): any[] {
  const s = text.replace(/```(?:json)?/gi, '');
  const out: any[] = [];
  let i = 0;
  while (i < s.length) {
    const a = s.indexOf('{', i); if (a < 0) break;
    let depth = 0, inStr = false, esc = false, ende = -1;
    for (let k = a; k < s.length; k++) {
      const c = s[k];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { ende = k; break; } }
    }
    if (ende < 0) break;
    try { out.push(JSON.parse(s.slice(a, ende + 1))); } catch { /* kaputtes Stück überspringen */ }
    i = ende + 1;
  }
  return out;
}
function urteilAusJson(text: string, erwartet: string[] = []): any | null {
  const objs = objekteImText(text);
  if (!objs.length) return null;
  const kriterien: any[] = []; const pruefungen: any[] = []; let urteil: any; let gesehen = false;
  for (const o of objs) {
    if (!o || typeof o !== 'object') continue;
    if (o.urteil === 'PASS' || o.urteil === 'FAIL') urteil = o.urteil;
    if (Array.isArray(o.kriterien)) { kriterien.push(...o.kriterien.filter((x: any) => x && typeof x === 'object')); gesehen = true; }
    else if (o.id && 'erfuellt' in o) { kriterien.push(o); gesehen = true; } // Einzelkriterium in eigenem Objekt
    if (Array.isArray(o.pruefungen)) pruefungen.push(...o.pruefungen.filter((x: any) => x && typeof x === 'object'));
    else if (o.id && o.befehl) pruefungen.push(o);
  }
  if (!gesehen || !kriterien.length) return null;
  // Jedes Kriterium muss beantwortet sein: eine halbe Antwort wird nicht als Urteil genommen, sondern nachgefasst.
  if (erwartet.length) {
    const ids = new Set(kriterien.map((x: any) => String(x?.id || '').trim().toUpperCase()));
    if (erwartet.some((k) => !ids.has(String(k).toUpperCase()))) return null;
  }
  return { kriterien, pruefungen, urteil };
}
// Prueferaufruf mit eigenem Denkbudget und eigener Frist. Denkmodelle schreiben zuerst ihre Ueberlegung und antworten
// dann; mit den 12000 Tokens des gemeinsamen Planeraufrufs war das Budget aufgebraucht, bevor ein Urteil kam
// (finish_reason length, content leer). Gemessen waren es bis zu 287 Sekunden fuer ein Urteil, deshalb 24 000 Tokens
// und zehn Minuten. Die Kosten rechnet die Anwendung aus den LiteLLM-Protokollen, hier geht nichts verloren.
// Langes Warten ohne eingebaute Grenze: fetch bricht in Node nach fuenf Minuten ab, weil die Antwortkoepfe
// erst kommen, wenn das Denkmodell fertig gedacht hat (Standardzeitlimit des eingebauten HTTP-Clients, nicht
// unserer). Ein Urteil dauerte gemessen bis zu sieben Minuten, deshalb hier ein eigener Aufruf ueber node:http:
// nur die selbst gesetzte Frist zaehlt, und ein Fehler nennt den echten Grund statt «nicht erreichbar».
function postJson(url: string, headers: Record<string, string>, body: string, fristMs: number): Promise<{ status: number; text: string }> {
  return new Promise((auf, ab) => {
    const u = new URL(url);
    const req = http.request({ hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: 'POST', headers: { ...headers, 'content-length': String(Buffer.byteLength(body)) } }, (res) => {
      let t = ''; res.setEncoding('utf8');
      res.on('data', (c) => { t += c; });
      res.on('end', () => auf({ status: res.statusCode || 0, text: t }));
      res.on('error', (e: any) => ab(e));
    });
    req.on('error', (e: any) => ab(e));
    req.end(body);
    const t = setTimeout(() => { req.destroy(new Error('Zeitlimit ' + Math.round(fristMs / 60000) + ' Minuten')); }, fristMs);
    req.on('close', () => clearTimeout(t));
  });
}
async function prueferChat(key: string, role: string, messages: any[]): Promise<string> {
  const anfrage = JSON.stringify({ model: role, messages, temperature: 0.2, max_tokens: 24000 });
  let r: { status: number; text: string };
  try {
    r = await postJson(ll.LITELLM_URL + '/v1/chat/completions', { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, anfrage, 600000);
  } catch (e: any) {
    const m = String(e?.message || e);
    throw new Error(/Zeitlimit/.test(m) ? 'Der Pruefer hat sein Zeitlimit ueberschritten (10 Minuten) und wurde abgebrochen' : 'LiteLLM nicht erreichbar: ' + m.slice(0, 160));
  }
  let j: any = null; try { j = JSON.parse(r.text); } catch { /* unten als Fehler gemeldet */ }
  if (r.status < 200 || r.status >= 300) throw new Error('Pruefer Aufruf abgelehnt (' + r.status + '): ' + String(j?.error?.message || r.text || 'ohne Angabe').slice(0, 300));
  const txt = j?.choices?.[0]?.message?.content;
  if (typeof txt !== 'string' || !txt.trim()) throw new Error('Der Pruefer hat eine leere Antwort geliefert (Denkbudget aufgebraucht)');
  return txt;
}
export async function verifyKriterien(p: { folder: string }, c: RunCur, st: any, wdir = ''): Promise<{ urteil: urteil.Urteil; text: string; kriterien: bericht.Kriterium[]; hinweis?: string; abgeschnitten?: boolean; einwand?: boolean; jsonRepariert?: boolean }> {
  const doc = plan.readDoc(p.folder, c.itemId);
  // Gemeinsamer Leser (server/kriterien.ts): dieselben Kriterien wie Zähler und Haken, je mit Kennung K1 …
  const liste = kriterien.lesen(doc); const crit = kriterien.alsPrueferListe(liste);
  if (!liste.length) return { urteil: 'UNGEPRUEFT', text: 'keine Abnahmekriterien beschrieben, nur die Abnahmekommandos zählten', kriterien: [], hinweis: 'Ohne beschriebene Kriterien gibt es nichts zu beweisen.' };
  let diff = '';
  if (st?.basis_commit && st?.integrations_branch) { try { diff = await haupt.git(p.folder, ['diff', st.basis_commit + '..' + st.integrations_branch], 60000); } catch { /* ohne Diff prüfen */ } }
  if (!diff) return { urteil: 'UNGEPRUEFT', text: 'kein Diff verfügbar, nur die Abnahmekommandos zählten', kriterien: [], hinweis: 'Der Prüfer hatte keine Änderungen zum Vergleichen.' };
  const cx = await haupt.plannerContext(); const planRole = haupt.db.getSetting('planRole') || 'rolle-planer';
  // Prüfweg des Projekts: PRUEFEN.md und vorhandene Prüfskripte. Der Prüfer soll den dokumentierten Weg nehmen
  // dürfen, statt sich einen Einzeiler auszudenken, der an erfundenen Namen scheitert (Nr. 2 und Nr. 3 in Jarvis).
  const weg = pruefweg.sammeln(wdir || p.folder, c.itemId, p.folder);
  const wegBlock = (weg.datei || weg.skripte.length)
    ? '\n\nPrüfweg des Projekts (benutze ihn, statt eigene Befehle zu erfinden):\n'
      + (weg.skripte.length ? 'Vorhandene Prüfskripte: ' + weg.skripte.join(', ') + '\n' : '')
      + (weg.datei ? 'Aus ' + (weg.datei.split(/[\\/]/).pop() || 'PRUEFEN.md') + ':\n' + weg.text + '\n' : '')
    : '';
  // Erst die Prueferrolle, dann die Planerrolle (manche Denkmodelle liefern den Text nicht im content).
  // Denkmodelle schreiben zuerst eine lange Ueberlegung und antworten dann. Bei einem grossen Diff war dabei das
  // Denkbudget aufgebraucht, bevor ein Urteil kam (finish_reason length, content leer). Deshalb: knapper Diff,
  // ausdrueckliche Bitte um kurze Ueberlegung und bei unbrauchbarer Antwort ein neuer Anlauf mit noch kuerzerem
  // Diff, statt den Lauf mit «kein JSON» anzuhalten. Hoechstens drei Anlaeufe, zusammen hoechstens zwanzig Minuten.
  const PRUEFER_SYSTEM = 'Du bist Prüfer. Du bekommst Abnahmekriterien und den Diff einer Umsetzung. Deine Aufgabe ist festzustellen, ob jedes Kriterium in Wirklichkeit erfüllt ist, nicht ob der Code danach aussieht. Lies den Diff. Wo ein Kriterium nur durch Ausprobieren zu erkennen ist (Sprachbefehl, Oberfläche, Durchstich, Serververhalten), prüfst du es selbst: gib im Feld «pruefungen» je Kriterium einen Befehl an, der im Arbeitsordner der Umsetzung wirklich ausgeführt wird (Shell, 90 Sekunden je Befehl, die Ausgabe liest nur der Server). Deine Befehle können ein Kriterium nur bestätigen, ein Fehlschlag zählt nicht gegen die Umsetzung. «erwartet» (Text, der in der Ausgabe vorkommen muss) und «nicht» gibst du nur an, wenn der Text wörtlich so im Diff ausgegeben wird, sonst lässt du beide weg. Halte die Befehle klein und lesend, ändere keine Dateien, starte nichts Dauerhaftes. Ein Befehl beweist nur dann diese Änderung, wenn er eine im Diff geänderte oder neu angelegte Datei ausführt; ein Test, der schon vorher bestand und den Diff nicht berührt, beweist nichts (der Server prüft das und stuft das Vorhaben sonst als ungeprüft ein). Belege ehrlich: «maschine» nur, wenn ein Test, eine Typprüfung oder dein Befehl das Kriterium belegt; «diff», wenn du es nur gelesen hast; «keiner», wenn der Diff es nicht hergibt; «browser» nur, wenn ein Browserlauf der Anwendung das Kriterium wirklich belegt (im Zweifel «diff»). Antworte ausschließlich mit JSON: {"kriterien":[{"id":"K1","kriterium":"...","erfuellt":true oder false,"grund":"ein kurzer Satz","beleg":"diff, browser, maschine oder keiner","fundstelle":"Datei und Stelle"}],"pruefungen":[{"id":"K1","befehl":"...","erwartet":"...","nicht":"..."}],"urteil":"PASS" oder "FAIL"}. Genau ein Eintrag je Kennung, id ist die Kennung vor dem Doppelpunkt. FAIL, sobald ein Kriterium nicht erfüllt ist. Prüfe lieber wirklich, als es zu vermuten: ein bestandener Befehl ist ein Beleg, eine Codezeile nur eine Vermutung. Kannst du ein Kriterium ohne eigenen Befehl nicht wirklich nachweisen, dann sag das im Feld «grund» und setze «beleg» auf «diff», nicht auf «maschine». Wenn ein Prüfweg des Projekts mitgegeben ist, gilt er: benutze genau die dort genannten Befehle, Skripte und Namen und trage den passenden Befehl zu seinem Kriterium im Feld «pruefungen» ein. Erfinde niemals Datei-, Funktions- oder Endpunktnamen, die weder im Diff noch im Prüfweg stehen; im Zweifel nimm das vorhandene Prüfskript und setze «beleg» auf «diff». Du selbst hast keine Werkzeuge und führst nichts aus: die Befehle im Feld «pruefungen» schreibt der Server auf und führt sie aus. Deine ganze Antwort ist genau ein JSON Objekt, ohne Text und ohne Werkzeugaufruf davor oder danach.';
  // Gemessen: ein Diff von 48 000 Zeichen sind rund 14 000 Eingabetokens und wird in etwa 30 Sekunden beurteilt.
  // Das Fenster war zu klein (16 000), dadurch sah der Pruefer die halbe Umsetzung nicht und verneinte Kriterien,
  // die im abgeschnittenen Teil belegt waren. Jetzt passt der ganze Diff hinein; nur sehr grosse Auftraege werden gekuerzt.
  const DIFF_MAX = hueter.wert('pruefer.diffMax');
  // Erinnerung: die Fehler aus früheren Läufen gehen dem Prüfer voran, sonst wiederholt er sie.
  const erinnerung = erfahrung.lesen(p.folder, hueter.wert('erfahrung.zeichen'));
  const KNAPP = 'Halte deine Ueberlegung kurz (hoechstens 800 Woerter) und antworte dann sofort mit dem JSON Objekt.';
  const prueferRolle = cx.roles.find((x) => x.name === 'rolle-pruefer') ? 'rolle-pruefer' : '';
  const nachfassen = 'Die letzte Antwort war unbrauchbar: kein Urteil in JSON, sondern ein Werkzeugaufruf oder Fliesstext. Du hast keine Werkzeuge und fuehrst nichts aus. Antworte jetzt ausschliesslich mit dem JSON Objekt in der verlangten Form.';
  const baueAnfrage = (grenze: number, zusatz: string) => [
    { role: 'system', content: PRUEFER_SYSTEM + ' ' + (zusatz || KNAPP) },
    { role: 'user', content: (erinnerung ? erinnerung + '\n\n' : '') + (wdir ? 'Der Arbeitsordner der Umsetzung ist ' + wdir + '. Dort laufen deine Befehle.\n\n' : '') + 'Abnahmekriterien:\n' + crit.slice(0, 4000) + wegBlock + '\n\n' + (diff.length > grenze ? 'Der Diff ist gekuerzt, die nicht gezeigten Teile kennst du nicht.\n' : '') + 'Diff:\n' + diff.slice(0, grenze) },
  ];
  const anlaeufe: { role: string; grenze: number; zusatz: string }[] = [
    { role: prueferRolle, grenze: DIFF_MAX, zusatz: '' },
    { role: prueferRolle, grenze: DIFF_MAX / 2, zusatz: KNAPP + ' ' + nachfassen },
    { role: planRole, grenze: DIFF_MAX / 4, zusatz: KNAPP },
  ].filter((x) => !!x.role);
  const frist = Date.now() + 20 * 60000;
  let j: any = null; let fehler = ''; let reparatur = false;
  for (const anlauf of anlaeufe) {
    if (Date.now() > frist) { fehler += ' Die Frist fuer das Urteil war erreicht.'; break; }
    let text = '';
    try { text = await prueferChat(cx.key, anlauf.role, baueAnfrage(anlauf.grenze, anlauf.zusatz)); }
    catch (e: any) {
      fehler = String(e?.message || e).slice(0, 200);
      // Ohne LiteLLM oder nach einem Abbruch sind weitere Anlaeufe zwecklos
      if (/nicht erreichbar|abgebrochen|Frist/.test(fehler)) break;
      continue;
    }
    // Erst der bisherige Weg. Ist das Gate an, darf die Reparatur einspringen (Zäune, Kommafehler, abgeschnittener
    // Text). Nur wenn auch sie scheitert, geht es wie bisher mit dem nächsten Anlauf und später der Planerrolle weiter.
    const auswertung = urteilMitReparatur(text, leseGates(haupt.db.getSetting('gates')).jsonReparatur, (t) => urteilAusJson(t, liste.map((k) => k.id)));
    if (auswertung.urteil) { j = auswertung.urteil; reparatur = auswertung.repariert; break; }
    fehler = 'Antwort ohne Urteil in JSON (Anfang: ' + text.trim().replace(/\s+/g, ' ').slice(0, 110) + ')';
  }
  if (!j) throw new Error('Der Prüfer hat kein auswertbares Urteil geliefert: ' + fehler);
  const roh: any[] = Array.isArray(j.kriterien) ? j.kriterien : [];
  // Selbstprüfung: PRUEFEN.md-Befehle gehen vor (Projektpflege), danach nur Prüfer-Befehle für Kriterien ohne Projektpflege.
  const prueferBefehle = wdir ? selbstpruefung.lesen((j as any)?.pruefungen) : [];
  const merged = liste.map((k) => {
    const b = weg.befehle.get(k.id);
    if (b) return { k: k.id, befehl: b, erwartet: '', nicht: '' };
    const p = prueferBefehle.find((a) => a.k === k.id);
    return p || null;
  }).filter(Boolean) as Array<{ k: string; befehl: string; erwartet?: string; nicht?: string }>;
  // Ohne Arbeitsordner wird nichts ausgefuehrt, auch nicht der Projektpruefweg
  const versuche = wdir && merged.length ? await selbstpruefung.laufen(wdir, merged) : [];
  const versuch = new Map(versuche.map((e) => [e.k, e]));
  // Quelle merken, damit der Text «Projektprüfweg» statt «Selbst geprüft» steht
  const quellKarte = new Map<string, string>();
  for (const a of merged) quellKarte.set(a.k, weg.befehle.has(a.k) ? 'PRUEFEN.md' : 'Prüfer');
  // Je Kriterium der Beschreibung genau ein Eintrag: Zuordnung über die Kennung, sonst über die Reihenfolge; fehlt eines, bleibt es offen
  const ks: any[] = liste.map((k, i) => {
    const r = roh.find((x) => String(x?.id || '').toUpperCase() === k.id || new RegExp('^' + k.id + '\\b').test(String(x?.kriterium || ''))) ?? (roh.every((x) => !x?.id) ? roh[i] : undefined);
    const se = versuch.get(k.id);
    // Das Modell erfindet nicht den Maßstab: widerlegen darf nur ein fester Befehl des Vorhabens. Ein Befehl des
    // Prüfers zählt allein, wenn er besteht (gemessen: erwartete Texte waren geraten, Tamagotchi Nr. 3).
    if (se && !se.unbrauchbar && (se.ok || quellKarte.get(k.id) === 'PRUEFEN.md')) {
      const quelle = quellKarte.get(k.id);
      const prefix = quelle === 'PRUEFEN.md' ? 'Projektprüfweg ' : 'Selbst geprüft, ';
      return { k: k.id, kriterium: k.id + ' ' + k.text, erfuellt: se.ok, grund: (se.ok ? prefix + 'bestanden: ' : prefix + 'fehlgeschlagen: ') + se.befehl + ' → ' + se.auszug, beleg: 'maschine', befehl: se.befehl, code: se.code, auszug: se.auszug, fundstelle: 'Selbstprüfung, ' + Math.max(1, Math.round(se.dauerMs / 1000)) + ' s' };
    }
    // «browser» ohne Browserlauf wäre eine Behauptung: hier prüft niemand im Browser, also bleibt es beim Diff.
    // Ohne gelaufenen Beweis ist auch «maschine» nur eine Behauptung, und ein Nein ist ein Einwand, kein Urteil.
    const vor = se ? (se.unbrauchbar ? 'Selbstprüfung nicht ausführbar (' : 'Befehl des Prüfers gescheitert, ohne Beweiskraft (') + se.befehl + '). ' : '';
    const einwand = r?.erfuellt === false;
    return { k: k.id, kriterium: k.id + ' ' + k.text, erfuellt: einwand ? null : r?.erfuellt, einwand, grund: (einwand ? 'Einwand des Prüfers: ' : '') + (r ? String(r.grund || '') + ' ' : 'vom Prüfer nicht beantwortet ') + vor, beleg: r?.beleg === 'browser' || r?.beleg === 'maschine' ? 'diff' : r?.beleg, fundstelle: r?.fundstelle };
  });
  // Das Urteil fällt nach der Regel aus urteil.ts, nicht nach dem Sammelurteil des Modells: gemessen hat der Prüfer
  // alle Kriterien mit ✓ beantwortet und trotzdem «FAIL» geschrieben (Jarvis, Nr. 3); umgekehrt galt ein Vorhaben als
  // bestanden, dessen Funktion es nicht gab. Ein widerlegtes Kriterium ist FAIL, sonst entscheidet der schwächste Beleg.
  const stand = urteil.dateienAusDiff(diff);
  const lagen: urteil.Lage[] = ks.map((k) => ({ k: String(k?.k || ''), erfuellt: k?.erfuellt === true ? true : k?.erfuellt === false ? false : null, beleg: k?.beleg, gegenprobe: k?.beleg === 'maschine' ? urteil.probe(String(k?.befehl || ''), stand) : null, art: urteil.artVon(String(k?.kriterium || '')), einwand: !!k?.einwand }));
  const e = urteil.entscheide(lagen);
  const text = ks.map((k) => (k?.erfuellt === false ? '✕ ' : k?.erfuellt === true ? '✓ ' : '· ') + String(k?.kriterium || '').slice(0, 120) + (k?.erfuellt === false && k?.grund ? ': ' + String(k.grund).slice(0, 160) : '')).join(' · ') || e.grund;
  // Rückmeldung ungekürzt: der Umsetzer braucht Befehl, Ausgangscode und Ausgabe, sonst rät er.
  const gescheitert = ks.filter((k) => k.erfuellt === false && k.befehl).map((k) => k.k + '\nBefehl: ' + k.befehl + '\nAusgangscode: ' + k.code + '\nLetzte Ausgabe: ' + k.auszug);
  const einwaende = ks.filter((k) => k.einwand).map((k) => k.k + ' ' + String(k.grund).slice(0, 600));
  const zusatz = (gescheitert.length ? '\n\nGescheiterte Befehle im Wortlaut:\n' + gescheitert.join('\n') : '') + (einwaende.length ? '\n\nOhne Beweis, bitte selbst entscheiden:\n' + einwaende.join('\n') : '');
  return { urteil: e.urteil, einwand: e.urteil !== 'FAIL' && einwaende.length > 0, jsonRepariert: reparatur, text: text + zusatz, hinweis: e.urteil === 'UNGEPRUEFT' ? 'Ungeprüft: ' + e.grund + '.' : undefined, abgeschnitten: diff.length > DIFF_MAX, kriterien: ks.map((k, i) => ({ k: String(k?.k || ''), kriterium: String(k?.kriterium || '').slice(0, 300), erfuellt: k?.erfuellt === false ? false : k?.erfuellt === true ? true : null, grund: String(k?.grund || '').slice(0, 300), ...(k?.beleg ? { beleg: k.beleg } : {}), ...(lagen[i]?.gegenprobe ? { gegenprobe: lagen[i].gegenprobe } : {}), ...(k?.fundstelle ? { fundstelle: String(k.fundstelle).slice(0, 300) } : {}) })) };
}
// Prüferbericht in den Arbeitsverlauf (nur dorthin, nie in Auftragsdateien). Regler laut Chatverhalten, falls eingeschaltet.
export async function berichtPosten(pid: string, folder: string, id: string, v: Pruefung, diffVon: string, diffBis: string, abschluss: string) {
  let dateien: string[] = [];
  if (diffVon && diffBis) { try { dateien = (await haupt.git(folder, ['diff', '--name-only', diffVon + '..' + diffBis], 30000)).split(/\r?\n/).map((x) => x.trim()).filter(Boolean); } catch { /* ohne Dateiliste */ } }
  const it = plan.loadPlan(folder).items.find((x) => x.id === id);
  const r = berichtRegler(); post(pid, bericht.bauen(bericht.daten(id, it, v, plan.readDoc(folder, id), dateien, abschluss), r.fach, r.laenge));
}
export function measure(folder: string, c: RunCur, it: plan.Item | null): lernen.Messung {
  const e = it?.schaetzung; const k = e?.kosten || null; const roh = k?.roh || k;
  const win = usage.sumWindow(haupt.llDir(), c.start - 2000, Date.now() + 2000, (ts, g) => haupt.fremdePlaner.some((f) => f.group === g && ts >= f.from && ts <= f.to));
  const sess = c.inTok + c.outTok; const useWin = win.tok > 0; // auch bei gleichzeitigen Chats das LiteLLM Fenster nehmen (dann als Obergrenze, unscharf), sonst bliebe ein Direktlauf bei 0 Tokens
  const m: lernen.Messung = {
    id: c.itemId, art: it?.art || 'feature', modus: c.modus || 'orchestrator', profil: it ? profile.effektiv(it) : undefined, at: new Date().toISOString(),
    schaetzung: roh ? { tokMin: roh.tokensMin || 0, tokMax: roh.tokensMax || 0, tokErw: Math.round(((roh.tokensMin || 0) + (roh.tokensMax || 0)) / 2), usd: roh.erw || 0, secMin: roh.secMin || 0, secMax: roh.secMax || 0, risiko: Number(e.problemrisiko) || 0, planer: String(e.planer || '') } : null,
    ist: { tok: useWin ? win.tok : sess, usd: useWin ? win.cost : 0, netSec: Math.round(c.netMs / 1000), waitSec: Math.round(c.waitMs / 1000), turns: c.turns, calls: win.req, roles: useWin ? win.roles : {}, quelle: useWin ? 'litellm' : 'sitzung', wer: { abo: (c.wer || []).filter((e) => e.abo).map((e) => ({ rolle: e.rolle, abo: e.abo as string, rueckfall: false, nachZugang: !!e.nachZugang })).concat((c.wer || []).filter((e) => e.rueckfall).map((e) => ({ rolle: e.rolle, abo: '', rueckfall: true, nachZugang: false }))), litellm: useWin ? Object.values(win.modelle) : [] } },
    angezeigt: k ? { tokMin: k.tokensMin || 0, tokMax: k.tokensMax || 0, secMin: k.secMin || 0, secMax: k.secMax || 0 } : undefined,
    unscharf: c.other || !useWin, grund: c.other ? 'andere Chats liefen gleichzeitig, gezählt ist alles im Zeitfenster (Obergrenze)' : !useWin ? 'kein Eintrag in usage.jsonl, nur Hauptsitzung gezählt' : win.skipped.req ? win.skipped.req + ' Planeraufrufe des Nutzers (' + win.skipped.tok + ' Tokens) herausgerechnet' : undefined,
  };
  try { lernen.append(folder, m); } catch { /* Messung verloren, Lauf trotzdem fertig */ }
  if (it) { const pl = plan.loadPlan(folder); const x = pl.items.find((y) => y.id === it.id); if (x) { x.schaetzung = { ...(x.schaetzung || {}), ist: m.ist, istUnscharf: m.unscharf }; plan.savePlan(folder, pl); } }
  return m;
}
// Schätzung gegen Messung je Vorhaben (neueste zuerst), für den ausklappbaren Reiter in Vorhabenliste und Dashboard
export function messungenView(folder: string, pl: plan.Plan) {
  return lernen.read(folder).slice(-15).reverse().map((m) => {
    const it = pl.items.find((x) => x.id === m.id); const sp = m.angezeigt || (m.schaetzung ? { tokMin: m.schaetzung.tokMin, tokMax: m.schaetzung.tokMax, secMin: m.schaetzung.secMin, secMax: m.schaetzung.secMax } : null);
    return { id: m.id, titel: it?.titel || m.id, art: m.art, modus: m.modus || 'orchestrator', at: m.at, unscharf: m.unscharf, verworfen: !!m.verworfen, grund: m.grund || '', schaetzung: sp ? { ...sp, usd: m.schaetzung?.usd || 0 } : null, ist: { tok: m.ist.tok, usd: m.ist.usd, netSec: m.ist.netSec, waitSec: m.ist.waitSec, turns: m.ist.turns, calls: (m.ist as any).calls || 0, quelle: m.ist.quelle, wer: (m.ist as any).wer || null } };
  });
}
// Pfad des Worktrees, in dem ein Zweig ausgecheckt ist (leer, wenn keiner)
export async function worktreeOf(repo: string, branch: string): Promise<string> {
  try {
    const out = await haupt.git(repo, ['worktree', 'list', '--porcelain']);
    let cur = '';
    for (const l of out.split(/\r?\n/)) { if (l.startsWith('worktree ')) cur = l.slice(9).trim(); else if (l.trim() === 'branch refs/heads/' + branch) return cur; }
  } catch { /* kein Worktree */ }
  return '';
}