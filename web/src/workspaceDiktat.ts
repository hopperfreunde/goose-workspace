/* Brücke zwischen der Diktierleiste im Hauptchat und dem stückweisen Diktat (diktatStueckel.ts):
   Pegel für die Wellenlinie, fortlaufendes Anhängen in den Entwurf und die Zustände rec und transcribing.
   Aus workspace.ts herausgelöst, damit die Altdatei nicht weiter wächst. */

import { stueckelStarten, anhaengen, teileSatz, type Stueckel } from './diktatStueckel.ts';
import { serverSender } from './diktatAufnahme.ts';
import { micLevels } from './Diktat';

// Was der Hauptchat dem Diktat zur Verfügung stellt.
export type DiktatUmgebung = {
  entwerfen: () => string;                        // aktueller Text im Eingabefeld
  setzen: (text: string) => void;                 // Text ins Eingabefeld schreiben
  notify: (text: string) => void;                 // kurzer Hinweis in der Oberfläche
  zustand: (z: Record<string, unknown>) => void;  // rec, recStart, transcribing
  beiEnde?: () => void;                           // nach dem letzten Stück aufräumen
};

// Was der Hauptchat behält, um das Diktat zu beenden oder zu verwerfen.
export type DiktatGriff = { stop: () => void; abbrechen: () => void };

// Pegel für die Wellenlinie: Lautstärke alle 50 ms direkt in die Balken, ohne React Zustand.
function pegelAn(stream: MediaStream) {
  let actx: any = null; let timer = 0;
  try {
    actx = new ((window as any).AudioContext || (window as any).webkitAudioContext)();
    const an = actx.createAnalyser(); an.fftSize = 1024; actx.createMediaStreamSource(stream).connect(an);
    const lv = new Float32Array(an.fftSize);
    timer = window.setInterval(() => { an.getFloatTimeDomainData(lv); let q = 0; for (let i = 0; i < lv.length; i++) q += lv[i] * lv[i]; micLevels.cb?.(Math.sqrt(q / lv.length)); }, 50);
  } catch { /* Aufnahme geht auch ohne Pegelanzeige */ }
  return () => { clearInterval(timer); try { actx && actx.close(); } catch { /* schon zu */ } };
}

export async function diktatStarten(u: DiktatUmgebung): Promise<DiktatGriff> {
  let verworfen = false;
  // Der noch offene Satz am Ende des letzten Blocks. Er bleibt außerhalb des Eingabefelds und wird beim
  // nächsten Block mitgeschickt, damit der Übergang zwischen zwei Aufnahmen als ein Satz bereinigt wird.
  let rest = '';
  // Jede Anfrage nimmt den offenen Satz mit; der Server gibt ihn bereinigt mit zurück.
  const senden = (pfad: string, body: any) => serverSender(pfad, rest ? { ...body, rest } : body);
  const a: Stueckel = await stueckelStarten({
    senden,
    beiText: (t) => {
      if (verworfen) return;
      const teile = teileSatz(String(t || ''));
      if (teile.fertig) u.setzen(anhaengen(u.entwerfen(), teile.fertig));
      rest = teile.rest;
      // Wächst der offene Satz zu weit, wird er doch eingesetzt, damit beim Sprechen nichts hängt.
      if (rest.length > 320) { u.setzen(anhaengen(u.entwerfen(), rest)); rest = ''; }
    },
    beiFehler: (e) => { if (!verworfen) u.notify(e.message || 'Ein Stück des Diktats ist fehlgeschlagen'); }
  });
  const pegelAus = pegelAn(a.stream);
  u.zustand({ rec: true, recStart: Date.now() });

  a.fertig.then((r) => {
    // Der letzte offene Satz gehört noch in den Entwurf, sonst fehlt das Ende des Diktats.
    if (!verworfen && rest) { u.setzen(anhaengen(u.entwerfen(), rest)); rest = ''; }
    pegelAus();
    u.zustand({ rec: false, transcribing: false });
    u.beiEnde?.();
    if (!verworfen && !r.stuecke && !r.fehler) u.notify('Es wurde keine Sprache erkannt');
  }).catch(() => { pegelAus(); u.zustand({ rec: false, transcribing: false }); u.beiEnde?.(); });

  return {
    // Aufnahme beenden; das letzte Stück wird noch abgeschrieben, solange läuft die Leiste "Wird abgeschrieben".
    stop: () => { u.zustand({ rec: false, transcribing: true }); a.stop(); },
    abbrechen: () => { verworfen = true; a.abbrechen(); }
  };
}
