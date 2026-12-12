// Schleifenbremse (Meta-Harness, Aufgabe 4).
// Warum: Ein Läufer kann sich in einer teuren Schleife verrennen, etwa wenn er denselben fehlerhaften Aufruf
// wiederholt oder mit wechselnden Argumenten immer dasselbe Ergebnis bekommt. Die Bremse erkennt zwei Muster und
// meldet eine Warnung vor dem Abbruch, damit das Modell noch selbst umkehren kann. Sie zählt nur Aufrufe, nie Zeit;
// ein langer, ehrlicher Build bleibt damit unberührt (Review Focus 2).
//
// Signatur: Werkzeugname, die Argumente als schlüsselsortiertes JSON und das Fehlerkennzeichen. Reihenfolge der
// Schlüssel spielt also keine Rolle, ein Erfolg ist eine andere Signatur als der Fehlschlag mit denselben Argumenten.

export type Werkzeugereignis = {
  name: string;
  args: unknown;
  ergebnisHash: string;   // Hash des Ergebnistexts, Berechnung durch den Aufrufer
  fehler: boolean;
};

export type Befund =
  | { stufe: 'warnung' | 'abbruch'; art: 'gleiche_signatur' | 'stillstand'; text: string }
  | null;

// Stabile JSON-Form: Objektschlüssel alphabetisch, Arrays in ihrer Reihenfolge. Zyklen werden als «[zyklus]»
// abgelegt, damit ein seltsames Argument die Bremse nicht selbst zum Absturz bringt.
function stabileForm(wert: unknown, gesehen: Set<object> = new Set()): string {
  if (wert === null) return 'null';
  if (typeof wert === 'string') return JSON.stringify(wert);
  if (typeof wert === 'number' || typeof wert === 'boolean') return String(wert);
  if (typeof wert === 'bigint') return JSON.stringify(String(wert));
  if (typeof wert === 'undefined' || typeof wert === 'function' || typeof wert === 'symbol') return 'null';
  if (Array.isArray(wert)) {
    if (gesehen.has(wert)) return '"[zyklus]"';
    gesehen.add(wert);
    const innen = wert.map((x) => stabileForm(x, gesehen)).join(',');
    gesehen.delete(wert);
    return '[' + innen + ']';
  }
  if (typeof wert === 'object') {
    if (gesehen.has(wert)) return '"[zyklus]"';
    gesehen.add(wert);
    const eintraege = Object.keys(wert as Record<string, unknown>)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + stabileForm((wert as Record<string, unknown>)[k], gesehen));
    gesehen.delete(wert);
    return '{' + eintraege.join(',') + '}';
  }
  return 'null';
}

function signatur(e: Werkzeugereignis): string {
  return e.name + '|' + stabileForm(e.args) + '|' + (e.fehler ? 'fehler' : 'ok');
}

export class Schleifenbremse {
  private readonly fenster: number;
  private readonly signaturWarnung: number;
  private readonly signaturAbbruch: number;
  private readonly stillstandWarnung: number;
  private readonly stillstandAbbruch: number;

  private signaturen: string[] = [];        // die letzten `fenster` Signaturen
  private gewarnt = new Set<string>();      // Warnung höchstens einmal je Signatur
  private gewarntHash = new Set<string>();  // dasselbe für den Stillstand je Ergebnis-Hash
  private stillstandHash: string | null = null;
  private stillstandAnzahl = 0;
  private letzteSignatur: string | null = null;

  constructor(opts?: {
    fenster?: number;              // Standard 12
    signaturWarnung?: number;      // Standard 3
    signaturAbbruch?: number;      // Standard 5
    stillstandWarnung?: number;    // Standard 4
    stillstandAbbruch?: number;    // Standard 8
  }) {
    this.fenster = opts?.fenster ?? 12;
    this.signaturWarnung = opts?.signaturWarnung ?? 3;
    this.signaturAbbruch = opts?.signaturAbbruch ?? 5;
    this.stillstandWarnung = opts?.stillstandWarnung ?? 4;
    this.stillstandAbbruch = opts?.stillstandAbbruch ?? 8;
  }

  pruefe(e: Werkzeugereignis): Befund {
    const sig = signatur(e);

    // --- Muster 1: derselbe fehlerhafte Aufruf wiederholt sich ---
    this.signaturen.push(sig);
    if (this.signaturen.length > this.fenster) this.signaturen.shift();
    const anzahl = this.signaturen.filter((s) => s === sig).length;

    const wiederholung = this.pruefeWiederholung(e, sig, anzahl);

    // --- Muster 2: wechselnde Argumente, gleiches Ergebnis (Stillstand) ---
    if (this.stillstandHash === e.ergebnisHash) {
      // Nur eine andere Signatur verlängert den Stillstand; derselbe Aufruf ist Muster 1.
      if (this.letzteSignatur !== sig) this.stillstandAnzahl += 1;
    } else {
      this.stillstandHash = e.ergebnisHash;
      this.stillstandAnzahl = 1;
    }

    // Ein Fehlschlag wiegt schwerer als ein Erfolg: erst die Wiederholung melden, dann den Stillstand.
    const befund = wiederholung ?? this.pruefeStillstand(e);
    this.letzteSignatur = sig;
    return befund;
  }

  private pruefeWiederholung(e: Werkzeugereignis, sig: string, anzahl: number): Befund {
    // Erfolgreiche Aufrufe zählen nicht: sie sind Teil normaler Arbeit, und «wiederhole das nicht» ergäbe keinen Sinn.
    if (!e.fehler) return null;
    if (anzahl >= this.signaturAbbruch) {
      return {
        stufe: 'abbruch',
        art: 'gleiche_signatur',
        text:
          `Schleife erkannt: «${e.name}» wurde mit denselben Argumenten ${anzahl}-mal fehlerhaft aufgerufen. ` +
          `Der Schritt wird hiermit beendet. Lies die Datei neu, prüfe Zeilenenden (CRLF) und wähle ein anderes Vorgehen.`,
      };
    }
    if (anzahl === this.signaturWarnung && !this.gewarnt.has(sig)) {
      this.gewarnt.add(sig);
      return {
        stufe: 'warnung',
        art: 'gleiche_signatur',
        text:
          `«${e.name}» wurde mit denselben Argumenten ${anzahl}-mal fehlerhaft aufgerufen. ` +
          `Wiederhole diesen Aufruf nicht. Lies die Datei neu, prüfe Zeilenenden (CRLF) und ändere das Vorgehen.`,
      };
    }
    return null;
  }

  private pruefeStillstand(e: Werkzeugereignis): Befund {
    if (this.stillstandAnzahl >= this.stillstandAbbruch) {
      return {
        stufe: 'abbruch',
        art: 'stillstand',
        text:
          `Stillstand: «${e.name}» liefert seit ${this.stillstandAnzahl} Aufrufen mit verschiedenen Argumenten dasselbe Ergebnis. ` +
          `Der Schritt wird hiermit beendet.`,
      };
    }
    if (this.stillstandAnzahl === this.stillstandWarnung && !this.gewarntHash.has(e.ergebnisHash)) {
      this.gewarntHash.add(e.ergebnisHash);
      return {
        stufe: 'warnung',
        art: 'stillstand',
        text:
          `Stillstand: «${e.name}» liefert seit ${this.stillstandAnzahl} Aufrufen mit verschiedenen Argumenten dasselbe Ergebnis. ` +
          `Ändere das Vorgehen; bei fortgesetztem Stillstand wird der Schritt beendet.`,
      };
    }
    return null;
  }

  zuruecksetzen(): void {
    this.signaturen = [];
    this.gewarnt.clear();
    this.gewarntHash.clear();
    this.stillstandHash = null;
    this.stillstandAnzahl = 0;
    this.letzteSignatur = null;
  }
}
