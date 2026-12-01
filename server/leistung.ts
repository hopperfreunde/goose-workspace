// Wie viele Läufe ein Gerät verkraftet: abgeleitet aus dem, was gerade wirklich frei ist, und aus den Kernen.
// Bewusst keine feste Zahl: ein grösserer Rechner bekommt automatisch mehr Plätze, ein kleiner weniger.
// Der Bedarf eines Laufs kommt aus dem Projekt selbst (Xmx im Gradle-Bau), nicht aus einer Einstellung hier.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type Stand = {
  kerne: number;        // nutzbare Kerne
  gesamtMb: number;     // Arbeitsspeicher des Geräts
  freiMb: number;       // davon gerade verfügbar (ohne Auslagerung zu rechnen)
  fremdMb: number;      // von anderen Programmen belegt, ohne unsere Läufe
  reserveMb: number;    // was Betriebssystem, App und fremde Dienste brauchen
  bedarfMb: number;     // geschätzter Bedarf eines Laufs
  kapazitaet: number;   // wie viele Läufe dieses Geräts zugleich Platz haben
  plaetze: number;      // wie viele Läufe zusätzlich starten dürfen
  laufend: number;      // wie viele schon laufen
  grund: string;        // kurze Erklärung für die Oberfläche
};

// Speicher über /proc/meminfo (Linux): MemAvailable zählt Pufferspeicher mit, den das System zurückholen kann.
// Wo es das nicht gibt (Windows, macOS), nehmen wir die Angaben des Betriebssystems.
function speicher(): { gesamtMb: number; freiMb: number } {
  try {
    const t = fs.readFileSync('/proc/meminfo', 'utf8');
    const zahl = (name: string) => {
      const m = t.match(new RegExp('^' + name + ':\\s+(\\d+)\\s*kB', 'm'));
      return m ? Math.round(Number(m[1]) / 1024) : 0;
    };
    const gesamt = zahl('MemTotal');
    const frei = zahl('MemAvailable') || zahl('MemFree') + zahl('Buffers') + zahl('Cached');
    if (gesamt > 0) return { gesamtMb: gesamt, freiMb: frei };
  } catch { /* kein /proc: weiter unten über os */ }
  const g = Math.round(os.totalmem() / 1048576);
  return { gesamtMb: g, freiMb: Math.round(os.freemem() / 1048576) };
}

function kerne(): number {
  try { const n = (os as any).availableParallelism?.(); if (typeof n === 'number' && n > 0) return n; } catch { /* ältere Node-Fassung */ }
  return Math.max(1, os.cpus().length);
}

// Der Bedarf eines Laufs ist der, den das Projekt selbst beansprucht: steht in seiner gradle.properties ein
// «-Xmx3g», braucht der Bau bis zu 3 GB. Dazu Nebenrechnung (Metaspace, Kotlin-Übersetzer) und ein Zuschlag für
// Test-Maschine und Agenten selbst (rund ein GB). Ohne Gradle-Bau genügt ein Bruchteil: ein reiner Denk-Lauf ist bescheiden.
const ZUSCHLAG_MB = 1024;

function xmxMb(text: string): number {
  // Bevorzugt die Angaben für den Gradle-Bau selbst; ein -Xmx anderswo im Projekt sagt weniger über den Bau aus.
  const zeile = (text.match(/^[ \t]*org\.gradle\.jvmargs[ \t]*=.*$/m) || [])[0] || text;
  const alle = [...zeile.matchAll(/-Xmx\s*(\d+)\s*([gGmMkK])/g)];
  if (!alle.length) return 0;
  const m = alle[alle.length - 1];
  const n = Number(m[1]);
  const e = m[2].toLowerCase();
  return e === 'g' ? n * 1024 : e === 'm' ? n : e === 'k' ? Math.round(n / 1024) : n;
}

function metaspaceMb(text: string): number {
  const m = text.match(/-XX:MaxMetaspaceSize\s*=\s*(\d+)\s*([gGmMkK])/);
  if (!m) return 512; // Vorgabe der JVM, wenn nichts gesetzt ist
  const n = Number(m[1]);
  const e = m[2].toLowerCase();
  return e === 'g' ? n * 1024 : e === 'm' ? n : e === 'k' ? Math.round(n / 1024) : n;
}

export function bedarfMb(projektOrdner?: string): number {
  const datei = projektOrdner ? path.join(projektOrdner, 'gradle.properties') : '';
  if (!datei) return 1024;
  let t = '';
  try { t = fs.readFileSync(datei, 'utf8'); } catch { return 1024; } // keine gradle.properties: reiner Agentenlauf
  const heap = xmxMb(t);
  if (!(heap > 0)) return 1024;
  return Math.min(16384, heap + metaspaceMb(t) + ZUSCHLAG_MB);
}

// Baut das Projekt über Gradle? Ein Bau beschäftigt alle Kerne, ein reiner Denk-Lauf nur wenige.
function baut(projektOrdner?: string): boolean {
  if (!projektOrdner) return false;
  try { return fs.existsSync(path.join(projektOrdner, 'gradle.properties')) || fs.existsSync(path.join(projektOrdner, 'gradlew')); } catch { return false; }
}

// Wie viele Läufe insgesamt zugleich erlaubt sind. Zwei Grenzen: der Speicher und die Kerne. Beim Bau bleibt die
// halbe Maschine für die App und die Werkzeuge frei; reine Denk-Läufe dürfen fast alle Kerne nutzen.
const reserveFuer = (gesamtMb: number) => Math.min(4096, Math.max(1024, Math.round(gesamtMb * 0.15)));

export type Lage = {
  gesamtMb: number;      // Arbeitsspeicher des Geräts
  freiMb: number;        // davon gerade verfügbar
  kerne: number;         // Kerne des Geräts
  bedarfMb: number;      // Bedarf eines Laufs dieses Projekts
  baut: boolean;         // ob der Lauf einen Gradle-Bau enthält
  laufend: number;       // wie viele Läufe schon laufen
  eigeneMb: number;      // was diese laufenden Läufe nach Plan brauchen
};

// Die Rechnung selbst, ohne Blick auf das Gerät: damit lässt sie sich mit erfundenen Grössen prüfen.
export function rechne(l: Lage): Stand {
  const reserveMb = reserveFuer(l.gesamtMb);

  // Was ausserhalb unserer Läufe belegt ist. Bekannt ist nur die Summe aus dem Betriebssystem; der Anteil unserer
  // eigenen Läufe wird mit ihrem geplanten Bedarf herausgerechnet. So zählt ein Gradle-Bau vom ersten Moment an
  // voll, auch wenn die JVM ihren Speicher erst nach einer Minute wirklich anfasst.
  const gemessenBelegt = Math.max(0, l.gesamtMb - l.freiMb);
  const fremdMb = Math.max(0, gemessenBelegt - Math.max(0, l.eigeneMb));

  const nutzbarMb = Math.max(0, l.gesamtMb - reserveMb - fremdMb);
  const nachSpeicher = Math.floor(nutzbarMb / Math.max(1, l.bedarfMb));
  const nachKernen = l.baut ? Math.max(1, Math.floor(l.kerne / 2)) : Math.max(1, l.kerne - 1);
  const kapazitaet = Math.max(1, Math.min(nachSpeicher, nachKernen));
  const frei = Math.max(0, kapazitaet - l.laufend);
  // Läuft noch nichts, ist immer ein Platz frei: sonst bliebe die Abarbeitung auf einer vollen Maschine stehen,
  // statt wenigstens ein Vorhaben zu beginnen (es meldet dann selbst, wenn es zu eng wird).
  const plaetze = l.laufend <= 0 ? Math.max(1, frei) : frei;

  const enge = nachSpeicher <= nachKernen ? 'Speicher' : 'Kerne';
  const masse = nutzbarMb + ' MB nutzbar, ein Lauf braucht ' + l.bedarfMb + ' MB, Grenze: ' + enge;
  const grund = nachSpeicher < 1
    ? 'knapp: ' + masse + '. Es läuft trotzdem einer, damit die Abarbeitung nicht steht'
    : plaetze > 0
      ? l.laufend + ' von ' + kapazitaet + ' Plätzen belegt (' + masse + ')'
      : 'ausgelastet: ' + l.laufend + (l.laufend === 1 ? ' Lauf' : ' Läufe') + ' zugleich, Platz reicht für ' + kapazitaet + ' (' + masse + ')';
  return { kerne: l.kerne, gesamtMb: l.gesamtMb, freiMb: l.freiMb, fremdMb, reserveMb, bedarfMb: l.bedarfMb, kapazitaet, plaetze, laufend: l.laufend, grund };
}

// Was dieses Gerät gerade hergibt: Speicher und Kerne vom Betriebssystem, den Bedarf aus dem Projekt,
// die laufenden Läufe aus ihren Ordnern.
export function plaetze(laufendeOrdner: string[], projektOrdner?: string): Stand {
  const s = speicher();
  return rechne({
    gesamtMb: s.gesamtMb, freiMb: s.freiMb, kerne: kerne(),
    bedarfMb: bedarfMb(projektOrdner), baut: baut(projektOrdner),
    laufend: laufendeOrdner.length,
    eigeneMb: laufendeOrdner.reduce((sum, o) => sum + bedarfMb(o), 0),
  });
}

// Kurze Sätze für die Oberfläche: der Lauf nennt selbst, warum er wartet oder startet.
export function warte(s: Stand, id: string): string {
  return 'Wartet auf einen freien Platz (' + s.grund + '). Nr. ' + id.slice(2) + ' startet, sobald ein Lauf fertig ist';
}
export function startet(s: Stand, id: string): string {
  return 'Startet Nr. ' + id.slice(2) + ' (' + s.grund + ')';
}
