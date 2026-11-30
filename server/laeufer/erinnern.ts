// Erinnern: was ein Lauf als Fehler erkannt hat, wird in die Erfahrung geschrieben (plan/erfahrung.*).
// Der Text ist bewusst als allgemeine Regel formuliert, nicht als Symptomnotiz: die nächste Rolle soll daraus
// ableiten, wie sie es richtig macht, und nicht nur «hier war ein Fehler». Aufrufer sind die Stellen im Ablauf,
// an denen ein Fehler festgestellt wird; hier wird nur formuliert und abgelegt, nie entschieden.
// Reine Dateiarbeit: ein Fehler beim Merken darf den Lauf nie anhalten.
import * as erfahrung from '../erfahrung.ts';
import type { Pruefung } from './verlauf.ts';

const kurz = (t: unknown, n = 200) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Abnahmekriterien ohne Maschinenbeleg: das Vorhaben geht als ungeprüft durch, und die nächste Planung weiss warum.
export function unbewiesen(folder: string, id: string, v: Pruefung): void {
  try {
    const ks = (v.info?.kriterien || []).filter((k) => k.erfuellt !== false && !(k.beleg === 'maschine' || k.beleg === 'browser'));
    for (const k of ks.slice(0, 3)) {
      erfahrung.merken(folder, {
        art: 'beweis',
        vorgang: 'Abnahmekriterium ohne Maschinenbeleg',
        ursache: k.kriterium || 'ohne Text',
        regel: 'Ein Kriterium gilt nur als erfüllt, wenn ein Befehl es belegt, der eine im Diff geänderte Datei ausführt, oder ein Projektprüfskript (PRUEFEN.md). Nenne im Paket gleich den Befehl, der die Änderung wirklich ausführt; ein Test, der schon vorher bestand, beweist nichts.',
      });
    }
    if (!ks.length && v.urteil === 'UNGEPRUEFT') erfahrung.merken(folder, { art: 'beweis', vorgang: 'Vorhaben ohne Beweis', ursache: v.text, regel: 'Ohne beschriebene Abnahmekriterien und ohne lauffähigen Befehl bleibt ein Vorhaben ungeprüft. Beschreibe im Auftrag, woran man das Ergebnis erkennt, und wie man es prüft.' });
  } catch { /* Erinnerung ist Beiwerk */ }
}

// Der Prüfer hat Kriterien widerlegt: die Ursache gehört in die nächste Planung, nicht nur in den Chat.
export function widerlegt(folder: string, id: string, v: Pruefung): void {
  try {
    const ks = (v.info?.kriterien || []).filter((k) => k.erfuellt === false);
    for (const k of ks.slice(0, 3)) {
      erfahrung.merken(folder, {
        art: 'pruefer',
        vorgang: 'Prüfer hat Abnahmekriterium widerlegt',
        ursache: (k.kriterium || 'ohne Text') + (k.grund ? ' — ' + k.grund : ''),
        regel: 'Bevor dasselbe Paket erneut umgesetzt wird, muss der Auftrag sagen, welcher Befehl das Kriterium belegt und wo im Code es sitzt. Ein zweiter Versuch ohne diese Angabe wiederholt nur den ersten.',
      });
    }
  } catch { /* */ }
}

// Ein Abnahmekommando eines Pakets ist gescheitert: der Befehl und die Fehlerzeile sind die Lehre.
export function abnahme(folder: string, paket: string, grund: string): void {
  try {
    erfahrung.merken(folder, {
      art: 'abnahme',
      vorgang: 'Abnahmekommando im Paket ' + paket + ' gescheitert',
      ursache: kurz(grund, 300),
      regel: 'Ein Paket ist erst erledigt, wenn genau sein Abnahmekommando im Arbeitsordner läuft. Prüfe den Befehl vor dem Umsetzen einmal selbst (Ordner, Werkzeug, Pfad) und ändere ihn im Plan, statt ihn zu umgehen.',
    });
  } catch { /* */ }
}

// Das Kommando ist in dieser Umgebung nicht lauffähig (fehlendes Werkzeug, falscher Ordner): kein Verschulden des Pakets.
export function umgebung(folder: string, paket: string, grund: string): void {
  try {
    erfahrung.merken(folder, {
      art: 'umgebung',
      vorgang: 'Abnahmekommando im Paket ' + paket + ' nicht lauffähig',
      ursache: kurz(grund, 300),
      regel: 'Plane nur Befehle, die im Arbeitsordner ohne Zusatzwerkzeuge laufen: kein cd in einen anderen Ordner, kein globales Werkzeug, kein Dienst, der erst gestartet werden muss. Fehlt eines, ist das ein Planfehler und gehört in den Plan, nicht in die Umsetzung.',
    });
  } catch { /* */ }
}

// Der Planer hat keinen brauchbaren Plan geliefert.
export function plan(folder: string, was: string): void {
  try {
    erfahrung.merken(folder, { art: 'plan', vorgang: 'Planer ohne brauchbaren Plan', ursache: kurz(was, 300), regel: 'Ein Plan besteht aus Paketen mit Datei, Ziel und einem Abnahmekommando, das im Arbeitsordner wirklich läuft. Ein Plan ohne Pakete oder nur mit Prüfpaketen ist kein Plan.' });
  } catch { /* */ }
}

// Der Größenwächter hat zugeschlagen: die Lehre ist, von Anfang an klein zu planen.
export function groesse(folder: string, text: string): void {
  try {
    erfahrung.merken(folder, { art: 'groesse', vorgang: 'Datei über der Größengrenze', ursache: kurz(text, 300), regel: 'Plane neues Verhalten von Anfang an in einer eigenen kleinen Datei (unter 250 Zeilen) und lasse eine große Datei nicht weiter wachsen. Wird eine große Datei angefasst, wandert ein Teil ihres Inhalts vorher in eine eigene Datei.' });
  } catch { /* */ }
}
