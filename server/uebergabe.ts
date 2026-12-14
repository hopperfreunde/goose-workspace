// Das Übergabeprotokoll beim Schnitt: Der Koordinator wird ein neuer Chat, der alte bleibt lesbar.
// Damit der neue nicht bei Null anfängt, bekommt er hier alles Wichtige in einem Blatt:
// Ziel, Register, geleitete Chats mit ihrem Ausgang, offene Fragen, letzte Entscheidungen und die Regeln.
import fs from 'node:fs';
import path from 'node:path';
import type { Db, Project } from './db.ts';
import * as koord from './koordinator.ts';
import * as register from './register.ts';

const liesRegister = (folder: string): register.Register => {
  try {
    const roh = fs.readFileSync(path.join(folder, 'plan', 'register.json'), 'utf8').replace(/^\uFEFF/, '');
    return register.clean(JSON.parse(roh));
  } catch { return register.leer(); }
};

const kopf = (folder: string, datei: string, max: number): string => {
  try {
    const roh = fs.readFileSync(path.join(folder, 'plan', datei), 'utf8').replace(/^\uFEFF/, '').trim();
    return roh.length > max ? roh.slice(0, max).trimEnd() + ' …' : roh;
  } catch { return ''; }
};

const schwanz = (folder: string, datei: string, max: number): string => {
  try {
    const roh = fs.readFileSync(path.join(folder, 'plan', datei), 'utf8').replace(/^\uFEFF/, '').trim();
    return roh.length > max ? '… ' + roh.slice(-max).trimStart() : roh;
  } catch { return ''; }
};

const ausgang = (db: Db, id: string): string => {
  const c = db.chat(id);
  if (!c) return 'Chat gibt es nicht mehr';
  const stand = c.outcome === 'done' ? 'fertig' : c.outcome === 'error' ? 'mit Fehler abgebrochen' : 'offen oder in Arbeit';
  return stand + (c.archived ? ', archiviert' : '') + (c.deleted_at ? ', gelöscht' : '');
};

/** Das Protokoll als Markdown. Reine Rechnung, damit es prüfbar bleibt. */
export function protokoll(db: Db, p: Project, altChat: string): string {
  const stand = koord.lies(db, p.id);
  const reg = liesRegister(p.folder);
  const g = register.gruppen(reg);
  const md = koord.modus(db, p.id);
  const z: string[] = [];
  const heute = new Date().toISOString().slice(0, 16).replace('T', ' ');

  z.push('# Übergabeprotokoll Koordinator');
  z.push('');
  z.push('Projekt: ' + p.name);
  z.push('Zeitpunkt: ' + heute);
  z.push('Schnitt: im Chat «' + (db.chat(altChat)?.title || altChat) + '» ist an dieser Stelle ein Abschnitt zu Ende. Alles darüber bleibt für Chris lesbar, du kennst es nicht; frag ihn, wenn dir etwas fehlt.');
  z.push('Autonomie: Stufe ' + koord.stufe(md) + ' von 2 — ' + koord.modusText(md));
  z.push('');

  const ziel = kopf(p.folder, 'ziel.md', 800);
  z.push('## Ziel');
  z.push(ziel || '(noch kein Ziel in plan/ziel.md festgehalten)');
  z.push('');

  z.push('## Register');
  z.push(reg.eintraege.length + ' Einträge · wartet ' + g.wartet.length + ' · läuft ' + g.laeuft.length
    + ' · als Nächstes ' + g.naechstes.length + ' · alles andere ' + g.eingeklappt.length);
  const reihe = (titel: string, liste: register.Eintrag[]) => {
    if (!liste.length) return;
    z.push('');
    z.push(titel + ':');
    for (const e of register.sortiert(liste).slice(0, 40)) z.push('- [' + e.id + '] ' + e.titel + (e.gewicht ? ' · Gewicht ' + e.gewicht : ''));
    if (liste.length > 40) z.push('- … und ' + (liste.length - 40) + ' weitere, sieh sie im Register an');
  };
  reihe('Läuft gerade', g.laeuft);
  reihe('Wartet auf Prüfung', g.wartet);
  reihe('Als Nächstes', g.naechstes);
  z.push('');

  const geleitet = stand.geleitet.map((id) => ({ id, c: db.chat(id) })).filter((x) => x.c);
  z.push('## Geleitete Chats (' + geleitet.length + ')');
  if (!geleitet.length) z.push('(keine)');
  for (const x of geleitet) z.push('- ' + (x.c!.title || x.id) + ' — ' + ausgang(db, x.id));
  z.push('');

  const fragen = koord.berichte(db, p.id).filter((b) => b.art === 'frage').slice(-5);
  if (fragen.length) {
    z.push('## Offene Fragen an Chris');
    for (const b of fragen) z.push('- ' + b.text);
    z.push('');
  }

  const meldungen = koord.berichte(db, p.id).filter((b) => b.art !== 'frage').slice(-5);
  if (meldungen.length) {
    z.push('## Letzte Meldungen');
    for (const b of meldungen) z.push('- ' + b.text);
    z.push('');
  }

  const entscheidungen = schwanz(p.folder, 'entscheidungen.md', 2500);
  if (entscheidungen) {
    z.push('## Letzte Entscheidungen (Auszug aus plan/entscheidungen.md)');
    z.push(entscheidungen);
    z.push('');
  }

  z.push('## Regeln, an die du dich hältst');
  z.push('- Du planst und achtest auf das Ziel. Den Code schreibst du nicht; du liest ihn nur (code_sehen) und gibst Aufträge.');
  z.push('- Neue Arbeit läuft auf eigenen Zweigen. Eingespielt in die laufende App wird nur, wenn Chris es anordnet.');
  z.push('- Höchstens drei Chats gleichzeitig, höchstens zwei ungeprüfte Wellen.');
  z.push('- Plandokumente gibst du dem Chat mit (plan_lesen, dann chat_starten mit dateien), nicht nur das Ziel.');
  z.push('- Ein Auftrag mit mehr als einer Handvoll Sätzen gehört in eine Paketdatei im Projekt: auftraege/JJJJ-MM-TT_thema.md mit Abschnitten. Das gilt nicht für Kleinigkeiten: ein Handgriff, ein Satz Ziel, nichts zu prüfen, bleibt eine Zeile im Auftrag.');
  z.push('- Je Paket genau eine Paketdatei. Beim Nachbessern änderst du diese Datei, statt eine zweite daneben zu legen. Sie bleibt liegen, bis das Paket fertig ist; danach gehört sie nach plan/ oder weg.');
  z.push('- Die Paketdatei gilt, nicht die Nachricht. Der Chat bekommt drei Sätze: lies die Datei, arbeite die Abschnitte ab, trage den Stand ein. Steht in deiner Nachricht etwas anderes als in der Datei, ist die Datei maßgeblich; du korrigierst sie, statt sie zu umgehen.');
  z.push('- Im Chat stehen nur funktionelle Sätze: was du tust, was fertig ist, was offen bleibt, welche Entscheidung du brauchst. Kein Nachdenken über mehrere Nachrichten, kein Wiederholen des Plans, keine Befehlskette von vorne.');
  z.push('- Was du tust, gehört als kurzer Bericht in den Verlauf; Fragen an Chris über an_chris_berichten.');
  return z.join('\n');
}

/** Schreibt das Protokoll ins Projekt, damit es dauerhaft nachlesbar ist. */
export function ablegen(p: Project, text: string): string {
  const rel = path.join('plan', 'uebergabe-koordinator.md');
  try {
    fs.mkdirSync(path.join(p.folder, 'plan'), { recursive: true });
    fs.writeFileSync(path.join(p.folder, rel), text + '\n', 'utf8');
    return rel.replace(/\\/g, '/');
  } catch { return ''; }
}
