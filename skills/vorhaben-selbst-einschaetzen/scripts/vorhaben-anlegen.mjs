// Trägt Vorhaben in die Vorhabenliste eines Goose-Projektchats ein, ohne den Einschätzer.
// Aufruf: node vorhaben-anlegen.mjs --datei eintraege.json [--probe] [--port 4777] [--db <pfad>] [--token <token>]
//
// Die Eingabedatei enthält:
//   { "project": "<Projektkennung | Ordnername | Projektname>",
//     "entries": [ { art, titel, beschreibung, bereich, tags, schwere,
//                    abhaengig_von_neu: [0,1],
//                    schaetzung: { machbarkeit, rueckmeldung, problemrisiko, planer,
//                                  schritte: [ { titel, rolle, ein:[min,max], aus:[min,max] } ] } } ] }

import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const args = process.argv.slice(2);
const wert = (name, vorgabe = null) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : vorgabe;
};
const flagge = (name) => args.includes('--' + name);

const datei = wert('datei');
if (!datei) {
  console.error('Bitte eine Eingabedatei angeben: --datei eintraege.json');
  process.exit(2);
}
const port = wert('port', '4777');
const BASIS = 'http://127.0.0.1:' + port;
const DB = wert('db', '<App-Ordner>\\app\\data\\app.db');
const PROBE = flagge('probe');

let eingabe;
try {
  eingabe = JSON.parse(fs.readFileSync(datei, 'utf8').replace(/^\uFEFF/, ''));
} catch (e) {
  console.error('Die Eingabedatei ist nicht lesbar oder kein gültiges JSON: ' + e.message);
  process.exit(2);
}
const eintraege = Array.isArray(eingabe?.entries) ? eingabe.entries : [];
if (eintraege.length < 1 || eintraege.length > 8) {
  console.error('Es werden 1 bis 8 Einträge erwartet, gefunden: ' + eintraege.length);
  process.exit(2);
}
if (!eingabe.project) {
  console.error('Im Feld "project" fehlt die Projektkennung, der Ordnername oder der Projektname.');
  process.exit(2);
}

// Token: aus der Einstellung appToken der App-Datenbank, sonst per --token
function tokenAusDb() {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = require('node:sqlite'));
  } catch {
    return null;
  }
  try {
    const db = new DatabaseSync(DB, { readOnly: true });
    const zeile = db.prepare("select value from settings where key = 'appToken'").get();
    db.close();
    return zeile?.value || null;
  } catch {
    return null;
  }
}
const TOKEN = wert('token', null) || tokenAusDb();
if (!TOKEN) {
  console.error('Kein Token gefunden. Entweder --token <token> angeben oder den Pfad der App-Datenbank mit --db prüfen (' + DB + ').');
  process.exit(2);
}

async function hole(pfad) {
  const r = await fetch(BASIS + pfad, { headers: { 'x-token': TOKEN } });
  const t = await r.text();
  let d = null;
  try { d = JSON.parse(t); } catch { /* kein JSON */ }
  if (!r.ok) throw new Error((d && d.error) || ('HTTP ' + r.status + ': ' + t.slice(0, 300)));
  return d;
}

// Projekt bestimmen: Kennung direkt, sonst über Ordner oder Name aus /api/state
async function projektId() {
  const p = String(eingabe.project);
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p)) return p;
  const st = await hole('/api/state');
  const liste = st.projects || [];
  const norm = (s) => String(s || '').replace(/[\\/]+$/, '').toLowerCase();
  const treffer = liste.filter((x) => norm(x.folder) === norm(p) || String(x.name).toLowerCase() === p.toLowerCase());
  if (treffer.length === 1) return treffer[0].id;
  if (treffer.length > 1) throw new Error('Der Name ist mehrdeutig. Bitte die Projektkennung angeben: ' + treffer.map((x) => x.id + ' (' + x.name + ')').join(', '));
  throw new Error('Kein Projekt gefunden für "' + p + '". Vorhanden: ' + liste.map((x) => x.name + ' → ' + x.id).join(', '));
}

// Dauer wie die App rechnen, damit die eigene Zeitangabe und die Anzeige zusammenpassen
function sekunden(schritte, risiko) {
  const summe = schritte.reduce((a, s) => {
    const ein = Array.isArray(s.ein) ? s.ein : [s.ein, s.ein];
    const aus = Array.isArray(s.aus) ? s.aus : [s.aus, s.aus];
    return a + 15 + ein[0] / 1500 + aus[0] / 35;
  }, 0);
  const summeMax = schritte.reduce((a, s) => {
    const ein = Array.isArray(s.ein) ? s.ein : [s.ein, s.ein];
    const aus = Array.isArray(s.aus) ? s.aus : [s.aus, s.aus];
    return a + 15 + (ein[1] ?? ein[0]) / 1500 + (aus[1] ?? aus[0]) / 35;
  }, 0);
  const m = 1 / (1 - Math.min(Number(risiko) || 0, 0.8));
  return [Math.round(summe * m), Math.round(summeMax * m)];
}
const std = (s) => (s / 3600).toFixed(1) + ' Std';

// Prüfen und auf die Form der Annahme-Route bringen
const planer = String(eintraege[0]?.schaetzung?.planer || 'Claude (ohne Einschätzer)').slice(0, 200);
const probleme = [];
const bereit = eintraege.map((e, i) => {
  const nr = i + 1;
  const s = e?.schaetzung || {};
  const schritte = Array.isArray(s.schritte) ? s.schritte : [];
  if (!e?.titel) probleme.push('Eintrag ' + nr + ': titel fehlt');
  if (!e?.beschreibung) probleme.push('Eintrag ' + nr + ': beschreibung fehlt');
  if (e?.art === 'fehler' && !['blockiert', 'stoert', 'kosmetisch'].includes(e?.schwere)) probleme.push('Eintrag ' + nr + ': bei art "fehler" fehlt schwere');
  if (!schritte.length) probleme.push('Eintrag ' + nr + ': keine Schritte');
  if (!['machbar', 'vorbehalt', 'unklar'].includes(s.machbarkeit)) probleme.push('Eintrag ' + nr + ': machbarkeit muss machbar, vorbehalt oder unklar sein');
  if (!s.rueckmeldung) probleme.push('Eintrag ' + nr + ': rueckmeldung fehlt');
  const [a, b] = sekunden(schritte, s.problemrisiko);
  return {
    ...e,
    schaetzung: { ...s, planer },
    abhaengigNeu: Array.isArray(e.abhaengig_von_neu) ? e.abhaengig_von_neu : [],
    _dauer: [a, b],
  };
});

console.log('Projekt: ' + eingabe.project);
console.log('Einträge: ' + eintraege.length + ', Planer im Feld: ' + planer);
for (let i = 0; i < bereit.length; i++) {
  const e = bereit[i];
  const s = e.schaetzung;
  console.log('  ' + (i + 1) + '. ' + (e.titel || '(ohne Titel)') + ' — ' + s.machbarkeit + ', ' + std(e._dauer[0]) + ' bis ' + std(e._dauer[1]) + ', Risiko ' + s.problemrisiko + (e.abhaengigNeu.length ? ', abhängig von Position ' + e.abhaengigNeu.join(', ') : ''));
}
if (probleme.length) {
  console.error('\nBitte vor dem Senden beheben:');
  for (const p of probleme) console.error('  - ' + p);
  process.exit(1);
}

if (PROBE) {
  const pid = await projektId();
  const plan = await hole('/api/projects/' + pid + '/plan');
  const vorhanden = (plan.items || []).length;
  const hoechste = Math.max(0, ...(plan.items || []).map((i) => Number(String(i.id).slice(2)) || 0));
  console.log('\nProjekt erkannt: ' + pid);
  console.log('Liste erreichbar, vorhandene Einträge: ' + vorhanden + ', nächste freie Nummer: v-' + (hoechste + 1));
  console.log('Trockenlauf: nichts gesendet. Ohne --probe wird eingetragen.');
  process.exit(0);
}

const pid = await projektId();
const r = await fetch(BASIS + '/api/projects/' + pid + '/plan/accept', {
  method: 'POST',
  headers: { 'x-token': TOKEN, 'content-type': 'application/json' },
  body: JSON.stringify({ entries: bereit.map(({ _dauer, ...rest }) => rest) }),
});
const antwort = await r.text();
if (!r.ok) {
  console.error('Die Annahme wurde abgelehnt (HTTP ' + r.status + '): ' + antwort.slice(0, 600));
  process.exit(1);
}
let neu = null;
try { neu = JSON.parse(antwort); } catch { /* leer */ }
console.log('\nAngelegt: ' + ((neu && neu.created) || []).join(', '));

// Gegenprüfen, was tatsächlich in der Liste steht
const plan = await hole('/api/projects/' + pid + '/plan');
for (const i of plan.items || []) {
  if (!(neu?.created || []).includes(i.id)) continue;
  const s = i.schaetzung || {}; const k = s.kosten || {};
  console.log('  ' + i.id + ' | ' + i.titel + ' | ' + s.machbarkeit + ' | ' + std(k.secMin || 0) + ' bis ' + std(k.secMax || 0) + ' | abhängig: ' + ((i.abhaengig || []).join(', ') || 'keine') + ' | ' + s.planer);
}
