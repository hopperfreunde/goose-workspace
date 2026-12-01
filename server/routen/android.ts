// Routen der Android-Vorschau: Gerät starten, Bild ansehen, tippen, Projekt-App bauen und starten.
// Das Gerät ist eines für alle Projekte; das Projekt bestimmt nur, welche App darauf läuft.
import http from 'node:http';
import path from 'node:path';
import * as sdk from '../android/sdk.ts';
import * as geraet from '../android/geraet.ts';
import * as kino from '../android/kino.ts';
import * as bildstrom from '../android/bildstrom.ts';
import * as ffmpeg from '../android/ffmpeg.ts';
import * as bauen from '../android/bauen.ts';
import * as adb from '../android/adb.ts';
import * as pruefstand from '../pruefstand/index.ts';
import type { Haupt } from '../main.ts';
import { WEITER } from './weiter.ts';

// Der letzte Bau je Projekt laeuft im Hintergrund; die Oberflaeche fragt seinen Stand ab, statt zu warten.
type Bau = { laeuft: boolean; seit: number; schritte: string[]; ok: boolean; paket: string };
const bauStand = new Map<string, Bau>();

// Ob die App eines Projekts auf dem Geraet liegt, wird hoechstens einmal je Minute gefragt: die Antwort aendert
// sich selten, und jede Frage ist ein adb-Aufruf.
const geprueft = new Map<string, { paket: string; zeit: number }>();
async function paketAufGeraet(s: string, geraet: string, ordner: string): Promise<string> {
  const schluessel = geraet + '|' + ordner;
  const alt = geprueft.get(schluessel);
  if (alt && Date.now() - alt.zeit < 60000) return alt.paket;
  const paket = bauen.paketImProjekt(ordner);
  const da = paket ? await bauen.istInstalliert(s, geraet, paket) : false;
  const treffer = da ? paket : '';
  geprueft.set(schluessel, { paket: treffer, zeit: Date.now() });
  return treffer;
}

function sdkOrdner(): string | null {
  const s = sdk.richtetEin();
  return s.ordner;
}

async function erstesGeraet(s: string): Promise<string> {
  const d = await adb.adb(s, ['devices'], { zeit: 8000 });
  return adb.geraeteAus(d.text).serien.find((x) => x.startsWith('emulator-')) || '';
}

export async function routenAndroid(haupt: Haupt, req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
  if (parts[1] !== 'android') return WEITER;
  const s = sdkOrdner();
  const was = parts[2] || '';
  // Jede Anfrage dieser Seite ist ein Zeichen, dass jemand hinsieht: danach richtet sich, wann sich der
  // Emulator von selbst beendet (siehe geraet.ts, zehn Minuten Leerlauf).
  geraet.beruehren();

  if (was === 'stand' && m === 'GET') {
    const st = await geraet.stand(s);
    const geraetName = st.geraete.find((x) => x.startsWith('emulator-')) || '';
    const groesse = geraetName ? await kino.geraeteGroesse(s!, geraetName) : null;
    const p = url.searchParams.get('projekt');
    const pj = p ? haupt.db.project(p) : null;
    return haupt.json(res, 200, {
      ...st,
      geraet: geraetName,
      groesse,
      sende: geraetName ? kino.senderFuer(s!, geraetName).stand() : null,
      film: geraetName ? { ...ffmpeg.stand(), ...bildstrom.standFuer(geraetName) } : null,
      androidProjekt: pj ? bauen.istAndroidProjekt(pj.folder) : false,
      jdk: sdk.findeJdk(),
      bau: p ? bauStand.get(p) || null : null,
      zuletzt: pj ? (bauen.zuletztInstalliert(pj.folder) || (geraetName ? await paketAufGeraet(s!, geraetName, pj.folder).then((k) => (k ? { paket: k, zeit: 0 } : null)) : null)) : null,
      pruefstandLaeuft: !!pruefstand.stand().laeuft,
    });
  }

  if (was === 'start' && m === 'POST') {
    if (!s) throw haupt.httpError(409, 'Kein Android-SDK gefunden.');
    const r = await geraet.starten(s);
    if (!r.ok) throw haupt.httpError(409, r.meldung);
    // Der Start selbst kehrt sofort zurück; das Hochfahren dauert ein bis zwei Minuten. Im Hintergrund wird darauf
    // gewartet und der Sperrbildschirm weggenommen, damit die Vorschau ohne Handgriff ein Bild zeigt.
    void geraet.warteAufStart(s).then((w) => { if (!w.ok) console.log('Android: ' + w.meldung); });
    return haupt.json(res, 200, r);
  }

  if (was === 'stoppen' && m === 'POST') {
    if (!s) throw haupt.httpError(409, 'Kein Android-SDK gefunden.');
    return haupt.json(res, 200, await geraet.stoppen(s));
  }

  // Ein einzelnes Bild: Ersatz für Fenster ohne Videounterstützung und Grundlage für Beweisfotos.
  if (was === 'bild' && m === 'GET') {
    if (!s) throw haupt.httpError(409, 'Kein Android-SDK gefunden.');
    const g = await erstesGeraet(s);
    if (!g) throw haupt.httpError(409, 'Der Emulator läuft nicht.');
    const b = await geraet.bild(s, g);
    if (!b.ok) throw haupt.httpError(409, b.meldung);
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store', 'content-length': b.png.length });
    res.end(b.png); return;
  }

  // Die Bildfolge: ffmpeg macht aus der Geräteaufnahme einzelne JPEG-Bilder. Das zeigt jeder Browser, auch
  // wenn er keine Videos entschlüsseln kann (genau daran blieb die Fläche bisher schwarz).
  if (was === 'bildstrom' && m === 'GET') {
    if (!s) throw haupt.httpError(409, 'Kein Android-SDK gefunden.');
    const g = await erstesGeraet(s);
    if (!g) throw haupt.httpError(409, 'Der Emulator läuft nicht.');
    const ff = ffmpeg.finde();
    if (!ff) {
      void ffmpeg.sicherstellen();
      throw haupt.httpError(409, ffmpeg.stand().meldung || 'Die Bildhilfe (ffmpeg) fehlt und wird gerade geholt.');
    }
    res.writeHead(200, {
      'content-type': 'multipart/x-mixed-replace; boundary=rahmen',
      'cache-control': 'no-store', 'connection': 'keep-alive', 'x-geraet': g,
    });
    const ab = bildstrom.stromFuer(s, g, ff).anhaengen((jpg) => {
      try {
        res.write('--rahmen\r\nContent-Type: image/jpeg\r\nContent-Length: ' + jpg.length + '\r\n\r\n');
        res.write(jpg); res.write('\r\n');
      } catch { /* Fenster zu */ }
    });
    const ende = () => { ab(); try { res.end(); } catch { /* schon zu */ } };
    req.on('close', ende); res.on('close', ende);
    return;
  }

  // Der laufende Videostrom. Er wird nicht im Stück geliefert, sondern fortlaufend, bis das Fenster schließt.
  if (was === 'kino' && m === 'GET') {
    if (!s) throw haupt.httpError(409, 'Kein Android-SDK gefunden.');
    const g = await erstesGeraet(s);
    if (!g) throw haupt.httpError(409, 'Der Emulator läuft nicht.');
    const groesse = url.searchParams.get('groesse') || undefined;
    res.writeHead(200, { 'content-type': 'video/h264', 'cache-control': 'no-store', 'connection': 'keep-alive', 'x-geraet': g });
    const ab = kino.senderFuer(s, g, groesse).anhaengen((stueck) => { try { res.write(stueck); } catch { /* Fenster zu */ } });
    const ende = () => { ab(); try { res.end(); } catch { /* schon zu */ } };
    req.on('close', ende); res.on('close', ende);
    return;
  }

  if (was === 'logcat' && m === 'GET') {
    if (!s) throw haupt.httpError(409, 'Kein Android-SDK gefunden.');
    const g = await erstesGeraet(s);
    if (!g) throw haupt.httpError(409, 'Der Emulator läuft nicht.');
    const p = url.searchParams.get('projekt');
    const pj = p ? haupt.db.project(p) : null;
    const paket = pj ? bauen.zuletztInstalliert(pj.folder)?.paket || '' : '';
    return haupt.json(res, 200, { text: await bauen.logcat(s, g, paket) });
  }

  if (m !== 'POST') throw haupt.httpError(405, 'Methode nicht erlaubt');
  const b: any = await haupt.readBody(req);

  // Nur starten, nicht bauen: nach einem Neustart des Geraets soll die schon installierte App wieder auf den
  // Schirm kommen, damit die Vorschau nicht den Startbildschirm des Systems zeigt.
  if (was === 'appstarten') {
    const p = haupt.db.project(String(b.projekt || ''));
    if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
    if (!s) throw haupt.httpError(409, 'Kein Android-SDK gefunden.');
    const g = await erstesGeraet(s);
    if (!g) throw haupt.httpError(409, 'Der Emulator läuft nicht.');
    const paket = bauen.zuletztInstalliert(p.folder)?.paket || await paketAufGeraet(s, g, p.folder);
    if (!paket) return haupt.json(res, 200, { ok: false, text: 'Für dieses Projekt ist keine App installiert.' });
    const r = await bauen.starten(s, g, paket);
    if (r.ok) bauen.merkeStart(p.folder, paket);
    return haupt.json(res, 200, { ok: r.ok, text: r.meldung, paket });
  }

  // Bedienung: die Punkte kommen in Gerätepunkten, so wie das Gerät sie erwartet.
  if (was === 'tippen' || was === 'wischen' || was === 'text' || was === 'taste') {
    if (!s) throw haupt.httpError(409, 'Kein Android-SDK gefunden.');
    const g = await erstesGeraet(s);
    if (!g) throw haupt.httpError(409, 'Der Emulator läuft nicht.');
    let r: adb.Aus;
    if (was === 'tippen') r = await adb.tippen(s, g, Number(b.x) || 0, Number(b.y) || 0);
    else if (was === 'wischen') r = await adb.wischen(s, g, Number(b.x1) || 0, Number(b.y1) || 0, Number(b.x2) || 0, Number(b.y2) || 0, Number(b.ms) || 250);
    else if (was === 'text') r = await adb.schreiben(s, g, String(b.text || ''));
    else r = await adb.taste(s, g, String(b.code || ''));
    if (!r.ok) throw haupt.httpError(409, r.text || 'Die Eingabe kam nicht an.');
    return haupt.json(res, 200, { ok: true });
  }

  // Die App des Projekts bauen, installieren und starten. Das dauert Minuten, deshalb im Hintergrund.
  if (was === 'bauen' && m === 'POST') {
    const p = haupt.db.project(String(b.projekt || ''));
    if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
    if (!s) throw haupt.httpError(409, 'Kein Android-SDK gefunden.');
    if (!bauen.istAndroidProjekt(p.folder)) throw haupt.httpError(409, 'Im Projektordner liegt kein Android-Projekt mit Gradle-Wrapper.');
    const g = await erstesGeraet(s);
    if (!g) throw haupt.httpError(409, 'Der Emulator läuft nicht. Erst das Gerät starten.');
    const vorher = bauStand.get(p.id);
    if (vorher?.laeuft) return haupt.json(res, 200, { ok: true, text: 'Es läuft schon ein Bau.', bau: vorher });
    const lauf: Bau = { laeuft: true, seit: Date.now(), schritte: ['Bau gestartet: ' + path.basename(p.folder)], ok: false, paket: '' };
    bauStand.set(p.id, lauf);
    // Der Fortschritt geht in denselben Eintrag, den die Oberfläche alle vier Sekunden abfragt: die letzten Zeilen
    // bleiben stehen, ältere fallen weg, damit die Liste nicht endlos wächst.
    const mitschreiben = (t: string) => {
      const s2 = [...lauf.schritte, t].slice(-8);
      lauf.schritte = s2;
      bauStand.set(p.id, lauf);
    };
    bauen.aufsGeraet(p.folder, s, g, Array.isArray(b.zusatz) ? b.zusatz.map(String) : [], mitschreiben)
      .then((r) => { bauStand.set(p.id, { laeuft: false, seit: Date.now(), schritte: r.schritte, ok: r.ok, paket: r.paket }); })
      .catch((e) => { bauStand.set(p.id, { laeuft: false, seit: Date.now(), schritte: ['Abbruch: ' + e.message], ok: false, paket: '' }); });
    return haupt.json(res, 200, { ok: true, text: 'Der Bau läuft im Hintergrund.', bau: lauf });
  }

  throw haupt.httpError(404, 'Unbekannter Android-Aufruf');
}
