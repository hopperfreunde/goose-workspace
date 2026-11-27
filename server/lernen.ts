// Lernschleife der Vorhabenliste: Schätzung und Ist je umgesetztem Vorhaben in plan/lernen.jsonl, daraus Korrekturfaktoren,
// eine Rückmeldung an den Planer und eine Kennzahl zur Treffsicherheit. Reine Rechnung, kein Modell.
import fs from 'node:fs';
import path from 'node:path';

export type Messung = {
  id: string; art: 'feature' | 'fehler'; modus?: 'direkt' | 'orchestrator' | 'ablauf'; profil?: string; at: string;
  schaetzung: { tokMin: number; tokMax: number; tokErw: number; usd: number; secMin: number; secMax: number; risiko: number; planer: string } | null;
  ist: { tok: number; usd: number; netSec: number; waitSec: number; turns: number; calls?: number; roles: Record<string, { tok: number; cost: number }>; quelle: 'litellm' | 'sitzung'; wer?: { abo: { rolle: string; abo: string; rueckfall: boolean }[]; litellm: { rolle: string; modell: string; req: number; tok: number }[] } };
  angezeigt?: { tokMin: number; tokMax: number; secMin: number; secMax: number }; // kalibrierte Spanne, die du gesehen hast
  unscharf: boolean; grund?: string;
  verworfen?: boolean; verworfenAm?: string; // vom Nutzer als kaputt verworfen: bleibt in der Datei, zählt nicht mehr zur Kalibrierung
};
// Welcher Weg ein Vorhaben nimmt. Direktlauf (eine Sitzung, ohne Orchestrator und Planer) nur für kleine, sichere Vorhaben:
// machbar, Risiko höchstens 25 Prozent, höchstens zwei Schritte, geschätzte Arbeit am Code höchstens 150 k Tokens (die Schätzung liegt gemessen deutlich unter dem Ist, deshalb nicht enger). Sonst Orchestrator.
export function modusOf(it: { schaetzung?: any }): 'direkt' | 'orchestrator' {
  const e = it.schaetzung; const k = e?.kosten?.roh || e?.kosten;
  if (!e || !k || e.machbarkeit !== 'machbar') return 'orchestrator';
  if ((Number(e.problemrisiko) || 0) > 0.25 || !Array.isArray(e.schritte) || e.schritte.length > 2 || (k.tokensMax || 0) > 150000) return 'orchestrator';
  return 'direkt';
}
const file = (folder: string) => path.join(folder, 'plan', 'lernen.jsonl');

export function append(folder: string, m: Messung) {
  fs.mkdirSync(path.join(folder, 'plan'), { recursive: true });
  fs.appendFileSync(file(folder), JSON.stringify(m) + '\n', 'utf8');
}
export function read(folder: string): Messung[] {
  const f = file(folder); if (!fs.existsSync(f)) return [];
  const out: Messung[] = [];
  for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) { if (!l.trim()) continue; try { out.push(JSON.parse(l)); } catch { /* kaputte Zeile auslassen */ } }
  return out;
}
// Eine offensichtlich kaputte Messung verwerfen: Der Eintrag bleibt in der Datei nachvollziehbar, wird aber
// als verworfen gekennzeichnet und zählt damit in keiner Rechnung mehr mit (siehe usable).
export function verwerfen(folder: string, id: string, at: string): boolean {
  const f = file(folder); if (!fs.existsSync(f)) return false;
  let traf = false;
  const zeilen = fs.readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l) => {
    try {
      const m: Messung = JSON.parse(l);
      if (!m.verworfen && m.id === id && String(m.at) === String(at)) { m.verworfen = true; m.verworfenAm = new Date().toISOString(); traf = true; }
      return JSON.stringify(m);
    } catch { return l; } // unlesbare Zeile bleibt unangetastet
  });
  if (traf) fs.writeFileSync(f, zeilen.join('\n') + '\n', 'utf8');
  return traf;
}

const median = (xs: number[]) => { if (!xs.length) return 1; const s = [...xs].sort((a, b) => a - b); const k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const usable = (m: Messung) => !m.unscharf && !m.verworfen && !!m.schaetzung && m.schaetzung.tokErw > 0;

// Korrekturfaktor je Art und Größe (Tokens, Kosten, Sekunden): Median von Ist durch Schätzung über die letzten 20 brauchbaren Messungen,
// gedämpft mit n/(n+5), damit wenige Ausreißer nichts verbiegen. Anfangs nahe 1.
// Tokens und Dauer haben eine feste Grundlast je Lauf (Orchestrator, Planer, Prüfer lesen Rezept, Code und Zustand), die der Planer nicht
// sieht. Deshalb wird dort ein Zuschlag gelernt (Median von Ist minus Schätzung, gedämpft mit n/(n+2)), kein Faktor. Kosten bleiben ein Faktor.
export type Faktoren = Record<'feature' | 'fehler', { n: number; tok: number; usd: number; sec: number; zTok: number; zSec: number; qLo: number; qHi: number }>;
export function faktoren(ms: Messung[], modus: 'direkt' | 'orchestrator' | 'ablauf' = 'orchestrator'): Faktoren {
  const one = (art: 'feature' | 'fehler') => {
    const xs = ms.filter((m) => usable(m) && m.art === art && (m.modus || 'orchestrator') === modus).slice(-20); const n = xs.length; const w = n / (n + 5);
    const f = (ratio: (m: Messung) => number | null) => { const r = xs.map(ratio).filter((x): x is number => x != null && isFinite(x) && x > 0); return r.length ? 1 + (median(r) - 1) * (r.length / (r.length + 5)) : 1; };
    const z = (diff: (m: Messung) => number | null) => { const r = xs.map(diff).filter((x): x is number => x != null && isFinite(x)); return r.length ? Math.max(0, median(r)) * (r.length / (r.length + 2)) : 0; };
    // Wie weit lagen die Messungen um die Schätzung? 10- und 90-Prozent-Punkt der Verhältnisse, gedämpft mit n/(n+5).
    // Damit wird die Spanne beim Kalibrieren geweitet statt nur verschoben; ohne Messungen bleibt sie, wie der Planer sie gab.
    const quot = xs.map((m) => m.ist.tok / m.schaetzung!.tokErw).filter((x) => isFinite(x) && x > 0).sort((a, b) => a - b);
    const qp = (p: number) => { if (!quot.length) return 1; const i = Math.min(quot.length - 1, Math.max(0, Math.round((quot.length - 1) * p))); return quot[i]; };
    const damp = (v: number) => 1 + (v - 1) * (quot.length / (quot.length + 5));
    return {
      n,
      zTok: Math.round(z((m) => m.ist.tok - m.schaetzung!.tokErw)),
      zSec: Math.round(z((m) => { const e = (m.schaetzung!.secMin + m.schaetzung!.secMax) / 2; return m.ist.netSec > 0 ? m.ist.netSec - e : null; })),
      tok: f((m) => m.ist.tok / m.schaetzung!.tokErw),
      usd: f((m) => (m.schaetzung!.usd > 0 && m.ist.usd > 0 ? m.ist.usd / m.schaetzung!.usd : null)),
      sec: f((m) => { const e = (m.schaetzung!.secMin + m.schaetzung!.secMax) / 2; return e > 0 && m.ist.netSec > 0 ? m.ist.netSec / e : null; }),
      qLo: quot.length ? +damp(qp(0.1)).toFixed(3) : 1, qHi: quot.length ? +damp(qp(0.9)).toFixed(3) : 1,
      w,
    };
  };
  const f = { feature: one('feature'), fehler: one('fehler') };
  // Die Grundlast hängt am Weg, kaum an der Art: fehlen Messungen für eine Art, gilt der Zuschlag der anderen
  for (const [a, b] of [['feature', 'fehler'], ['fehler', 'feature']] as const) if (f[a].n === 0 && f[b].n > 0) f[a] = { ...f[b], tok: 1, usd: 1, sec: 1 };
  return f;
}

// Kosten einer neuen Schätzung kalibrieren; die rohe Schätzung bleibt unter roh erhalten
export function kalibriere(k: any, art: 'feature' | 'fehler', f: Faktoren) {
  if (!k) return k; const x = f[art]; if (!x || x.n === 0) return k;
  const roh = k.roh || { ...k };
  return {
    ...roh, roh, kalibriert: { n: x.n, zTok: x.zTok, zSec: x.zSec, usd: +x.usd.toFixed(2), qLo: x.qLo, qHi: x.qHi, tok: +x.tok.toFixed(2) },
    // Spanne um die gemessenen Ränder weiten: unten der 10-Prozent-Punkt, oben der 90-Prozent-Punkt. Die alte Grundlast (zTok)
    // steckt in diesen Verhältnissen mit drin, deshalb kein zusätzlicher Zuschlag mehr auf die Spanne.
    tokensMin: Math.max(0, Math.round(roh.tokensMin * Math.min(1, x.qLo))),
    tokensMax: Math.max(1, Math.round(roh.tokensMax * Math.max(1, x.qHi))),
    min: roh.min * x.usd, max: roh.max * x.usd, erw: roh.erw * x.usd,
    secMin: roh.secMin != null ? roh.secMin + x.zSec : roh.secMin, secMax: roh.secMax != null ? roh.secMax + x.zSec : roh.secMax,
  };
}

// Sehr enge Spannen treffen nie: auf mindestens das 2,5-fache um die Mitte weiten, damit eine Messung überhaupt hineinfallen kann.
// Das ist die letzte Sicherung, wenn der Planer knapp schätzt und es für diese Art noch keine Messungen gibt.
export function weiteSpanne(k: any, faktor = 2.5) {
  if (!k || !(Number(k.tokensMin) > 0) || !(Number(k.tokensMax) > 0)) return k;
  if (k.tokensMax / k.tokensMin >= faktor) return k;
  const mitte = (k.tokensMin + k.tokensMax) / 2; const r = Math.sqrt(faktor);
  return { ...k, tokensMin: Math.max(0, Math.round(mitte / r)), tokensMax: Math.round(mitte * r), weitung: +faktor.toFixed(2) };
}

// Zwei bis drei Sätze für den Planer über seine bisherige Treffsicherheit (nur mit genug Daten)
export function rueckmeldung(ms: Messung[]): string {
  const f = faktoren(ms); const parts: string[] = [];
  const say = (art: string, n: number, v: number, was: string) => { if (n < 3 || Math.abs(v - 1) < 0.15) return; parts.push(`${was} bei ${art} hast du bisher im Median ${v > 1 ? (v).toFixed(1).replace('.', ',') + 'fach zu niedrig' : (1 / v).toFixed(1).replace('.', ',') + 'fach zu hoch'} geschätzt (aus ${n} Vorhaben).`); };
  const all = ms.filter((m) => usable(m) && (m.modus || 'orchestrator') !== 'direkt'); const g = median(all.map((m) => m.ist.tok - m.schaetzung!.tokErw));
  if (all.length >= 1 && g > 20000) parts.push(`Ein Lauf hat gemessen eine Grundlast von etwa ${Math.round(g / 1000)} k Tokens durch Orchestrator, Planer und Prüfer; der Code rechnet sie automatisch dazu. Schätze nur die eigentliche Arbeit am Code, ohne diese Grundlast.`);
  const weit = all.map((m) => m.ist.tok / m.schaetzung!.tokErw).sort((a, b) => a - b);
  const oben = weit.length ? weit[Math.min(weit.length - 1, Math.round((weit.length - 1) * 0.9))] : 1;
  if (weit.length >= 3 && oben > 2.5) parts.push(`Deine Spannen lagen bisher fast immer unter dem gemessenen Wert (oben bis zum ${oben.toFixed(1).replace('.', ',')}fachen). Setze die Obergrenze jeder Spanne deutlich höher, lieber doppelt so hoch wie zu knapp.`);
  return parts.length ? 'Rückmeldung aus gemessenen Läufen: ' + parts.join(' ') + ' Berücksichtige das in deinen Spannen.' : '';
}

// Treffsicherheit: Anteil der Messungen, deren Ist in der geschätzten Tokenspanne lag, und die mittlere Abweichung, alt gegen neu
export function treffsicherheit(ms: Messung[]) {
  const xs = ms.filter(usable); const n = xs.length; if (!n) return { n: 0, imBereich: 0, abw: 0, trend: null as null | { vorher: number; nachher: number } };
  // Gemessen wird gegen die angezeigte, kalibrierte Spanne; so zeigt die Kennzahl, ob die Kalibrierung wirkt
  const sp = (m: Messung) => m.angezeigt || { tokMin: m.schaetzung!.tokMin, tokMax: m.schaetzung!.tokMax };
  const hit = (m: Messung) => m.ist.tok >= sp(m).tokMin && m.ist.tok <= sp(m).tokMax;
  const dev = (m: Messung) => Math.abs(m.ist.tok / ((sp(m).tokMin + sp(m).tokMax) / 2 || 1) - 1);
  const share = (a: Messung[]) => (a.length ? a.filter(hit).length / a.length : 0);
  const half = n >= 6 ? { vorher: share(xs.slice(0, n >> 1)), nachher: share(xs.slice(n >> 1)) } : null;
  return { n, imBereich: share(xs), abw: xs.reduce((a, m) => a + dev(m), 0) / n, trend: half };
}

// Gesamtauswertung über alle verwertbaren Messungen (ohne unscharfe): je Größe die Summe der Schätzspannen gegen die Summe des Gemessenen,
// wie viele Vorhaben in der Spanne lagen und um welchen Faktor die Schätzung im Median daneben lag (größer als 1: gemessen mehr als geschätzt).
export type Dim = { n: number; estMin: number; estMax: number; ist: number; drin: number; drueber: number; drunter: number; faktor: number };
export function summe(ms: Messung[]) {
  const xs = ms.filter(usable);
  const dim = (pick: (m: Messung) => { min: number; max: number; ist: number } | null): Dim => {
    const rows = xs.map(pick).filter((r): r is { min: number; max: number; ist: number } => !!r && (r.max > 0 || r.ist > 0));
    const f = rows.filter((r) => r.max > 0 && r.ist > 0).map((r) => r.ist / ((r.min + r.max) / 2)).sort((a, b) => a - b);
    const med = f.length ? (f.length % 2 ? f[f.length >> 1] : (f[(f.length >> 1) - 1] + f[f.length >> 1]) / 2) : 0;
    return {
      n: rows.length, estMin: rows.reduce((a, r) => a + r.min, 0), estMax: rows.reduce((a, r) => a + r.max, 0), ist: rows.reduce((a, r) => a + r.ist, 0),
      drin: rows.filter((r) => r.ist >= r.min && r.ist <= r.max).length, drueber: rows.filter((r) => r.max > 0 && r.ist > r.max).length, drunter: rows.filter((r) => r.max > 0 && r.ist > 0 && r.ist < r.min).length, faktor: med,
    };
  };
  return {
    n: xs.length, unscharf: ms.length - xs.length,
    tok: dim((m) => { const s = m.angezeigt || m.schaetzung!; return { min: s.tokMin, max: s.tokMax, ist: m.ist.tok }; }),
    sec: dim((m) => { const s = m.angezeigt || m.schaetzung!; return { min: s.secMin, max: s.secMax, ist: m.ist.netSec }; }),
    usd: dim((m) => ({ min: m.schaetzung!.usd * 0.7, max: m.schaetzung!.usd * 1.3, ist: m.ist.usd })),
  };
}
