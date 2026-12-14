// Die Bausteine der Leinwand: fertige Stücke, die der Chat in ein Artefakt einbauen kann. Sie sind als
// HTML mit Tailwind-Klassen geschrieben; bei React wandelt der Chat class= in className= um.
// Getrennt von artefaktLeinwand.ts, damit beide Dateien klein bleiben.
import type { Baustein } from './artefaktLeinwand.ts';

const KARTE = '<div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">\n'
  + '  <h3 class="text-base font-semibold text-slate-800">Titel der Karte</h3>\n'
  + '  <p class="mt-1 text-sm text-slate-500">Kurzer Text, der erklärt, worum es geht.</p>\n'
  + '  <button class="mt-4 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Weiter</button>\n'
  + '</div>';

const KOPF = '<header class="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">\n'
  + '  <span class="text-sm font-semibold text-slate-800">Meine Seite</span>\n'
  + '  <nav class="ml-auto flex gap-1 text-sm text-slate-600">\n'
  + '    <a class="rounded-md px-2 py-1 hover:bg-slate-100" href="#">Übersicht</a>\n'
  + '    <a class="rounded-md px-2 py-1 hover:bg-slate-100" href="#">Einstellungen</a>\n'
  + '  </nav>\n'
  + '</header>';

const TABELLE = '<table class="w-full border-collapse text-sm">\n'
  + '  <thead><tr class="border-b border-slate-200 text-left text-slate-500">\n'
  + '    <th class="py-2 pr-4 font-medium">Position</th><th class="py-2 pr-4 font-medium">Menge</th><th class="py-2 font-medium">Preis</th>\n'
  + '  </tr></thead>\n'
  + '  <tbody>\n'
  + '    <tr class="border-b border-slate-100"><td class="py-2 pr-4">Espresso</td><td class="py-2 pr-4">2</td><td class="py-2">4,60 €</td></tr>\n'
  + '    <tr class="border-b border-slate-100"><td class="py-2 pr-4">Croissant</td><td class="py-2 pr-4">1</td><td class="py-2">2,30 €</td></tr>\n'
  + '  </tbody>\n'
  + '</table>';

const FORMULAR = '<form class="flex flex-col gap-3">\n'
  + '  <label class="flex flex-col gap-1 text-sm text-slate-600">Name\n'
  + '    <input class="rounded-lg border border-slate-300 px-3 py-2 text-slate-900" placeholder="Vor- und Nachname" />\n'
  + '  </label>\n'
  + '  <label class="flex flex-col gap-1 text-sm text-slate-600">E-Mail\n'
  + '    <input type="email" class="rounded-lg border border-slate-300 px-3 py-2 text-slate-900" placeholder="name@beispiel.de" />\n'
  + '  </label>\n'
  + '  <button class="self-start rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Absenden</button>\n'
  + '</form>';

const KENNZAHLEN = '<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">\n'
  + '  <div class="rounded-xl border border-slate-200 bg-white p-4">\n'
  + '    <div class="text-xs uppercase tracking-wide text-slate-500">Bestellungen</div>\n'
  + '    <div class="mt-1 text-2xl font-semibold text-slate-900">128</div>\n'
  + '    <div class="text-xs text-emerald-600">+12 % zur Vorwoche</div>\n'
  + '  </div>\n'
  + '  <div class="rounded-xl border border-slate-200 bg-white p-4">\n'
  + '    <div class="text-xs uppercase tracking-wide text-slate-500">Umsatz</div>\n'
  + '    <div class="mt-1 text-2xl font-semibold text-slate-900">2.140 €</div>\n'
  + '    <div class="text-xs text-slate-500">in den letzten 7 Tagen</div>\n'
  + '  </div>\n'
  + '  <div class="rounded-xl border border-slate-200 bg-white p-4">\n'
  + '    <div class="text-xs uppercase tracking-wide text-slate-500">Offen</div>\n'
  + '    <div class="mt-1 text-2xl font-semibold text-slate-900">6</div>\n'
  + '    <div class="text-xs text-amber-600">warten auf Antwort</div>\n'
  + '  </div>\n'
  + '</div>';

const REITER = '<div class="flex gap-1 border-b border-slate-200">\n'
  + '  <button class="border-b-2 border-slate-900 px-3 py-2 text-sm font-medium text-slate-900">Heute</button>\n'
  + '  <button class="px-3 py-2 text-sm text-slate-500 hover:text-slate-800">Diese Woche</button>\n'
  + '  <button class="px-3 py-2 text-sm text-slate-500 hover:text-slate-800">Diesen Monat</button>\n'
  + '</div>';

const HINWEIS = '<div role="status" class="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">\n'
  + '  <span class="mt-0.5">!</span>\n'
  + '  <span>Hier steht ein Hinweis, der kurz erklärt, was zu tun ist.</span>\n'
  + '</div>';

const SUCHE = '<div class="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2">\n'
  + '  <svg class="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>\n'
  + '  <input class="w-full border-0 bg-transparent text-sm text-slate-900 outline-none" placeholder="Suchen …" />\n'
  + '  <kbd class="rounded border border-slate-200 px-1.5 text-xs text-slate-400">/</kbd>\n'
  + '</div>';

const LISTE = '<ul class="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">\n'
  + '  <li class="flex items-center gap-3 p-3">\n'
  + '    <span class="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-sm">MK</span>\n'
  + '    <span class="flex-1"><span class="block text-sm font-medium text-slate-800">Mara Klein</span><span class="block text-xs text-slate-500">Bestellung 1042</span></span>\n'
  + '    <span class="text-sm text-slate-600">24,90 €</span>\n'
  + '  </li>\n'
  + '  <li class="flex items-center gap-3 p-3">\n'
  + '    <span class="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-sm">TB</span>\n'
  + '    <span class="flex-1"><span class="block text-sm font-medium text-slate-800">Tom Berger</span><span class="block text-xs text-slate-500">Bestellung 1041</span></span>\n'
  + '    <span class="text-sm text-slate-600">12,00 €</span>\n'
  + '  </li>\n'
  + '</ul>';

const KARTENRASTER = '<div class="grid grid-cols-2 gap-4 sm:grid-cols-3">\n'
  + '  <article class="overflow-hidden rounded-xl border border-slate-200 bg-white">\n'
  + '    <div class="h-28 bg-slate-100"></div>\n'
  + '    <div class="p-3"><h3 class="text-sm font-medium text-slate-800">Wollmütze</h3><p class="text-xs text-slate-500">19,00 €</p></div>\n'
  + '  </article>\n'
  + '  <article class="overflow-hidden rounded-xl border border-slate-200 bg-white">\n'
  + '    <div class="h-28 bg-slate-100"></div>\n'
  + '    <div class="p-3"><h3 class="text-sm font-medium text-slate-800">Schal</h3><p class="text-xs text-slate-500">24,00 €</p></div>\n'
  + '  </article>\n'
  + '  <article class="overflow-hidden rounded-xl border border-slate-200 bg-white">\n'
  + '    <div class="h-28 bg-slate-100"></div>\n'
  + '    <div class="p-3"><h3 class="text-sm font-medium text-slate-800">Handschuhe</h3><p class="text-xs text-slate-500">15,50 €</p></div>\n'
  + '  </article>\n'
  + '</div>';

const DIALOG = '<div class="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl ring-1 ring-slate-900/10">\n'
  + '  <h2 class="text-base font-semibold text-slate-900">Bestellung stornieren?</h2>\n'
  + '  <p class="mt-2 text-sm text-slate-600">Die Bestellung 1042 wird entfernt. Das lässt sich nicht rückgängig machen.</p>\n'
  + '  <div class="mt-5 flex justify-end gap-2">\n'
  + '    <button class="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">Behalten</button>\n'
  + '    <button class="rounded-lg bg-rose-600 px-3 py-2 text-sm text-white hover:bg-rose-700">Stornieren</button>\n'
  + '  </div>\n'
  + '</div>';

const SCHRITTE = '<ol class="flex items-center gap-2 text-sm">\n'
  + '  <li class="flex items-center gap-2"><span class="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs text-white">1</span><span class="text-slate-800">Warenkorb</span></li>\n'
  + '  <li class="h-px flex-1 bg-slate-300"></li>\n'
  + '  <li class="flex items-center gap-2"><span class="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs text-white">2</span><span class="text-slate-800">Adresse</span></li>\n'
  + '  <li class="h-px flex-1 bg-slate-200"></li>\n'
  + '  <li class="flex items-center gap-2"><span class="flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 text-xs text-slate-500">3</span><span class="text-slate-500">Zahlung</span></li>\n'
  + '</ol>';

const ZEITLEISTE = '<ol class="relative border-l border-slate-200 pl-4">\n'
  + '  <li class="mb-4"><span class="absolute -left-1.5 h-3 w-3 rounded-full bg-slate-900"></span>\n'
  + '    <div class="text-sm font-medium text-slate-800">Bestellung eingegangen</div>\n'
  + '    <div class="text-xs text-slate-500">Heute, 09:14</div></li>\n'
  + '  <li class="mb-4"><span class="absolute -left-1.5 h-3 w-3 rounded-full bg-emerald-500"></span>\n'
  + '    <div class="text-sm font-medium text-slate-800">Bezahlt</div>\n'
  + '    <div class="text-xs text-slate-500">Heute, 09:20</div></li>\n'
  + '  <li><span class="absolute -left-1.5 h-3 w-3 rounded-full bg-slate-300"></span>\n'
  + '    <div class="text-sm font-medium text-slate-500">Versandt</div>\n'
  + '    <div class="text-xs text-slate-400">offen</div></li>\n'
  + '</ol>';

const PREISE = '<div class="grid grid-cols-1 gap-4 sm:grid-cols-3">\n'
  + '  <div class="rounded-xl border border-slate-200 bg-white p-5">\n'
  + '    <div class="text-sm font-medium text-slate-600">Basis</div>\n'
  + '    <div class="mt-2 text-2xl font-semibold text-slate-900">0 €</div>\n'
  + '    <p class="mt-1 text-xs text-slate-500">Für den Anfang</p>\n'
  + '    <button class="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800">Wählen</button>\n'
  + '  </div>\n'
  + '  <div class="rounded-xl border-2 border-slate-900 bg-white p-5">\n'
  + '    <div class="text-sm font-medium text-slate-900">Team</div>\n'
  + '    <div class="mt-2 text-2xl font-semibold text-slate-900">19 €<span class="text-sm font-normal text-slate-500">/Monat</span></div>\n'
  + '    <p class="mt-1 text-xs text-slate-500">Für bis zu fünf Personen</p>\n'
  + '    <button class="mt-4 w-full rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Wählen</button>\n'
  + '  </div>\n'
  + '  <div class="rounded-xl border border-slate-200 bg-white p-5">\n'
  + '    <div class="text-sm font-medium text-slate-600">Betrieb</div>\n'
  + '    <div class="mt-2 text-2xl font-semibold text-slate-900">49 €<span class="text-sm font-normal text-slate-500">/Monat</span></div>\n'
  + '    <p class="mt-1 text-xs text-slate-500">Mit Berichten und Export</p>\n'
  + '    <button class="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800">Wählen</button>\n'
  + '  </div>\n'
  + '</div>';

const LEER = '<div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">\n'
  + '  <div class="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-400 ring-1 ring-slate-200">–</div>\n'
  + '  <h3 class="mt-3 text-sm font-medium text-slate-800">Noch nichts vorhanden</h3>\n'
  + '  <p class="mt-1 text-xs text-slate-500">Sobald der erste Eintrag da ist, erscheint er hier.</p>\n'
  + '  <button class="mt-4 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Eintrag anlegen</button>\n'
  + '</div>';

export const BAUSTEINE: Baustein[] = [
  { key: 'karte', name: 'Karte', zweck: 'Ein Kästchen für einen Inhalt mit Überschrift, Text und Knopf', code: KARTE },
  { key: 'kopf', name: 'Kopfleiste', zweck: 'Name der Seite und ein paar Verweise ganz oben', code: KOPF },
  { key: 'tabelle', name: 'Tabelle', zweck: 'Zeilen mit Spalten, zum Beispiel eine Speisekarte oder Preise', code: TABELLE },
  { key: 'formular', name: 'Formular', zweck: 'Felder zum Ausfüllen mit einem Absendeknopf', code: FORMULAR },
  { key: 'kennzahlen', name: 'Kennzahlen', zweck: 'Drei Zahlen mit kurzer Erklärung nebeneinander', code: KENNZAHLEN },
  { key: 'reiter', name: 'Reiter', zweck: 'Mehrere Ansichten, von denen eine gewählt ist', code: REITER },
  { key: 'hinweis', name: 'Hinweis', zweck: 'Ein farbiges Kästchen für eine wichtige Bemerkung', code: HINWEIS },
  { key: 'suche', name: 'Suche', zweck: 'Suchfeld mit Symbol und Tastenkürzel', code: SUCHE },
  { key: 'liste', name: 'Liste', zweck: 'Personen oder Posten untereinander, mit Bild und Preis', code: LISTE },
  { key: 'kartenraster', name: 'Kartenraster', zweck: 'Mehrere kleine Karten nebeneinander, etwa Waren', code: KARTENRASTER },
  { key: 'dialog', name: 'Dialog', zweck: 'Ein Fenster, das nachfragt, bevor etwas passiert', code: DIALOG },
  { key: 'schritte', name: 'Schritte', zweck: 'Ein Weg in Abschnitten, mit dem jetzigen Stand', code: SCHRITTE },
  { key: 'zeitleiste', name: 'Zeitleiste', zweck: 'Was wann passiert ist, von oben nach unten', code: ZEITLEISTE },
  { key: 'preise', name: 'Preise', zweck: 'Drei Pakete nebeneinander, eines hervorgehoben', code: PREISE },
  { key: 'leer', name: 'Leerzustand', zweck: 'Eine freundliche Fläche, solange noch nichts da ist', code: LEER },
];
