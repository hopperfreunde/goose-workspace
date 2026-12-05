// Direkt senden: eine Nachricht aus der Warteschlange ohne Umweg in den Agenten bringen.
//
// Zwei Wege, beide ohne einen laufenden Werkzeugaufruf zu zerstoeren, solange es geht:
//
// senden()      Der freundliche Weg. Die Nachricht wird ueber Gooses eigene Steuerung in den laufenden
//               Durchgang geschoben (steer). Goose nimmt sie sofort an und der Agent liest sie beim naechsten
//               Schritt. Laeuft gerade ein Werkzeug (ein Bau, ein Unteragent), wird es NICHT abgebrochen;
//               gelesen wird die Nachricht, sobald der Schritt zu Ende ist.
//
// unterbrechen() Der harte Weg, den der Nutzer ausdruecklich waehlt. Der laufende Schritt wird abgebrochen
//               (Goose cancel), damit der Agent die Nachricht sofort liest. Sie kommt mit einem kurzen Hinweis
//               an, dass sein Schritt unterbrochen wurde und er pruefen soll, ob seine letzte Aktion
//               vollstaendig abgeschlossen ist. Danach entscheidet der Agent selbst: Nachricht nur zur
//               Kenntnis nehmen, die Aufgabe aendern oder sie sofort beantworten.
//
// Beides endet spaetestens nach FRIST_MS, damit die Oberflaeche eine feste Zusage hat.
export const FRIST_MS = 30_000;
const TAKT_MS = 700;
// So lange darf das Anhalten hoechstens dauern; danach wird nichts abgebrochen, sondern nur eingereiht.
const HALT_FRIST_MS = 15_000;

export type Anschluss = {
  L: (id: string) => any;
  goose: { steer: (sessionId: string, runId: string, text: string) => Promise<any> };
  cancel: (sessionId: string) => void;
  runPrompt: (c: any, text: string) => Promise<any>;
  log: (text: string) => void;
};

// weg: durchgang = die Nachricht startet einen neuen Durchgang
//      eingefuegt = sie liegt im laufenden Durchgang und wird beim naechsten Schritt gelesen
//      unterbrochen = der laufende Schritt wurde abgebrochen und der Agent liest sie jetzt
//      spaeter = Goose nimmt gerade nichts an; die Nachricht bleibt in der Warteschlange
export type Ergebnis = { weg: 'durchgang' | 'eingefuegt' | 'unterbrochen' | 'spaeter'; ms: number; messageId?: string; meldung: string };

// Ein Fehler, der nur heisst «der Lauf ist noch nicht so weit», ist einen neuen Versuch wert.
// Alles andere (etwa eine falsche Laufkennung) wird sofort gemeldet, statt 30 Sekunden zu warten.
const voruebergehend = (text: string) => /no active run|expected active run|startet gerade|not ready|try again/i.test(text);

const warte = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

// Der Hinweis, mit dem eine unterbrochene Nachricht beim Agenten ankommt. Er sagt ihm, was passiert ist,
// und laesst ihm alle drei Wege offen: weiterarbeiten wie bisher, die Aufgabe aendern oder sofort antworten.
export const HINWEIS = '[Dein laufender Durchgang wurde auf meine Anweisung unterbrochen, damit du diese Nachricht sofort liest. '
  + 'Pruefe kurz, ob deine letzte Aktion vollstaendig abgeschlossen ist. Entscheide dann: die Nachricht nur zur Kenntnis nehmen und '
  + 'wie bisher weiterarbeiten, die Aufgabe entsprechend aendern, oder sie sofort beantworten.]\n\n';

// Freundlicher Weg: einreihen, ohne etwas abzubrechen.
export async function senden(a: Anschluss, c: any, text: string, frist = FRIST_MS, start = Date.now()): Promise<Ergebnis> {
  const l = a.L(c.id);
  const rest = () => frist - (Date.now() - start);
  let letzterGrund = '';

  for (;;) {
    // Kein Durchgang offen: die Nachricht loest selbst einen aus. Das dauert nur Sekunden.
    if (!l.prompting) return durchgang(a, c, text, start);
    if (l.runId && c.session_id) {
      try {
        const r = await a.goose.steer(c.session_id, l.runId, text);
        const kennung = String(r?.messageId || r?.message_id || '') || undefined;
        return { weg: 'eingefuegt', ms: Date.now() - start, messageId: kennung, meldung: 'In den laufenden Durchgang eingefügt, der Agent liest sie beim nächsten Schritt' };
      } catch (e: any) {
        const grund = String(e?.message || e || '');
        if (!voruebergehend(grund)) { letzterGrund = grund; break; }
        letzterGrund = grund;
      }
    }
    if (rest() <= 0) break;
    await warte(Math.min(TAKT_MS, rest()));
  }

  if (letzterGrund) a.log('Direkt senden nicht möglich: ' + letzterGrund);
  return {
    weg: 'spaeter', ms: Date.now() - start,
    meldung: 'Der Durchgang nimmt gerade keine Nachricht an. Sie bleibt in der Warteschlange und geht beim nächsten Schritt raus',
  };
}

// Harter Weg: den laufenden Schritt abbrechen und die Nachricht sofort in den Agenten geben.
export async function unterbrechen(a: Anschluss, c: any, text: string): Promise<Ergebnis> {
  const start = Date.now();
  const l = a.L(c.id);
  // Laeuft nichts, gibt es auch nichts zu unterbrechen: dann ganz normal starten.
  if (!l.prompting || !c.session_id) return durchgang(a, c, text, start);

  a.log('Direkt senden mit Unterbrechung: ' + (c.title || c.id));
  try { a.cancel(c.session_id); } catch (e: any) { a.log('Anhalten fehlgeschlagen: ' + String(e?.message || e)); }

  const bis = Date.now() + HALT_FRIST_MS;
  while (Date.now() < bis && l.prompting) await warte(300);

  if (!l.prompting) {
    void a.runPrompt(c, HINWEIS + text);
    return { weg: 'unterbrochen', ms: Date.now() - start, meldung: 'Der laufende Schritt wurde abgebrochen, der Agent liest deine Nachricht jetzt' };
  }

  // Der Durchgang liess sich nicht anhalten: dann wenigstens einreihen, statt die Nachricht zu verlieren.
  // Die Frist laeuft dabei weiter, die ganze Sache endet also in jedem Fall nach 30 Sekunden.
  return senden(a, c, text, FRIST_MS, start);
}

function durchgang(a: Anschluss, c: any, text: string, start: number): Ergebnis {
  void a.runPrompt(c, text).catch((e: any) => a.log('Durchgang nicht gestartet: ' + String(e?.message || e)));
  return { weg: 'durchgang', ms: Date.now() - start, meldung: 'Sofort gesendet, der Agent beginnt mit deiner Nachricht' };
}
