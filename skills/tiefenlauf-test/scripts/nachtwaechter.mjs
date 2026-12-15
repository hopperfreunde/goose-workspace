// Nachtwächter: hält einen Vorhabenlauf in Gang, bis die Liste abgearbeitet ist.
//
//   node nachtwaechter.mjs --projekt "Agenten Strukturverbesserung"
//        [--takt 4] [--stille 25] [--bis 08:00] [--max-runden 240] [--trocken]
//        [--ausschalten] [--vorlauf 120]   (Rechner nach dem Bericht herunterfahren)
//        [--app http://127.0.0.1:4777] [--litellm http://127.0.0.1:4000]
//        [--litellm-env <pfad>] [--aus <ordner für Protokolle>]
//
// Regeln: solange Vorhaben offen sind, wird der Lauf angestoßen; steht er, wird er neu gestartet;
// hängt er, wird nach einer Leiter eingegriffen (aufräumen, Stopplinie lösen, Direktlauf);
// sind alle Vorhaben erledigt oder alle Zugänge gesperrt, beendet er sich selbst.

import fs from 'node:fs';
import path from 'node:path';
import { APP, tokenAusDb, hole, projektFinden } from './app-api.mjs';
import { vorhabenLesen, naechstes, stateLesen, logAlter, logTropfen } from './laufstand.mjs';
import { schlafe, starten, sofortAnhalten, stopplinieLoesen, steuerungAblauf, aufraeumen, profilSetzen, schluesselPruefen, ausschalten, allesBeenden, rueckfrageLoesen } from './eingriff.mjs';
import { berichtSchreiben } from './bericht.mjs';

const argv = process.argv.slice(2);
const opt = (name, vorgabe) => {
  const i = argv.indexOf('--' + name);
  if (i < 0) return vorgabe;
  const w = argv[i + 1];
  return w && !w.startsWith('--') ? w : true;
};

const projektSuche = opt('projekt', '');
if (!projektSuche) { console.error('Bitte --projekt angeben.'); process.exit(2); }
const takt = Number(opt('takt', 4)) || 4;
const stilleMin = Number(opt('stille', 25)) || 25;
const maxRunden = Number(opt('max-runden', 240)) || 240;
const bis = String(opt('bis', '08:00'));
const trocken = !!opt('trocken', false);
const ausschaltenAn = !!opt('ausschalten', false);
const vorlaufSek = Number(opt('vorlauf', 120)) || 120;
const app = String(opt('app', APP));
const litellm = String(opt('litellm', 'http://127.0.0.1:4000'));
const envDatei = String(opt('litellm-env', (process.env.LITELLM_DIR || (process.env.HOME || process.env.USERPROFILE || '.') + '/litellm') + '/.env'));
const ausOrdner = String(opt('aus', process.env.PROTOKOLL_ORDNER || ((process.env.HOME || process.env.USERPROFILE || '.') + '/goose-projekte/_protokolle')));
const tk = String(opt('token', '') || tokenAusDb());

const stempel = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const zettel = path.join(ausOrdner, 'nacht-' + stempel + '.log');
const erkenntnisDatei = path.join(ausOrdner, 'erkenntnisse-' + stempel + '.md');
const berichtDatei = path.join(ausOrdner, 'bericht-' + stempel + '.md');

function schreib(datei, text) {
  if (trocken) return;
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  fs.appendFileSync(datei, text, 'utf8');
}
const uhr = () => new Date().toLocaleString('de-DE', { hour12: false });
const sag = (text) => { const z = uhr() + '  ' + text; console.log(z); schreib(zettel, z + '\n'); };
const erkenntnis = (titel, koerper) => {
  const block = '\n## ' + uhr() + ' · ' + titel + '\n' + koerper.trim() + '\n';
  if (!trocken && !fs.existsSync(erkenntnisDatei)) {
    fs.mkdirSync(path.dirname(erkenntnisDatei), { recursive: true });
    fs.writeFileSync(erkenntnisDatei, '# Erkenntnisse aus dem Nachtlauf\n\nWas aufgefallen ist und was geholfen hat. Daraus werden Verbesserungen am Verfahren.\n', 'utf8');
  }
  schreib(erkenntnisDatei, block);
};

function endeZeit() {
  const [h, m] = bis.split(':').map((x) => Number(x) || 0);
  const t = new Date(); t.setHours(h, m, 0, 0);
  if (t.getTime() <= Date.now()) t.setDate(t.getDate() + 1);
  return t.getTime();
}

async function bericht(grund) {
  berichtSchreiben({ datei: berichtDatei, stempel, grund, stand, zettel, erkenntnisDatei, trocken, sag });
}

const stand = { projekt: null, runden: 0, eingriffe: 0, offen: [], naechstes: '', zustand: '', note: '', pakete: '', umsetzerlaeufe: null, ohneFortschritt: null };
let letzteErledigt = -1;
let letzterGriff = null;

async function griff(stufe, beschreibung, tu) {
  stand.eingriffe++;
  sag('Eingriff ' + stufe + ': ' + beschreibung);
  if (trocken) { sag('  -> Trockenlauf: nichts getan'); return; }
  try {
    const aus = await tu();
    if (aus) sag('  -> ' + String(aus).replace(/\s+/g, ' ').slice(0, 300));
  } catch (e) {
    sag('  -> fehlgeschlagen: ' + String(e.message || e).slice(0, 300));
    erkenntnis('Eingriff ' + stufe + ' scheiterte', '- Griff: ' + beschreibung + '\n- Fehler: `' + String(e.message || e).slice(0, 300) + '`');
  }
  letzterGriff = { stufe, beschreibung, zeit: Date.now() };
}

async function eineRunde() {
  stand.runden++;
  const vor = vorhabenLesen(stand.projekt.folder);
  stand.offen = vor.offen;
  const nex = naechstes(vor);
  stand.naechstes = nex ? nex.id : '';

  if (!vor.offen.length) return 'fertig';

  // billigste Abfrage: nur Zustand und Notiz je Projekt
  const alle = await hole(app, tk, '/api/plan/laeufe');
  const l = (alle.laeufe || {})[stand.projekt.id] || { zustand: 'ruht', nr: null, note: '' };
  stand.zustand = l.zustand; stand.note = l.note || '';

  const st = stateLesen(stand.projekt.folder, stand.naechstes);
  stand.pakete = st.da ? Object.entries(st.zaehler).map(([k, v]) => v + ' ' + k).join(', ') : 'noch kein Plan';
  stand.umsetzerlaeufe = st.umsetzerlaeufe ?? null;
  stand.ohneFortschritt = st.ohneFortschritt ?? null;
  const alter = logAlter(stand.projekt.folder, st.auftrag || stand.naechstes);

  // Fortschritt bemerken: erledigte Vorhaben zählen, Pakete im Plan mitzählen
  const fortschritt = vor.erledigt.length;
  if (fortschritt > letzteErledigt && letzteErledigt >= 0) {
    if (letzterGriff) erkenntnis('Griff hat gewirkt', '- Griff ' + letzterGriff.stufe + ' (' + letzterGriff.beschreibung + ')\n- Danach: ' + fortschritt + ' Vorhaben erledigt, Pakete ' + stand.pakete + '\n- Abstand: ' + Math.round((Date.now() - letzterGriff.zeit) / 60000) + ' Minuten');
    letzterGriff = null;
  }
  if (fortschritt > letzteErledigt) { letzteErledigt = fortschritt; stand.eingriffe = 0; } stand.wartend = 0;

  sag(
    'Runde ' + stand.runden + ' · Lauf ' + stand.zustand + (l.nr ? ' Nr. ' + l.nr : '') + (stand.note ? ' («' + stand.note.slice(0, 60) + '»)' : '') +
    ' · offen ' + vor.offen.length + (stand.naechstes ? ' (nächstes ' + stand.naechstes + ')' : ' (nichts startbar)') +
    ' · Pakete ' + stand.pakete +
    ' · Protokoll ' + (alter === null ? 'fehlt' : alter + ' Min alt'),
  );

  // Zugänge prüfen: beim Start, alle zehn Runden und wenn der Lauf untätig steht
  if (stand.runden === 1 || stand.runden % 10 === 0) {
    const s = await schluesselPruefen(litellm, envDatei);
    if (s.geprueft) {
      sag('Zugänge: ' + s.einzeln.map((x) => x.rolle.replace('rolle-', '') + ' ' + (x.code || 'x')).join(', '));
      if (s.tot) {
        erkenntnis('Zugänge gesperrt', '- LiteLLM: ' + (s.modelsOk ? 'erreichbar' : 'nicht erreichbar (' + s.modelsFehler + ')') + '\n- Rollen: ' + s.einzeln.map((x) => x.rolle + ' ' + (x.code || 'x')).join(', ') + '\n- Folge: Nachtlauf beendet sich, weil ohne Zugang jeder weitere Versuch nur Geld und Zeit kostet.');
        return 'gesperrt';
      }
    } else {
      sag('Zugänge: nicht geprüft (' + s.grund + ')');
    }
  }

  // Wartet der Lauf auf eine Antwort, antwortet der Waechter selbst, damit nachts nichts auf einen Menschen wartet.
  if (stand.zustand === 'wartet' && /wartet auf dich/i.test(stand.note)) {
    stand.wartend = (stand.wartend || 0) + 1;
    if (stand.wartend <= 2) {
      stand.eingriffe++;
      sag('Eingriff 1: Lauf wartet auf eine Antwort - der Waechter antwortet selbst');
      if (trocken) {
        sag('  -> Trockenlauf: nichts getan');
        return 'laeuft';
      }
      let aus = '';
      try {
        aus = await rueckfrageLoesen(app, tk, stand.projekt.id);
        sag('  -> ' + aus);
      } catch (e) {
        aus = 'Antwort fehlgeschlagen: ' + String(e.message || e).slice(0, 200);
        sag('  -> ' + aus);
      }
      erkenntnis('Lauf wartete auf eine Antwort', '- Notiz: ' + stand.note + '\n- Antwort des Waechters: ' + aus + '\n- Pruefen: war die Annahme richtig? Sie steht im Plan des Vorhabens.');
    } else {
      await griff(2, 'Antwort hat den Lauf nicht geloest: anhalten, aufraeumen, neu starten', async () => {
        await sofortAnhalten(app, tk, stand.projekt.id);
        await schlafe(8000);
        const a = aufraeumen(stand.projekt.folder);
        await starten(app, tk, stand.projekt.id);
        return a;
      });
      erkenntnis('Antwort loeste den Lauf nicht', '- Notiz: ' + stand.note + '\n- Griff: anhalten, aufraeumen, neu starten');
      stand.wartend = 0;
    }
    return 'laeuft';
  }

  if (stand.zustand === 'arbeitet' || stand.zustand === 'wartet') {
    if (alter !== null && alter >= stilleMin) {
      await griff(2, 'Lauf steht seit ' + alter + ' Minuten ohne Protokollzeile: sofort anhalten, aufräumen, neu starten', async () => {
        await sofortAnhalten(app, tk, stand.projekt.id);
        await schlafe(8000);
        const a = aufraeumen(stand.projekt.folder);
        await starten(app, tk, stand.projekt.id);
        return a;
      });
      erkenntnis('Stille im Lauf', '- Zustand: ' + stand.zustand + ', Protokoll ' + alter + ' Min alt\n- Pakete: ' + stand.pakete + '\n- Letzte Zeilen:\n' + logTropfen(stand.projekt.folder, st.auftrag || stand.naechstes, 5).map((z) => '  - ' + z.slice(0, 160)).join('\n') + '\n- Griff: anhalten, aufräumen, neu starten');
    }
    return 'laeuft';
  }

  // Der Lauf ruht, obwohl Vorhaben offen sind: anstoßen, bei Wiederholung eskalieren.
  const notiz = stand.note.toLowerCase();
  if (notiz.includes('stopplinie')) {
    await griff(3, 'Stopplinie hält den Lauf auf: Linie lösen und neu starten', async () => {
      await stopplinieLoesen(app, tk, stand.projekt.id);
      await starten(app, tk, stand.projekt.id);
      return 'Stopplinie gelöst';
    });
    erkenntnis('Stopplinie blockierte den Lauf', '- Notiz: ' + stand.note + '\n- Offen: ' + vor.offen.length + '\n- Griff: Linie gelöst (stopLinie an=false), Lauf neu gestartet');
    return 'laeuft';
  }
  if (notiz.includes('unfertiger auftrag')) {
    await griff(2, 'Ein unfertiger Auftrag liegt im Repository: aufräumen und neu starten', async () => {
      const a = aufraeumen(stand.projekt.folder);
      await starten(app, tk, stand.projekt.id);
      return a;
    });
    erkenntnis('Unfertiger Auftrag im Repository', '- Notiz: ' + stand.note + '\n- Griff: agentctl aufraeumen, dann neu gestartet');
    return 'laeuft';
  }
  if (!stand.naechstes) {
    // nichts startbar: Abhängigkeiten oder Blockaden
    const blockiert = vor.offen.map((i) => i.id + ' (abhängig von ' + ((i.abhaengig || []).join(', ') || '?') + ')').join('; ');
    if (stand.runden % 5 === 0) {
      erkenntnis('Nichts startbar', '- Offene Vorhaben: ' + blockiert + '\n- Notiz: ' + stand.note + '\n- Prüfen: sind die Abhängigkeiten erledigt oder verworfen?');
      return 'festgefahren';
    }
    return 'laeuft';
  }

  const stufe = stand.eingriffe + 1;
  if (stufe <= 1) {
    await griff(1, 'Lauf ruht, Vorhaben offen: anstoßen', async () => { await starten(app, tk, stand.projekt.id); return 'Start ausgelöst'; });
  } else if (stufe === 2) {
    await griff(2, 'Lauf kam nicht in Gang: anhalten, aufräumen, neu starten', async () => {
      await sofortAnhalten(app, tk, stand.projekt.id);
      await schlafe(8000);
      const a = aufraeumen(stand.projekt.folder);
      await starten(app, tk, stand.projekt.id);
      return a;
    });
    erkenntnis('Lauf kam nach dem Anstoßen nicht in Gang', '- Notiz: ' + stand.note + '\n- Pakete: ' + stand.pakete + '\n- Griff: anhalten, aufräumen, neu starten');
  } else if (stufe === 3) {
    await griff(3, 'Zweiter Fehlversuch: Steuerung auf Ablauf zwingen, Stopplinie lösen, neu starten', async () => {
      await steuerungAblauf(app, tk, stand.projekt.id);
      await stopplinieLoesen(app, tk, stand.projekt.id);
      await starten(app, tk, stand.projekt.id);
      return 'Steuerung ablauf, Stopplinie aus, Start ausgelöst';
    });
    erkenntnis('Ablauf startete auch nach dem Aufräumen nicht', '- Notiz: ' + stand.note + '\n- Griff: Steuerung auf ablauf, Stopplinie gelöst, neu gestartet');
  } else if (stufe === 4) {
    await griff(4, 'Dritter Fehlversuch: Vorhaben ' + stand.naechstes + ' auf Direktlauf (standard) umstellen', async () => {
      const a = profilSetzen(stand.projekt.folder, stand.naechstes, 'standard');
      await schlafe(1000);
      await starten(app, tk, stand.projekt.id);
      return a;
    });
    erkenntnis('Der Ablauf trug für ' + stand.naechstes + ' nicht, deshalb Direktlauf', '- Notiz: ' + stand.note + '\n- Pakete: ' + stand.pakete + '\n- Griff: profil standard gesetzt (Sicherung vorhaben.json.bak-nacht) und neu gestartet\n- Offen: der Direktlauf prüft nicht nach; das Ergebnis ist schwächer abgesichert');
  } else {
    erkenntnis('Aufgegeben nach vier Griffen', '- Notiz: ' + stand.note + '\n- Offen: ' + vor.offen.length + ', nächstes ' + stand.naechstes + '\n- Pakete: ' + stand.pakete + '\n- Letzte Zeilen:\n' + logTropfen(stand.projekt.folder, stand.naechstes, 8).map((z) => '  - ' + z.slice(0, 160)).join('\n'));
    return 'aufgeben';
  }
  return 'laeuft';
}

async function haupt() {
  if (!tk) { console.error('Kein App-Token gefunden. Bitte --token angeben.'); process.exit(2); }
  const p = await projektFinden(app, tk, projektSuche);
  stand.projekt = p;
  sag('Nachtwächter startet: ' + p.name + ' (' + p.folder + ') · Takt ' + takt + ' Min · Stille ' + stilleMin + ' Min · bis ' + bis + (trocken ? ' · TROCKENLAUF' : ''));
  const ende = endeZeit();
  let ergebnis = 'laeuft';
  while (Date.now() < ende && stand.runden < maxRunden && ergebnis === 'laeuft') {
    try {
      ergebnis = await eineRunde();
    } catch (e) {
      sag('Runde ' + stand.runden + ' scheiterte: ' + String(e.message || e).slice(0, 300));
      erkenntnis('Runde scheiterte', '- Fehler: `' + String(e.message || e).slice(0, 300) + '`');
    }
    if (ergebnis === 'laeuft' || ergebnis === 'festgefahren') {
      if (!trocken) await schlafe(takt * 60000);
      if (trocken) break;
      ergebnis = ergebnis === 'festgefahren' ? 'laeuft' : ergebnis;
    }
  }
  const gruende = { fertig: 'Alle Vorhaben der Liste sind erledigt.', gesperrt: 'Kein Zugang mehr über LiteLLM, alle Rollen gesperrt.', aufgeben: 'Vier Eingriffe hintereinander ohne Fortschritt.', laeuft: 'Zeit- oder Rundengrenze erreicht.' };
  await bericht(gruende[ergebnis] || ergebnis);
  if (ausschaltenAn && !trocken) {
    // Erst alles beenden, dann ausschalten: Lauf, Arbeitsordner, Ablaufprozesse, LiteLLM, Weboberflaeche.
    try {
      const schritte = await allesBeenden({ basis: app, tk, pid: stand.projekt.id, ordner: stand.projekt.folder });
      for (const s of schritte) sag('Vor dem Ausschalten: ' + s);
    } catch (e) {
      sag('Vor dem Ausschalten nicht alles beendet: ' + String(e.message || e).slice(0, 200));
    }
    sag(ausschalten(vorlaufSek, 'Nachtlauf beendet - Bericht liegt in ' + ausOrdner));
  }
  process.exit(ergebnis === 'fertig' ? 0 : ergebnis === 'gesperrt' ? 4 : ergebnis === 'aufgeben' ? 3 : 0);
}

haupt().catch((e) => { console.error('Nachtwächter abgebrochen: ' + (e && e.message ? e.message : e)); process.exit(5); });
