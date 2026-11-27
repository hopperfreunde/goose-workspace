// Anordnung fuer den Reiter Netz: einfache Kraeftesimulation wie in der Graphansicht von Obsidian.
// Knoten stossen sich ab, Verweise ziehen wie Federn, eine schwache Kraft haelt alles in der Mitte.
// Rechnet einmal vorab und liefert feste Positionen; Ziehen mit der Maus verschiebt danach nur einzelne Knoten.

export type Punkt = { id: string; x: number; y: number; grad: number };

export function anordnen(ids: string[], kanten: { von: string; nach: string }[]): Record<string, Punkt> {
  const n = ids.length;
  const pos: Record<string, Punkt> = {};
  // Startpunkte auf einer Spirale, damit das Ergebnis bei gleichem Inhalt gleich aussieht
  ids.forEach((id, i) => { const w = i * 2.399963; const r = 12 * Math.sqrt(i + 1); pos[id] = { id, x: Math.cos(w) * r, y: Math.sin(w) * r, grad: 0 }; });
  const paare = kanten.filter((k) => pos[k.von] && pos[k.nach]);
  for (const k of paare) { pos[k.von].grad++; pos[k.nach].grad++; }
  const liste = ids.map((id) => pos[id]);
  const runden = n > 400 ? 60 : n > 200 ? 120 : 220;
  const abstand = 46;
  for (let t = 0; t < runden; t++) {
    const kuehl = 1 - t / runden;
    const dx = new Float64Array(n); const dy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = liste[i];
      for (let j = i + 1; j < n; j++) {
        const b = liste[j];
        let ex = a.x - b.x; let ey = a.y - b.y; let d2 = ex * ex + ey * ey;
        if (d2 < 0.01) { ex = (i - j) * 0.1; ey = 0.1; d2 = ex * ex + ey * ey; }
        if (d2 > 90000) continue;
        const f = (abstand * abstand) / d2;
        dx[i] += ex * f * 0.05; dy[i] += ey * f * 0.05; dx[j] -= ex * f * 0.05; dy[j] -= ey * f * 0.05;
      }
    }
    const index: Record<string, number> = {}; liste.forEach((p, i) => { index[p.id] = i; });
    for (const k of paare) {
      const i = index[k.von]; const j = index[k.nach]; const a = liste[i]; const b = liste[j];
      const ex = b.x - a.x; const ey = b.y - a.y; const d = Math.sqrt(ex * ex + ey * ey) || 1;
      const f = (d - abstand) / d * 0.08;
      dx[i] += ex * f; dy[i] += ey * f; dx[j] -= ex * f; dy[j] -= ey * f;
    }
    for (let i = 0; i < n; i++) {
      const p = liste[i];
      // Knoten ohne Verweise ziehen staerker zur Mitte, sonst treiben sie weit hinaus
      const mitte = p.grad ? 0.01 : 0.03;
      dx[i] -= p.x * mitte; dy[i] -= p.y * mitte;
      const l = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]); const max = 18 * kuehl + 1;
      const s = l > max ? max / l : 1;
      p.x += dx[i] * s; p.y += dy[i] * s;
    }
  }
  return pos;
}

// Rahmen um alle Punkte, damit die Ansicht beim Oeffnen alles zeigt
export function rahmen(pos: Record<string, Punkt>, ids: string[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) { const p = pos[id]; if (!p) continue; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  if (!isFinite(x0)) return { x: -100, y: -100, w: 200, h: 200 };
  const rand = 40;
  return { x: x0 - rand, y: y0 - rand, w: Math.max(80, x1 - x0 + 2 * rand), h: Math.max(80, y1 - y0 + 2 * rand) };
}

// Feste Farbe je Ordnergruppe aus einer kleinen Palette, die in hellem und dunklem Thema lesbar bleibt
const PALETTE = ['#5b8def', '#e0864a', '#3fb27f', '#c561c9', '#d9b23f', '#4bb5c4', '#e0607a', '#8f8fd6', '#7aa35a', '#b08060'];
export function farbe(gruppe: string, gruppen: string[]): string {
  const i = gruppen.indexOf(gruppe);
  return PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
}
