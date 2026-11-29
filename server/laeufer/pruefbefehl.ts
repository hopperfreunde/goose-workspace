// Prüfbefehl retten statt dreimal scheitern lassen.
//
// Ein Abnahmekommando gehört zum Plan, nicht zur Arbeit des Pakets. Steht dort ein Pfad ins
// Hauptrepository oder ein Werkzeug, das es hier nicht gibt, ist das kein Codefehler. Früher
// bekam der Umsetzer genau das dreimal vorgehalten und versuchte jedes Mal, einen fremden
// Ordner zum Laufen zu bringen (Vorhaben Nr. 5). Deshalb gibt es hier zwei Handgriffe:
//
//   berichtigen  agentctl schreibt Pfad und Werkzeug auf das um, was es hier gibt
//   überspringen bleibt der Befehl unausführbar, gilt er als unbrauchbar, und der Prüfer
//                beurteilt den Inhalt
//
// Keiner der beiden verbraucht einen Versuch. Erst wenn beides nicht hilft, zählt es.
import * as ablauf from '../ablauf.ts';
import { erklaerung, hinweiseVon, type Art } from './abnahmefehler.ts';

export type Umgebung = {
  pid: string;
  A: (...args: string[]) => Promise<{ out: string }>;
  post: (pid: string, text: string) => void;
  weg: () => boolean; // der Lauf wurde angehalten
};

export type StartSicht = { worktree?: string; art?: string; grund?: string; versuch?: number };

export function rettung(u: Umgebung) {
  const { pid, A, post, weg } = u;
  const start = async (pk: string): Promise<StartSicht | null> => ablauf.lastJsonLine((await A('start', pk)).out);

  const berichtigen = async (pk: string, art: Art, grund: string, wann: string): Promise<boolean> => {
    post(pid, 'ℹ ' + pk + ': ' + erklaerung(art, grund) + ' Ich berichtige den Prüfbefehl' + (wann ? ' ' + wann : '') + ', das kostet keinen Umsetzerschritt.');
    const rp = await A('befehl-reparieren', pk);
    if (weg()) return false;
    const h = hinweiseVon(rp.out);
    const geaendert = /GEAENDERT=ja/.test(rp.out);
    if (geaendert && h) post(pid, 'ℹ ' + pk + ' Prüfbefehl berichtigt: ' + h + '.');
    return geaendert;
  };

  const ueberspringen = async (pk: string, art: Art, grund: string): Promise<void> => {
    await A('befehl-ueberspringen', pk, '--grund', (art + ': ' + grund).slice(0, 300));
    post(pid, '⚠ ' + pk + ': Der Prüfbefehl lässt sich hier nicht ausführen. Er wird übersprungen, der Prüfer beurteilt die Arbeit inhaltlich.');
  };

  // Vor dem Start: kann der Befehl hier überhaupt laufen? Sonst berichtigen, dann neu starten.
  const vorStart = async (pk: string, art: Art, grund: string): Promise<StartSicht | null> => {
    await berichtigen(pk, art, grund, 'vor dem Start');
    if (weg()) return null;
    const sx = await start(pk);
    if (weg()) return null;
    if (sx?.worktree) return sx;
    await ueberspringen(pk, art, grund);
    if (weg()) return null;
    const sx2 = await start(pk);
    if (weg()) return null;
    return sx2?.worktree ? sx2 : null;
  };

  // Nach einem gescheiterten check: erst berichtigen, dann prüfen. Bleibt der Befehl kaputt,
  // entscheidet der Prüfer. Neu geprüft wird nur nach einer Änderung, sonst liefe ein Befehl,
  // der in die Zeitgrenze läuft, ein zweites Mal fünfzehn Minuten ohne Nutzen.
  const nachCheck = async (pk: string, art: Art, grund: string): Promise<{ ok: boolean; out: string }> => {
    const geaendert = await berichtigen(pk, art, grund, '');
    if (weg()) return { ok: false, out: '' };
    if (geaendert) {
      const ch = await A('check', pk);
      if (weg()) return { ok: false, out: '' };
      if (/ERGEBNIS=PASS/.test(ch.out)) return { ok: true, out: ch.out };
    }
    await ueberspringen(pk, art, grund);
    if (weg()) return { ok: false, out: '' };
    const ch = await A('check', pk);
    if (weg()) return { ok: false, out: '' };
    return { ok: /ERGEBNIS=PASS/.test(ch.out), out: ch.out };
  };

  return { start: vorStart, check: nachCheck };
}
