// Schluessel je Sitzung. Ein Schluessel gilt nur fuer einen Chat und oeffnet nur die Chats, die in seinem Bereich liegen.
// Abgelegt in den Einstellungen der App (Schluessel «werkzeug.<chatId>»), damit er einen Serverneustart uebersteht.
// Zwei Rollen: «chat» sieht die eingetragene Liste, «koordinator» sieht seinen Chat und die von ihm geleiteten.
// Die Liste des Koordinators wird nicht gespeichert, sondern bei jeder Anfrage frisch aus dem Projekt gelesen
// (siehe chatwerkzeuge/koordinator.ts): ein neu geleiteter Chat ist sofort erreichbar, ein geloester sofort nicht mehr.
import crypto from 'node:crypto';

export type Rolle = 'chat' | 'koordinator';
export type Bereich = { schluessel: string; erlaubt: string[]; seit: string; rolle: Rolle; projekt: string | null };

// Nur die zwei Ablagen-Methoden, die hier gebraucht werden (die App liefert ihre Datenbank).
type Ablage = { getSetting(key: string): string | null; setSetting(key: string, value: string): void };

const PRAEFIX = 'werkzeug.';
const gleich = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Einen neuen Schluessel anlegen. Der Chat selbst ist immer erlaubt, auch wenn er nicht in der Liste steht.
export function anlegen(ablage: Ablage, chatId: string, erlaubt: string[], zusatz?: { rolle?: Rolle; projekt?: string | null }): Bereich {
  const bereich: Bereich = {
    schluessel: crypto.randomBytes(24).toString('hex'),
    erlaubt: [...new Set([chatId, ...(Array.isArray(erlaubt) ? erlaubt : [])].map(String).filter(Boolean))],
    seit: new Date().toISOString(),
    rolle: zusatz?.rolle === 'koordinator' ? 'koordinator' : 'chat',
    projekt: zusatz?.projekt ? String(zusatz.projekt) : null,
  };
  ablage.setSetting(PRAEFIX + chatId, JSON.stringify(bereich));
  return bereich;
}

export function entfernen(ablage: Ablage, chatId: string): void {
  ablage.setSetting(PRAEFIX + chatId, '');
}

// Der Bereich eines Chats, oder null.
export function bereich(ablage: Ablage, chatId: string): Bereich | null {
  const roh = ablage.getSetting(PRAEFIX + chatId);
  if (!roh) return null;
  try {
    const b = JSON.parse(roh);
    if (!b || typeof b.schluessel !== 'string' || !Array.isArray(b.erlaubt)) return null;
    return {
      schluessel: b.schluessel,
      erlaubt: b.erlaubt.map(String),
      seit: String(b.seit || ''),
      rolle: b.rolle === 'koordinator' ? 'koordinator' : 'chat',
      projekt: b.projekt ? String(b.projekt) : null,
    };
  } catch { return null; }
}

// Welcher Chat gehoert zu diesem Schluessel? Verglichen wird zeitkonstant, damit niemand den Schluessel errät.
export function zuSchluessel(ablage: Ablage, chatIds: string[], schluessel: string): { chatId: string; bereich: Bereich } | null {
  const gesucht = String(schluessel || '');
  if (!/^[0-9a-f]{48}$/.test(gesucht)) return null;
  for (const id of chatIds) {
    const b = bereich(ablage, id);
    if (b && gleich(b.schluessel, gesucht)) return { chatId: id, bereich: b };
  }
  return null;
}

export function darf(bereich: Bereich, kennung: string): boolean {
  return bereich.erlaubt.includes(String(kennung || ''));
}
