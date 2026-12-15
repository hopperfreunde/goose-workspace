// Kräfte für das Netz, nach dem Vorbild der Graphansicht von Obsidian.
// Knoten stoßen sich ab und dürfen sich nicht überdecken, Verweise ziehen wie weiche Federn,
// ein leichter Zug zur Mitte hält alles zusammen. Ein festgehaltener Knoten bleibt genau unter
// dem Zeiger stehen; die Physik schiebt ihn nicht weg. Nach dem Loslassen schwingt die Bewegung
// gedämpft aus. Gerechnet wird mit der echten Bilddauer, damit es auf 60- und 120-Hz-Geräten
// gleich schnell läuft. Ohne React, damit es schnell bleibt.
export type Punkt = { x: number; y: number };
// fest heißt: dieser Knoten wird gerade gehalten und darf von der Rechnung nicht bewegt werden.
export type Stelle = { x: number; y: number; vx: number; vy: number; fest?: boolean };
export type Lage = Map<string, Stelle>;
export type Kante = { von: string; nach: string };

// Feineinstellung. RUHE ist der Wunschabstand zweier verbundener Knoten (Weltkoordinaten),
// FEDER die Stärke des Zugs. Sie ist straffer als zuvor: ein gezogener Knoten nimmt seine
// Nachbarn sichtbar mit, statt sie stehen zu lassen.
const RUHE = 130;
const FEDER = 0.010;
const FEDER_MAX = 2.0; // Deckel je Verweis, damit viele Verbindungen einen Knoten nicht wegreißen
const ABSTOSSUNG = 2400;
const ABSTOSSUNG_MAX = 1.0;
const MITTE = 0.00007; // nur ein Hauch Zug zum Schwerpunkt, sonst zieht es alles in die Mitte zurück
// Je 60stel Sekunde bleibt dieser Anteil der Geschwindigkeit. 0.89 lässt Bewegungen
// schnell ausklingen: nach dem Loslassen wird kaum noch zurückgefedert.
const DAEMPFUNG = 0.89;
const TEMPO = 16; // Obergrenze, damit nichts davonfliegt
const KUEHLUNG = 0.96; // Wärme klingt schneller ab, damit das Netz zügig ruhig wird
const SCHLAF = 0.05; // darunter gilt das Netz als ruhig
const LUFT = 20; // Mindestabstand zweier Knoten zusätzlich zu ihren Radien
const R_STD = 7; // Radius, wenn keiner übergeben wird

// Radius aus der Zahl der Verbindungen (Grad). Der Unterschied ist bewusst deutlich,
// damit man auf einen Blick sieht, wo viele Verweise zusammenlaufen.
// 0 Verweise → 3.5, 1 → 6.3, 4 → 9.1, 9 → 11.9, 25 und mehr → 16.5.
export function knotenRadius(grad: number): number {
  return 3.5 + Math.min(13, Math.sqrt(Math.max(0, grad)) * 2.8);
}

export function neueLage(start: Record<string, Punkt>, alt?: Lage): Lage {
  const l: Lage = new Map();
  for (const [id, p] of Object.entries(start)) {
    const v = alt?.get(id);
    l.set(id, { x: p.x, y: p.y, vx: v ? v.vx : 0, vy: v ? v.vy : 0 });
  }
  return l;
}

// Ein Rechenschritt. Verändert die Lage und gibt die neue Wärme zurück (0 heißt: ruht).
// dt ist die Zeit seit dem letzten Bild in Sekunden; groesse liefert je Knoten den Radius.
export function schritt(lage: Lage, kanten: Kante[], waerme: number, dt = 1 / 60, groesse: Record<string, number> = {}): number {
  const ids = [...lage.keys()];
  const n = ids.length;
  if (n === 0) return 0;
  // Auf 60 Bilder je Sekunde bezogen, aber begrenzt: ein hängendes Bild soll nichts überspringen.
  const f = Math.min(2.5, Math.max(0.25, dt * 60));
  const rad = (id: string) => groesse[id] || R_STD;

  // Abstoßung und harte Trennung: je näher zwei Knoten, desto stärker schieben sie sich auseinander.
  // Liegen sie enger als ihre Radien zulassen, werden sie sofort auseinandergesetzt.
  for (let i = 0; i < n; i++) {
    const a = lage.get(ids[i])!;
    for (let j = i + 1; j < n; j++) {
      const b = lage.get(ids[j])!;
      let dx = b.x - a.x, dy = b.y - a.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 0.0001) {
        // genau übereinander: feste Richtung aus den Laufnummern statt Zufall, sonst zappelt es
        const w = (((i * 7 + j * 13) % 360) * Math.PI) / 180;
        dx = Math.cos(w); dy = Math.sin(w); d2 = 1;
      }
      const d = Math.sqrt(d2);
      const ux = dx / d, uy = dy / d;
      const nah = rad(ids[i]) + rad(ids[j]) + LUFT;
      if (d < nah) {
        // Ein festgehaltener Knoten bleibt stehen, der andere weicht ihm aus.
        const fehlt = nah - d;
        const fa = a.fest ? 0 : b.fest ? 1 : 0.5;
        const fb = b.fest ? 0 : a.fest ? 1 : 0.5;
        a.x -= ux * fehlt * fa; a.y -= uy * fehlt * fa;
        b.x += ux * fehlt * fb; b.y += uy * fehlt * fb;
      }
      const kraft = Math.min(ABSTOSSUNG_MAX, ABSTOSSUNG / Math.max(400, d2)) * waerme * f;
      if (!a.fest) { a.vx -= ux * kraft; a.vy -= uy * kraft; }
      if (!b.fest) { b.vx += ux * kraft; b.vy += uy * kraft; }
    }
  }

  // Federn: ein Verweis zieht beide Enden in Richtung Wunschabstand, aber nur so kräftig,
  // dass die Bewegung weich bleibt und nicht zurückschnappt.
  for (const k of kanten) {
    const a = lage.get(k.von), b = lage.get(k.nach);
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.max(0.5, Math.hypot(dx, dy));
    const roh = (d - RUHE) * FEDER;
    const zug = Math.max(-FEDER_MAX, Math.min(FEDER_MAX, roh)) * waerme * f;
    const ux = (dx / d) * zug, uy = (dy / d) * zug;
    if (!a.fest) { a.vx += ux; a.vy += uy; }
    if (!b.fest) { b.vx -= ux; b.vy -= uy; }
  }

  // Mitte: ein leichter Zug zum Schwerpunkt, damit das Netz nicht auseinanderläuft
  let mx = 0, my = 0;
  for (const p of lage.values()) { mx += p.x; my += p.y; }
  mx /= n; my /= n;
  const daempf = Math.pow(DAEMPFUNG, f);
  for (const p of lage.values()) {
    // Ein gehaltener Knoten wird nicht gerechnet. Sein gespeicherter Schwung klingt ab,
    // damit er beim Loslassen nicht mit einer alten Geschwindigkeit davonfliegt.
    if (p.fest) { p.vx *= 0.9; p.vy *= 0.9; continue; }
    p.vx += (mx - p.x) * MITTE * waerme * f;
    p.vy += (my - p.y) * MITTE * waerme * f;
    p.vx *= daempf; p.vy *= daempf;
    const v = Math.hypot(p.vx, p.vy);
    if (v > TEMPO) { p.vx = (p.vx / v) * TEMPO; p.vy = (p.vy / v) * TEMPO; }
    p.x += p.vx * f; p.y += p.vy * f;
  }

  const naechste = waerme * Math.pow(KUEHLUNG, f);
  return naechste > SCHLAF ? naechste : 0;
}

// Vor dem ersten Zeichnen ein paar Schritte rechnen, bis das Netz halbwegs liegt.
// Sonst passt der Bildausschnitt nicht mehr, weil sich die Knoten danach noch auseinanderschieben.
// Die Rundenzahl nimmt mit der Knotenzahl ab, damit das Öffnen nicht spürbar dauert.
export function beruhigen(lage: Lage, kanten: Kante[], groesse: Record<string, number>): void {
  const n = lage.size;
  if (n < 2) return;
  const runden = Math.max(120, Math.min(500, Math.round(60000 / n)));
  let w = 1;
  for (let i = 0; i < runden && w > 0; i++) w = schritt(lage, kanten, w, 1 / 60, groesse);
}

// Lage als einfaches Verzeichnis, für Rahmenrechnung und «Alles zeigen»
export function alsBild(lage: Lage): Record<string, Punkt> {
  const o: Record<string, Punkt> = {};
  for (const [id, p] of lage) o[id] = { x: p.x, y: p.y };
  return o;
}
