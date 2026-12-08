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

// Der Vorspann, mit dem jede nachgeschobene Nachricht beim Agenten ankommt.
//
// Ohne ihn liest der Agent beim Nachschieben nur den neuen Text und behandelt ihn als neuen Auftrag: er
// antwortet darauf und beendet seinen Durchgang, das laufende Vorhaben ist damit stillschweigend tot. Der
// Vorspann verlangt deshalb drei Dinge: den eigenen Stand nennen, den Rest des Vorhabens pruefen und dann
// bewusst entscheiden, ob die neue Information die Arbeit aendert, vorgezogen wird oder nur beantwortet wird.
// Danach soll der Durchgang weiterlaufen und nicht enden.
const KOPF = '[Hinweis vom System, nicht wörtlich beantworten: ';
const MITTE = 'Vergiss nicht, woran du gerade arbeitest. Sage in deiner nächsten Nachricht zuerst in einem Satz, '
  + 'an welchem Vorhaben und an welchem Schritt du gerade bist. Prüfe dann, welche Punkte davon noch nicht '
  + 'abgeschlossen sind, und entscheide bewusst, was jetzt gilt: (a) wie bisher weiterarbeiten und meine Nachricht '
  + 'nur vormerken, (b) das laufende Vorhaben nach meiner neuen Information ändern, (c) meine neue Information '
  + 'zuerst umsetzen und das alte Vorhaben danach fortsetzen, oder (d) meine Nachricht sofort beantworten, wenn '
  + 'sie keinen Aufschub duldet. Beende deinen Durchgang nicht, nur weil ich geschrieben habe: arbeite die offenen '
  + 'Punkte weiter ab, bis sie erledigt sind. Nenne am Ende kurz, was du entschieden hast und was noch offen ist.]\n\n';

// unterbrochen: der laufende Schritt wurde abgebrochen, der Agent muss außerdem prüfen, was davon fertig ist.
export function vorspann(unterbrochen = false): string {
  const lage = unterbrochen
    ? 'Dein laufender Schritt wurde auf meine Anweisung abgebrochen, damit du diese Nachricht sofort liest. '
      + 'Prüfe kurz, ob deine letzte Aktion vollständig abgeschlossen ist. '
    : 'Ich schreibe dir, während deine Aufgabe noch läuft. ';
  return KOPF + lage + MITTE;
}

// Rueckwaertsvertraeglich: derselbe Text wie frueher, jetzt mit der vollstaendigen Entscheidungsregel.
export const HINWEIS = vorspann(true);

// Der Vorspann ist eine Anweisung an den Agenten, kein Text des Nutzers. Meldet Goose eine nachgeschobene
// Nachricht mitsamt Vorspann zurueck, wird er hier wieder abgeschnitten: im Verlauf steht nur, was der Nutzer
// geschrieben hat. Ohne diese Stelle erscheint der Vorspann als Teil der eigenen Nachricht im Chat.
const ENDE = ']\n\n';
export function ohneVorspann(text: string): string {
  const t = String(text || '');
  if (!t.startsWith(KOPF)) return t;
  const ende = t.indexOf(ENDE);
  return ende < 0 ? t : t.slice(ende + ENDE.length).replace(/^\r?\n/, '');
}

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
        const r = await a.goose.steer(c.session_id, l.runId, vorspann() + text);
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
    void a.runPrompt(c, vorspann(true) + text);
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
