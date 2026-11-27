// Sichtpruefung der eigenen Oberflaeche ohne fremde Hilfe.
// Startet den eingebauten Browser der Werkstatt, oeffnet die laufende App, klickt sich
// durch Projekt und Reiter, legt Bilder ab und gibt den sichtbaren Text aus.
//
// Beispiele:
//   node tools/sicht.mjs
//   node tools/sicht.mjs --projekt "Goose WebUI Entwicklung" --reiter Abnahme
//   node tools/sicht.mjs --projekt "Goose WebUI Entwicklung" --reiter Abnahme --klick "Übernehmen" --bild nach-uebernehmen
//   node tools/sicht.mjs --pfad / --text
//
// Optionen:
//   --port 4777            Port der laufenden App (Standard 4777)
//   --projekt "Name"       Projekt in der linken Leiste oeffnen
//   --reiter "Name"        Reiter im Vorhaben-Panel oeffnen (Vorhaben, Organisator, Abnahme)
//   --klick "Text"         Weitere Klicks nach sichtbarem Text, mehrfach erlaubt
//   --pfad /               Statt der Startseite eine andere Adresse oeffnen
//   --bild name            Bild ablegen (mehrfach erlaubt, der Reihe nach)
//   --text                 Sichtbaren Text ausgeben (Standard: ja, gekuerzt)
//   --voll                 Vollen Text ausgeben
//   --warten 1500          Wartezeit nach jedem Klick in Millisekunden
//   --js "ausdruck"        Ausdruck im Seitenkontext auswerten und ausgeben
//   --sichtbar "Text"      Pruefen, ob ein Text sichtbar im Bild liegt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const hier = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.resolve(hier, '..');
const ORDNER = path.join(WURZEL, '.runtime', 'pruefung');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const roh = process.argv.slice(2);
const opt = { port: 4777, projekt: '', reiter: '', pfad: '/', klicks: [], bilder: [], text: true, voll: false, warten: 1500, js: [], sichtbar: [] };
for (let i = 0; i < roh.length; i++) {
  const a = roh[i];
  if (a === '--port') opt.port = Number(roh[++i]) || 4777;
  else if (a === '--projekt') opt.projekt = String(roh[++i] || '');
  else if (a === '--reiter') opt.reiter = String(roh[++i] || '');
  else if (a === '--klick') opt.klicks.push(String(roh[++i] || ''));
  else if (a === '--pfad') opt.pfad = String(roh[++i] || '/');
  else if (a === '--bild') opt.bilder.push(String(roh[++i] || 'bild'));
  else if (a === '--text') opt.text = true;
  else if (a === '--voll') opt.voll = true;
  else if (a === '--warten') opt.warten = Number(roh[++i]) || 1500;
  else if (a === '--js') opt.js.push(String(roh[++i] || ''));
  else if (a === '--sichtbar') opt.sichtbar.push(String(roh[++i] || ''));
}

fs.mkdirSync(ORDNER, { recursive: true });
const { WorkspaceBrowser } = await import('file:///' + path.join(WURZEL, 'server', 'browser.ts').replace(/ /g, '%20'));
const b = new WorkspaceBrowser({
  headless: true, breite: 1440, hoehe: 900, leerlaufMs: 120000,
  proxy: { erlaubteZiele: ['127.0.0.1:' + opt.port, 'localhost:' + opt.port] },
});

const stempel = () => new Date().toISOString().replace(/[:.]/g, '-');
const bild = async (name) => {
  const p = path.join(ORDNER, (name || stempel()) + '.png');
  fs.writeFileSync(p, await b.bild());
  console.log('BILD ' + p);
};
const klick = async (was) => {
  const r = await b.klickText(was, 0);
  console.log((r.ok ? 'OK   ' : 'FEHL ') + 'klick "' + was + '" -> ' + JSON.stringify(r));
  await sleep(opt.warten);
  return r.ok;
};
const sichtbar = async (wort) => {
  const r = await b.js(
    '(() => { const w = ' + JSON.stringify(wort) + ';' +
    " const alle = [...document.querySelectorAll('*')].filter((e) => (e.textContent || '').toUpperCase().includes(w.toUpperCase()));" +
    ' const kleinste = alle.sort((a, c) => (a.textContent || "").length - (c.textContent || "").length)[0];' +
    ' if (!kleinste) return JSON.stringify({ da: false });' +
    ' const r = kleinste.getBoundingClientRect(); const st = getComputedStyle(kleinste);' +
    ' return JSON.stringify({ da: true, tag: kleinste.tagName, x: Math.round(r.left), y: Math.round(r.top), b: Math.round(r.width), h: Math.round(r.height), sicht: st.visibility + "/" + st.display + "/" + st.opacity }); })()'
  );
  console.log('SICHTBAR "' + wort + '" -> ' + r);
};

try {
  const ziel = /^https?:/i.test(opt.pfad) ? opt.pfad : 'http://127.0.0.1:' + opt.port + (opt.pfad.startsWith('/') ? opt.pfad : '/' + opt.pfad);
  await b.navigieren(ziel);
  await sleep(2500);
  if (opt.projekt) await klick(opt.projekt);
  if (opt.reiter) {
    if (!(await klick('Vorhaben'))) console.log('Hinweis: der Vorhaben-Reiter liess sich nicht oeffnen');
    await klick(opt.reiter);
  }
  for (const k of opt.klicks) await klick(k);
  for (const a of opt.js) console.log('JS ' + a + ' -> ' + JSON.stringify(await b.js(a)));
  for (const w of opt.sichtbar) await sichtbar(w);
  for (const n of opt.bilder) await bild(n);
  if (opt.text) {
    const t = await b.text();
    console.log('--- TEXT (' + t.length + ' Zeichen) ---');
    console.log(opt.voll ? t : t.slice(0, 3000));
  }
} catch (e) {
  console.log('FEHLER ' + (e && e.message ? e.message : e));
} finally {
  await Promise.race([b.stop(), sleep(3000)]);
  console.log('fertig');
  process.exit(0);
}
