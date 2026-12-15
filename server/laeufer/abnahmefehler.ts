// Abnahmefehler unterscheiden: Ein kaputter Prüfbefehl ist kein Codefehler.
//
// agentctl meldet bei check, selbsttest, merge und start die Art des Fehlers:
//   code     die Arbeit des Pakets, der Versuch zählt
//   abnahme  das Kommando passt nicht zum Arbeitsordner (falscher Pfad, fehlende Datei)
//   umgebung Werkzeug fehlt oder die Zeitgrenze wurde gerissen
//
// Lehre aus Vorhaben Nr. 5: dort stand «cd <Arbeitsordner>/jarvis && …» im Plan, und der
// Umsetzer bekam dreimal den Fehler eines fremden Ordners vorgehalten, obwohl sein Code
// stimmte. Deshalb trennt der Ablauf die drei Arten. Hier stehen nur die kleinen Helfer,
// damit runner.ts lesbar bleibt.

export type Art = 'code' | 'abnahme' | 'umgebung';

export function artVon(out: string): Art {
  const m = /FEHLERART=(code|abnahme|umgebung)/.exec(out || '');
  return (m ? m[1] : 'code') as Art;
}

// Die erste Zeile, die den Fehler beschreibt, ohne die Schlüsselzeilen von agentctl.
export function grundVon(out: string): string {
  const z = (out || '').split(/\r\n|\r|\n/).map((l) => l.trim())
    .filter((l) => l && !/^(ERGEBNIS|STATUS|PRUEFER|DIFF_ZEILEN|FEHLERART|GEAENDERT|HINWEIS|ABNAHME|NICHT_GESTARTET|WARNUNG)=/.test(l));
  return z[0] || 'Abnahme fehlgeschlagen';
}

// Derselbe Grund, aber mit der eigentlichen Fehlerzeile. agentctl gibt bei einem gescheiterten Prüfbefehl mehrere
// Zeilen aus: erst «Kommando fehlgeschlagen: … (exit 1)», darunter den Schluss der Ausgabe. Die erste Zeile allein
// sagt nur, DASS es scheiterte – nicht warum. Der Prüfstand nahm bisher nur die erste und gab sie an den Hüter
// weiter; der las jede Nacht «node pruefen.mjs (exit 1)» und schlug deshalb immer dasselbe vor. Hier bleiben Anfang
// und Ende erhalten, einzeilig, damit der Text in ein Feld passt.
// Die Zeile, die den Fehler benennt. Bei einem Absturz steht sie mitten im Stapelaufruf («Error: brutto ist noch nicht
// umgesetzt»), während die letzten Zeilen nur «at …» und «Node.js v24.x» sind. Wer nur Anfang und Ende nimmt, reicht
// dem Hüter genau die nichtssagenden Zeilen weiter – er las deshalb jede Nacht «node pruefen.mjs (exit 1)» und schlug
// immer dieselbe Rundungsregel vor. Deshalb wird zuerst nach einer Zeile gesucht, die die Ursache nennt.
// Die geprüfte Zusicherung ist der beste Beleg («FEHLER brutto(999, 7) = 1068, erwartet 1069»), danach die Zeile
// eines Absturzes («Error: brutto ist noch nicht umgesetzt»). Die Zusammenfassung «PRUEFUNG FEHLGESCHLAGEN: 1 von 16»
// sagt nur, wie viele Fälle scheiterten, nicht welcher.
const ABWEICHUNG = /^FEHLER\b/;
const ABSTURZ = /^(Error|TypeError|RangeError|SyntaxError|ReferenceError|AssertionError|Zeitueberschreitung)\b/;

export function grundAusfuehrlich(out: string, letzte = 2, grenze = 400): string {
  const z = (out || '').split(/\r\n|\r|\n/).map((l) => l.trim())
    .filter((l) => l && !/^(ERGEBNIS|STATUS|PRUEFER|DIFF_ZEILEN|FEHLERART|GEAENDERT|HINWEIS|ABNAHME|NICHT_GESTARTET|WARNUNG)=/.test(l));
  if (!z.length) return 'Abnahme fehlgeschlagen';
  const kopf = z[0];
  const rest = z.slice(1).filter((l) => l !== kopf);
  const hinten = [...rest].reverse();
  const ursache = hinten.find((l) => ABWEICHUNG.test(l)) || hinten.find((l) => ABSTURZ.test(l));
  const auswahl = ursache ? [ursache] : rest.slice(-letzte);
  return [...new Set([kopf, ...auswahl])].join(' · ').slice(0, grenze);
}

export function istAbnahmeOderUmgebung(out: string): boolean {
  const a = artVon(out);
  return a === 'abnahme' || a === 'umgebung';
}

// Was der Nutzer lesen soll. Kurz, ohne Fachwörter, mit dem, was jetzt geschieht.
export function erklaerung(art: Art, grund: string): string {
  const g = String(grund || '').slice(0, 240);
  if (art === 'umgebung') return 'Dem Prüfbefehl fehlt in dieser Umgebung ein Werkzeug, oder er läuft in die Zeitgrenze (' + g + ').';
  if (art === 'abnahme') return 'Der Prüfbefehl passt nicht zum Arbeitsordner (' + g + ').';
  return g;
}

// Hinweise aus «befehl-reparieren» als ein Satz.
export function hinweiseVon(out: string): string {
  const h = (out || '').split(/\r\n|\r|\n/).filter((l) => l.startsWith('HINWEIS=')).map((l) => l.slice(8).trim());
  return h.slice(0, 3).join('; ');
}
