// Rückgabe einer ausgelagerten Route, wenn sie die Anfrage nicht bearbeitet hat: dann prüft main.ts die nächsten Routen.
export const WEITER = Symbol('weiter');
