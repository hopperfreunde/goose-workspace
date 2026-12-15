#!/usr/bin/env node
// Legt einen Chat in der Goose Weboberfläche an und wählt Rolle/Modell (Stufe) dafür.
// Aufruf:
//   node chat-anlegen.mjs --projekt "Goose WebUI Entwicklung" --titel "Tiefenlauf Nr. 1" --rolle rolle-mittel
//   node chat-anlegen.mjs ... --probe
// Weitere Schalter: --zweig (eigener Arbeitszweig chat/<id>), --rezept (Orchestrator-Rezeptchat),
// --port 4777, --db <pfad>, --token <token>, --zeit 90 (Sekunden warten auf die Sitzung)
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const wert = (n, d = null) => {
  const i = args.indexOf('--' + n);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d;
};
const flagge = (n) => args.includes('--' + n);

const port = wert('port', '4777');
const BASIS = 'http://127.0.0.1:' + port;
const DB = wert('db', '<App-Ordner>\\app\\data\\app.db');
const titel = wert('titel', '');
const rolle = wert('rolle', '');
const projekt = wert('projekt', '');
const probe = flagge('probe');
const zweig = flagge('zweig');
const rezept = flagge('rezept');
const warteSek = Number(wert('zeit', '90')) || 90;

function tokenAusDb() {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(DB, { readOnly: true });
    const z = db.prepare("select value from settings where key = 'appToken'").get();
    db.close();
    return z?.value || null;
  } catch {
    return null;
  }
}
const TOKEN = wert('token') || tokenAusDb();
if (!TOKEN) {
  console.error('Kein Token. Entweder --token angeben oder den Pfad der App-Datenbank mit --db prüfen.');
  process.exit(2);
}

async function hole(pfad) {
  const r = await fetch(BASIS + pfad, { headers: { 'x-token': TOKEN } });
  const t = await r.text();
  let d = null;
  try { d = JSON.parse(t); } catch { /* kein JSON */ }
  if (!r.ok) throw new Error((d && d.error) || 'HTTP ' + r.status + ': ' + t.slice(0, 200));
  return d;
}
async function sende(pfad, koerper, methode = 'POST') {
  const r = await fetch(BASIS + pfad, {
    method: methode,
    headers: { 'x-token': TOKEN, 'content-type': 'application/json' },
    body: JSON.stringify(koerper),
  });
  const t = await r.text();
  let d = null;
  try { d = JSON.parse(t); } catch { /* kein JSON */ }
  if (!r.ok) throw new Error((d && d.error) || 'HTTP ' + r.status + ': ' + t.slice(0, 300));
  return d || {};
}

const st = await hole('/api/state');
const norm = (s) => String(s || '').replace(/[\\/]+$/, '').toLowerCase();

function findeProjekt() {
  if (!projekt) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projekt)) {
    return (st.projects || []).find((p) => p.id === projekt) || null;
  }
  const treffer = (st.projects || []).filter((p) => norm(p.folder) === norm(projekt) || String(p.name).toLowerCase() === projekt.toLowerCase());
  if (treffer.length > 1) throw new Error('Der Name ist mehrdeutig, bitte die Projektkennung angeben: ' + treffer.map((p) => p.id + ' (' + p.name + ')').join(', '));
  return treffer[0] || null;
}

if (!titel) {
  console.error('Bitte --titel "Name des Chats" angeben.');
  process.exit(2);
}
const p = findeProjekt();
if (projekt && !p) {
  console.error('Kein Projekt gefunden für "' + projekt + '". Vorhanden: ' + (st.projects || []).map((x) => x.name).join(', '));
  process.exit(2);
}

// Rollen prüfen: im Chat sind nur die freien Stufen schnell, mittel, stark wählbar
let rollenListe = [];
try { rollenListe = (await hole('/api/rollen')).rollen || []; } catch { /* LiteLLM nicht erreichbar */ }
let rollenArt = '';
if (rolle) {
  const r = rollenListe.find((x) => x.name === rolle);
  if (!r) {
    console.error('Unbekannte Rolle "' + rolle + '". Wählbar: ' + rollenListe.map((x) => x.name).join(', '));
    process.exit(2);
  }
  rollenArt = String(r.art || '');
  if (rollenArt === 'rezept' && !rezept) {
    console.error('Die Rolle ' + rolle + ' gehört zu einem Rezept und ist in einem normalen Chat nicht wählbar.');
    console.error('Für Chats gedacht sind die Stufen: ' + rollenListe.filter((x) => x.art === 'frei').map((x) => x.name).join(', '));
    process.exit(2);
  }
}

console.log('Projekt: ' + (p ? p.name + ' (' + p.folder + ')' : 'loser Chat im Ordner ' + st.looseFolder));
console.log('Titel: ' + titel + ' | Rolle: ' + (rolle || 'Standard aus der Einstellung') + (zweig ? ' | eigener Arbeitszweig' : '') + (rezept ? ' | Rezeptchat' : ''));
if (probe) {
  console.log('Trockenlauf: nichts angelegt.');
  process.exit(0);
}

const angelegt = await sende('/api/chats', {
  projectId: p ? p.id : null,
  title: titel,
  ...(zweig ? { branch: true } : {}),
  ...(rezept ? { recipe: true } : {}),
});
const chat = angelegt.chat || {};
if (!chat.id) {
  console.error('Der Chat wurde nicht angelegt: ' + JSON.stringify(angelegt).slice(0, 300));
  process.exit(1);
}
console.log('Angelegt: ' + chat.id + (chat.folder ? ' in ' + chat.folder : ''));

// Die Sitzung entsteht in einer Warteschlange; erst danach nimmt der Chat Einstellungen an
let sitzung = chat.session_id || '';
const ende = Date.now() + warteSek * 1000;
while (!sitzung && Date.now() < ende) {
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const v = await hole('/api/chats/' + chat.id);
    sitzung = v.chat?.session_id || '';
    if (v.live?.error) {
      console.error('Die Sitzung meldet einen Fehler: ' + v.live.error);
      break;
    }
  } catch { /* noch nicht bereit */ }
}
if (!sitzung) {
  console.error('Die Sitzung war nach ' + warteSek + ' s nicht bereit. Der Chat steht, die Rolle ist noch nicht gesetzt.');
  process.exit(1);
}
console.log('Sitzung: ' + sitzung);

if (rolle) {
  await sende('/api/chats/' + chat.id + '/config', { configId: 'model', value: rolle });
  const v = await hole('/api/chats/' + chat.id);
  const opt = (v.live?.configOptions || []).find((o) => o.id === 'model');
  const jetzt = opt?.currentValue || '';
  if (jetzt && jetzt !== rolle) {
    console.error('Gesetzt wurde "' + rolle + '", die Sitzung meldet aber "' + jetzt + '".');
    process.exit(1);
  }
  console.log('Rolle gesetzt: ' + rolle + (jetzt ? ' (von der Sitzung bestätigt)' : ' (angenommen, Bestätigung fehlt)'));
}

console.log('Fertig. Der Chat erscheint in der Seitenleiste' + (p ? ' unter ' + p.name : '') + '.');
