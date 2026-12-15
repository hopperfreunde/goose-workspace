// Liest ohne Netzzugriff, was im Projektordner steht: offene Vorhaben, Paketstand, Alter des Protokolls.
import fs from 'node:fs';
import path from 'node:path';

function leseJson(datei) {
  try {
    return JSON.parse(fs.readFileSync(datei, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

export function vorhabenLesen(ordner) {
  const plan = leseJson(path.join(ordner, 'plan', 'vorhaben.json'));
  const items = (plan && plan.items) || [];
  const offen = items.filter((i) => i.status === 'offen' || i.status === 'bearbeitung');
  const erledigt = items.filter((i) => i.status === 'erledigt');
  return { items, offen, erledigt, plan };
}

// Nächstes Vorhaben wie die App: erste offene in der Reihenfolge, nicht durch Abhängigkeit blockiert.
export function naechstes(vorhaben) {
  const vorhanden = new Map(vorhaben.items.map((i) => [i.id, i]));
  const reihe = (vorhaben.plan && vorhaben.plan.order) || [];
  for (const id of reihe) {
    const it = vorhanden.get(id);
    if (!it || (it.status !== 'offen' && it.status !== 'bearbeitung')) continue;
    const fehlt = (it.abhaengig || []).filter((a) => {
      const v = vorhanden.get(a);
      return v && v.status !== 'erledigt' && v.status !== 'verworfen';
    });
    if (fehlt.length) continue;
    return it;
  }
  return null;
}

export function stateLesen(ordner, auftrag) {
  const datei = path.join(ordner, 'plan', 'state.json');
  const st = leseJson(datei);
  if (!st) return { da: false };
  const pakete = Array.isArray(st.pakete) ? st.pakete : [];
  const zaehler = {};
  for (const p of pakete) zaehler[String(p.status || '?')] = (zaehler[String(p.status || '?')] || 0) + 1;
  const inArbeit = pakete.filter((p) => String(p.status).toUpperCase() === 'IN_ARBEIT');
  return {
    da: true,
    auftrag: st.auftrag || auftrag || '',
    pakete,
    zaehler,
    inArbeit,
    erledigt: pakete.filter((p) => String(p.status).toUpperCase() === 'ERLEDIGT').length,
    revisionen: st.revisionen ?? 0,
    umsetzerlaeufe: st.umsetzer_laeufe ?? 0,
    ohneFortschritt: st.laeufe_seit_fortschritt ?? 0,
    zweig: st.integrations_branch || '',
    erreicht: !!st.abgeschlossen,
  };
}

// Alter der letzten Zeile im Protokoll des Auftrags in Minuten (null, wenn es keines gibt).
export function logAlter(ordner, auftrag) {
  const ordnerLauf = path.join(ordner, 'plan', 'lauf');
  let datei = path.join(ordnerLauf, String(auftrag || '') + '.log');
  if (!auftrag || !fs.existsSync(datei)) {
    if (!fs.existsSync(ordnerLauf)) return null;
    const kand = fs.readdirSync(ordnerLauf).filter((f) => f.endsWith('.log')).map((f) => ({ f, t: fs.statSync(path.join(ordnerLauf, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    if (!kand.length) return null;
    datei = path.join(ordnerLauf, kand[0].f);
  }
  try {
    const inhalt = fs.readFileSync(datei, 'utf8');
    const zeilen = inhalt.split(/\r?\n/).filter((z) => z.trim());
    if (!zeilen.length) return Math.round((Date.now() - fs.statSync(datei).mtimeMs) / 60000);
    const letzte = zeilen[zeilen.length - 1];
    const m = letzte.match(/^\[(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2}):(\d{2})\]/);
    const t = m ? new Date(m[1] + 'T' + m[2] + ':' + m[3] + ':' + m[4]).getTime() : fs.statSync(datei).mtimeMs;
    return Math.round((Date.now() - t) / 60000);
  } catch {
    return null;
  }
}

export function logTropfen(ordner, auftrag, zeilen = 6) {
  const ordnerLauf = path.join(ordner, 'plan', 'lauf');
  const datei = path.join(ordnerLauf, String(auftrag || '') + '.log');
  if (!fs.existsSync(datei)) return [];
  try {
    return fs.readFileSync(datei, 'utf8').split(/\r?\n/).filter((z) => z.trim()).slice(-zeilen);
  } catch {
    return [];
  }
}
