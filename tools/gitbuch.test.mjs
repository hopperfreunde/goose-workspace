// Prüft das Logbuch des Reiters Git (Fahrplan S11): Spuren, Vorhabenbezug, Zustand der Nebenzweige.
// Die Grafik rechnet in web/src/gitSpuren.ts, die Daten kommen aus server/routen/gitbuch.ts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as plan from '../server/plan.ts';
import * as gitbuch from '../server/routen/gitbuch.ts';
import { spurenLegen, striche, tagArt, tagText, zustandText, zeitKurz, xVon } from '../web/src/gitSpuren.ts';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gitbuch-'));
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const schreiben = (name, text) => fs.writeFileSync(path.join(folder, name), text);
const committen = (text) => { git(folder, ['add', '-A']); git(folder, ['commit', '-m', text]); };

git(folder, ['init', '-b', 'master']);
git(folder, ['config', 'user.name', 'Test']);
git(folder, ['config', 'user.email', 'test@example.invalid']);
git(folder, ['config', 'commit.gpgsign', 'false']);
schreiben('zeile.txt', 'eins\n');
committen('Grundlage');
git(folder, ['tag', 'ursprung-vor-umbau-2026-11']);
schreiben('zeile.txt', 'eins\nzwei\n');
committen('Zweiter Schritt');

// Der Zweig des Vorhabens mit einem Commit, der die Nummer im Betreff trägt
git(folder, ['checkout', '-b', 'agent/v-67']);
schreiben('notiz.txt', 'neu\n');
committen('P03: Einbau fuer Nr. 67');
git(folder, ['tag', 'stand-2']);
git(folder, ['checkout', 'master']);

// Ein Zweig, der dieselbe Zeile ändert wie der Hauptzweig, also im Konflikt steht
git(folder, ['checkout', '-b', 'streit']);
schreiben('zeile.txt', 'von Streit\nzwei\n');
committen('Streit im Hauptzweig');
git(folder, ['checkout', 'master']);
schreiben('zeile.txt', 'von Meister\nzwei\n');
committen('Meister im Hauptzweig');

// Vorhaben Nr. 67 anlegen, damit die Zeile im Logbuch den Titel des Vorhabens bekommt.
// Erst nach den Git-Schritten: ein Wechsel auf den Hauptzweig nähme die Liste sonst wieder weg.
const pl = plan.emptyPlan();
pl.next = 67;
plan.createItem(folder, pl, { art: 'feature', titel: 'Notizen anlegen und sehen' });
plan.savePlan(folder, pl);

gitbuch.init({ git: async (cwd, args) => git(cwd, args), httpError: (status, msg) => Object.assign(new Error(msg), { status }) });

// 1. Logbuch: Hauptzweig durchgehend, Nebenzweig als Seitenspur
const log = await gitbuch.gitLog(folder, 50);
assert.equal(log.haupt, 'master');
assert.ok(log.zeilen.length >= 4);
const hauptIds = log.zeilen.filter((z) => z.uebernahme).map((z) => z.id);
assert.ok(hauptIds.length >= 3, 'die Kette des Hauptzweigs ist da');
assert.ok(log.spuren.some((s) => s.zweig === 'agent/v-67'), 'der Vorhabenzweig erscheint als Spur');

const { lagen, breite } = spurenLegen(log.zeilen, log.spuren);
for (const id of hauptIds) assert.equal(lagen.get(id).spur, 0, 'Hauptzweig liegt auf Spur 0');
const seitlich = log.spuren.find((s) => s.zweig === 'agent/v-67').commits[0];
assert.equal(lagen.get(seitlich).spur, 1, 'der Nebenzweig liegt auf Spur 1');
assert.ok(breite >= 28, 'Platz für zwei Spuren');
assert.ok(striche(log.zeilen, lagen).length >= log.zeilen.length - 1, 'Kinder hängen an ihren Eltern');
assert.ok(xVon(0) < xVon(1));

// 2. Übernahme von Nr. 67 mit Titel des Vorhabens und dem Tag ihres Stands
const uebernahme = log.zeilen.find((z) => z.nr === '67');
assert.ok(uebernahme, 'der Commit trägt die Nummer des Vorhabens');
assert.equal(uebernahme.titel, 'Notizen anlegen und sehen');
assert.deepEqual(uebernahme.tags, ['stand-2']);
assert.equal(uebernahme.herkunft, 'lauf', 'committet auf einem Agentenzweig');

// 3. Zustand und Vorschlag je Zweig
const karten = (await gitbuch.gitZweige(folder)).karten;
const streit = karten.find((k) => k.name === 'streit');
assert.equal(streit.zustand, 'konflikt');
assert.equal(streit.vorschlag, 'Hauptzweig einarbeiten');
assert.equal(zustandText(streit.zustand), 'Konflikt mit dem Hauptzweig');
const vorhaben = karten.find((k) => k.name === 'agent/v-67');
assert.equal(vorhaben.zustand, 'uebernehmbar');
assert.equal(vorhaben.anzeige, 'Vorhaben Nr. 67 · Notizen anlegen und sehen');
assert.match(vorhaben.vorschlag, /^Übernehmen \(1 Commit voraus\)$/);

// 4. Die Sicherung vor dem Umbau ist gekennzeichnet und wird als Sicherung erkannt
const grund = log.zeilen.find((z) => z.tags.includes('ursprung-vor-umbau-2026-11'));
assert.equal(grund.sicherung, true);
assert.equal(tagArt('ursprung-vor-umbau-2026-11'), 'sicherung');
assert.equal(tagText('ursprung-vor-umbau-2026-11'), 'Ursprung vor Umbau');
assert.equal(tagText('stand-2'), 'Stand 2');
assert.equal(tagArt('stand-2'), 'stand');

// 5. Löschen nur mit abgetipptem Zweignamen
await assert.rejects(() => gitbuch.zweigLoeschen(folder, 'streit', 'ja'), (e) => e.status === 400);
await assert.rejects(() => gitbuch.zweigLoeschen(folder, 'master', 'master'), (e) => e.status === 400);
const weg = await gitbuch.zweigLoeschen(folder, 'streit', 'streit');
assert.equal(weg.weg, 'streit');
assert.equal(weg.verloren, 1);
assert.ok(!(await gitbuch.gitZweige(folder)).karten.some((k) => k.name === 'streit'));

// 6. Zu einem alten Stand zurück: neuer Zweig, der Hauptzweig bleibt stehen
const alt = log.zeilen[log.zeilen.length - 1].id;
const zurueck = await gitbuch.zweigZurueck(folder, alt);
assert.equal(zurueck.commit, alt.slice(0, 7));
assert.equal(git(folder, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(), 'master');
assert.equal(git(folder, ['rev-parse', zurueck.zweig]).trim(), alt);
await assert.rejects(() => gitbuch.zweigZurueck(folder, 'keine-kennung'), (e) => e.status === 400);

// 7. Kleine Helfer
assert.match(zeitKurz('2026-11-26T17:08:00.000Z'), /^\d{2}\.\d{2}\. \d{2}:\d{2}$/);
assert.equal(zeitKurz('unsinn'), '');
assert.equal(gitbuch.nrAus(['agent/v-67'], ''), '67');
assert.equal(gitbuch.nrAus([], 'Merge P04: Pruefung Nr. 67'), '67');
assert.equal(gitbuch.nrAus([], 'ohne Nummer'), null);

fs.rmSync(folder, { recursive: true, force: true });
console.log('gitbuch: alle Proben bestanden');
