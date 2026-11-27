// S9: Der Rezeptchat ist eine Altlast. Bestehende Rezeptchats werden einmalig zu normalen Chats.
// Der Verlauf bleibt in jedem Fall erhalten; ein Chat ohne Sitzung, also nie gestartet, wandert ins Archiv,
// damit die Seitenleiste keine leeren Eintraege zeigt. Ist er der einzige Chat seines Projekts, bleibt er stehen.
import type { Db } from './db.ts';

export type Umstellung = { umgestellt: number; archiviert: number };

export function umstellen(db: Db): Umstellung {
  const out: Umstellung = { umgestellt: 0, archiviert: 0 };
  for (const c of db.rezeptChats()) {
    const geschwister = c.project_id
      ? db.chatsOfProject(c.project_id).filter((x) => !x.deleted_at && !x.archived && x.id !== c.id).length
      : 0;
    if (!c.session_id && geschwister > 0) { db.setRecipe(c.id, false); db.archiveChat(c.id); out.archiviert++; continue; }
    db.setRecipe(c.id, false);
    out.umgestellt++;
  }
  return out;
}
