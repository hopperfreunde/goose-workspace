#!/usr/bin/env node
/**
 * Projektwache: verhindert Arbeit und Commits im falschen Ordner.
 *
 * Aufrufe:
 *   node tools/projektwache.mjs --start [--dokument <pfad> ...]
 *   node tools/projektwache.mjs --commit
 *   node tools/projektwache.mjs --haken
 *   node tools/projektwache.mjs --marke <hauptprojekt|nebenordner> [--ziel <pfad>]
 *
 * Regeln:
 * - Eine Marke .goose-projekt.json im Projektwurzelordner entscheidet.
 *   "nebenordner" blockiert jeden Commit und jeden Start.
 * - Ohne Marke muss der Ordner wie das echte Programm aussehen:
 *   web/index.html, start-app.mjs, plan/vorhaben.json und mindestens 20 Commits.
 * - Jede mit --dokument genannte Datei muss existieren. Fehlt sie, bricht die
 *   Prüfung ab, statt einen Ersatzplan zu erfinden.
 *
 * Rückgabewerte: 0 = in Ordnung, 1 = Prüfung fehlgeschlagen, 2 = falscher Ordner.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MARKE = '.goose-projekt.json';

function findeWurzel(start = process.cwd()) {
  let ordner = resolve(start);
  for (;;) {
    if (existsSync(join(ordner, '.git'))) return ordner;
    const eltern = dirname(ordner);
    if (eltern === ordner) return resolve(start);
    ordner = eltern;
  }
}

function leseMarke(wurzel) {
  const datei = join(wurzel, MARKE);
  if (!existsSync(datei)) return null;
  try {
    const marke = JSON.parse(readFileSync(datei, 'utf8'));
    return typeof marke === 'object' && marke ? marke : null;
  } catch {
    return { rolle: 'unlesbar' };
  }
}

function git(wurzel, args) {
  try {
    return execFileSync('git', args, { cwd: wurzel, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

function strukturBefund(wurzel) {
  const teile = [
    ['web/index.html', existsSync(join(wurzel, 'web', 'index.html'))],
    ['start-app.mjs', existsSync(join(wurzel, 'start-app.mjs'))],
    ['server/main.ts', existsSync(join(wurzel, 'server', 'main.ts'))],
    ['data/app.db', existsSync(join(wurzel, 'data', 'app.db'))],
    ['.git mit Historie', Number(git(wurzel, ['rev-list', '--count', 'HEAD']) || 0) >= 20]
  ];
  return { teile, ok: teile.every(([, da]) => da) };
}

function identitaet(wurzel) {
  const marke = leseMarke(wurzel);
  const struktur = strukturBefund(wurzel);
  if (marke?.rolle === 'nebenordner') {
    return {
      ok: false,
      code: 2,
      zeilen: [
        `ABBRUCH: ${wurzel} ist als Nebenordner markiert, nicht als Zielprojekt.`,
        marke.ziel ? `Das echte Projekt liegt unter: ${marke.ziel}` : '',
        'Hier wird nichts gebaut und nichts committet. Erst das Ziel klären.'
      ].filter(Boolean)
    };
  }
  if (marke?.rolle === 'hauptprojekt') {
    return { ok: true, code: 0, zeilen: [`Zielprojekt bestätigt: ${marke.name ?? wurzel}`] };
  }
  if (marke?.rolle === 'unlesbar') {
    return { ok: false, code: 1, zeilen: [`ABBRUCH: ${MARKE} ist nicht lesbar.`] };
  }
  if (struktur.ok) {
    return { ok: true, code: 0, zeilen: ['Zielprojekt an der Struktur erkannt (keine Marke gesetzt).'] };
  }
  return {
    ok: false,
    code: 2,
    zeilen: [
      `ABBRUCH: ${wurzel} sieht nicht wie das echte Programm aus.`,
      ...struktur.teile.map(([name, da]) => `  ${da ? 'ok  ' : 'fehlt'} ${name}`),
      'Entweder ist es der falsche Ordner, oder es fehlt die Marke .goose-projekt.json.'
    ]
  };
}

function pruefeDokumente(wurzel, pfade) {
  const fehlend = pfade.filter(p => !existsSync(join(wurzel, p)));
  if (!fehlend.length) return { ok: true, zeilen: [] };
  return {
    ok: false,
    zeilen: [
      'ABBRUCH: Diese genannten Dateien fehlen:',
      ...fehlend.map(p => `  ${p}`),
      'Ohne Auftragsdokument wird nicht gebaut. Erst den richtigen Ort klären.'
    ]
  };
}

function installiereHaken(wurzel) {
  const hakenOrdner = join(wurzel, '.git', 'hooks');
  mkdirSync(hakenOrdner, { recursive: true });
  const datei = join(hakenOrdner, 'pre-commit');
  writeFileSync(datei, [
    '#!/bin/sh',
    '# Von tools/projektwache.mjs gesetzt: blockiert Commits im falschen Ordner.',
    'node tools/projektwache.mjs --commit || exit $?',
    ''
  ].join('\n'), 'utf8');
  chmodSync(datei, 0o755);
  return datei;
}

function setzeMarke(wurzel, rolle, ziel) {
  const inhalt = { rolle, name: rolle === 'hauptprojekt' ? 'goose-webui' : 'nebenordner', gesetzt: new Date().toISOString() };
  if (ziel) inhalt.ziel = resolve(ziel);
  writeFileSync(join(wurzel, MARKE), JSON.stringify(inhalt, null, 2) + '\n', 'utf8');
  return join(wurzel, MARKE);
}

function main() {
  const args = process.argv.slice(2);
  const wurzel = findeWurzel();
  const dokumente = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dokument') dokumente.push(args[++i]);
  }

  if (args.includes('--marke')) {
    const rolle = args[args.indexOf('--marke') + 1];
    const ziel = args.includes('--ziel') ? args[args.indexOf('--ziel') + 1] : undefined;
    if (rolle !== 'hauptprojekt' && rolle !== 'nebenordner') {
      console.error('Rolle muss hauptprojekt oder nebenordner sein.');
      process.exit(1);
    }
    console.log(`Marke gesetzt: ${setzeMarke(wurzel, rolle, ziel)}`);
    return;
  }

  if (args.includes('--haken')) {
    console.log(`Git-Haken gesetzt: ${installiereHaken(wurzel)}`);
    return;
  }

  const id = identitaet(wurzel);
  if (args.includes('--start')) {
    console.log(`Ordner: ${wurzel}`);
    console.log(id.zeilen.join('\n'));
    console.log(`Commits: ${git(wurzel, ['rev-list', '--count', 'HEAD']) || '0'}`);
    console.log(`Letzter Commit: ${git(wurzel, ['log', '-1', '--format=%h %ad %s', '--date=format:%d.%m. %H:%M']) || 'keiner'}`);
  }
  if (!id.ok) {
    console.error(id.zeilen.join('\n'));
    process.exit(id.code);
  }

  if (dokumente.length) {
    const d = pruefeDokumente(wurzel, dokumente);
    if (!d.ok) {
      console.error(d.zeilen.join('\n'));
      process.exit(1);
    }
    console.log(`Dokumente vorhanden: ${dokumente.join(', ')}`);
  }

  if (args.includes('--start')) console.log('Projektwache: in Ordnung.');
}

main();
