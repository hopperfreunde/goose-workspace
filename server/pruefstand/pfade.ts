// Gemeinsamer Ort der Prüfstands-Daten. Rezepte und ihre Varianten gelten für alle Projekte; deshalb gibt es genau
// eine Ablage, einen Stand und ein Protokoll. Der Ort ist überschreibbar, damit Prüfungen in einem eigenen Ordner
// arbeiten und den echten Stand nicht anfassen.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STANDARD = path.join(ROOT, 'data', 'pruefstand');

export function daten(): string { return process.env.GOOSE_PRUEFSTAND_DATEN?.trim() || STANDARD; }
