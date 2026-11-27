// Reiter Lauf (Schritt S8): was gerade arbeitet – laufende Vorhaben aller Projekte und arbeitende Chats.
// Liegt hier statt in main.ts, weil main.ts seine Zeilengrenze schon erreicht hat und nicht weiter wachsen darf.
// Die Werte von main.ts kommen als haupt herein (kein eigenes init nötig).
import http from 'node:http';
import * as plan from '../plan.ts';
import * as usage from '../usage.ts';
import * as rollen from '../rollen.ts';
import * as leiter from '../leiter.ts';
import { runner } from '../laeufer/runner.ts';
import { RS, anbieterVon } from '../laeufer/zustand.ts';
import { isRunChat, ablaufChats } from '../laeufer/verlauf.ts';
import { WEITER } from './weiter.ts';
import type { Haupt } from '../main.ts';

const STILLE_WARN = 240; // Sekunden ohne Lebenszeichen, ab denen ein Lauf als hängend gilt

// Zustand eines Laufs in einem Wort: arbeitet, wartet auf dich oder hängt
const zustandVon = (c: any): 'arbeitet' | 'wartet' | 'haengt' => (c.waiting ? 'wartet' : Number(c.stille) > STILLE_WARN ? 'haengt' : 'arbeitet');

// Arbeitende Chats (freie und Projekt-Chats). Vorhabenläufe zeigt der Runner in eigener Zeile, sie sind hier ausgenommen.
// Lebenszeichen ist die Zeit des letzten Ereignisses; die Rolle kommt aus dem Modell des Durchgangs.
function chatZeilen(haupt: Haupt) {
  const jetzt = Date.now();
  return haupt.db.chats().filter((c: any) => !isRunChat(c) && !ablaufChats.has(c.id)).map((c: any) => ({ c, l: haupt.live.get(c.id) })).filter((x: any) => x.l && (x.l.prompting || x.l.runId || x.l.permission || x.l.recipeParams || x.l.rueckfrage)).map(({ c, l }: any) => {
    const p = c.project_id ? haupt.db.project(c.project_id) : null;
    const rv = String((l.configOptions || []).find((o: any) => o.id === 'model')?.currentValue || '');
    let g: any = null; try { if (rv && l.promptStart) g = (usage.seit(haupt.llDir(), l.promptStart - 1000) as any)[rv] || null; } catch { /* ohne Modellangabe */ }
    const a = g ? anbieterVon(String(g.modell), g.kh) : { anbieter: '', lokal: false };
    return {
      id: c.id, titel: c.title, projekt: c.project_id || null, projektName: p ? p.name : null,
      wartetAufDich: !!(l.permission || l.recipeParams || l.rueckfrage), zustand: l.permission || l.recipeParams || l.rueckfrage ? 'wartet' : 'arbeitet',
      seit: l.prompting ? l.promptStart : 0, zuletzt: l.events.length ? Number((l.events[l.events.length - 1] as any).ts) || 0 : 0, jetzt,
      rolle: rv ? rollen.anzeigeName(rv) : '', modell: g ? String(g.modell).replace(/^.*\//, '') : '', aufrufe: g ? g.req : 0, anbieter: a.anbieter, lokal: a.lokal,
    };
  });
}

// Laufende Vorhaben aller Projekte: je Projekt eine Zeile, Subagenten nur gezählt (Schritte und letzte Rolle),
// die einzelne Aufzählung bleibt dem Detail des aktuellen Projekts vorbehalten.
function vorhabenZeilen(haupt: Haupt) {
  const out: any[] = [];
  for (const p of haupt.db.projects()) {
    const v: any = runner.view(p.id); const c = v?.cur; if (!c) continue;
    let titel = String(c.itemId); try { titel = plan.loadPlan(p.folder).items.find((x: any) => x.id === c.itemId)?.titel || titel; } catch { /* unlesbare Liste */ }
    const schritte = RS(p.id).cur?.wer || [];
    const w: any = c.wer || null;
    out.push({
      pid: p.id, projekt: p.name, itemId: c.itemId, nr: String(c.itemId).replace(/^v-?/, ''), titel, chatId: c.chatId,
      schritt: c.schritt || '', start: c.start || 0, netSec: Math.round((Number(c.netMs) || 0) / 1000),
      zustand: zustandVon(c), rolle: w ? w.text : '', modell: w ? w.modell || '' : '', abo: w ? w.art === 'abo' : false, lokal: w ? !!w.lokal : false,
      schritte: schritte.length, letzteRolle: schritte.length ? rollen.anzeigeName('rolle-' + schritte[schritte.length - 1].rolle) : '',
    });
  }
  return out;
}

export async function routenLauf(haupt: Haupt, res: http.ServerResponse, m: string, parts: string[]) {
  // Eskalationsleiter (S15): je Rolle und Modell, wie oft sie erfolgreich war, mit Tokens und Dauer je Runde.
  if (parts[1] === 'leiter' && parts[2] && !parts[3] && m === 'GET') {
    const p = haupt.db.project(parts[2]); if (!p) { haupt.json(res, 404, { error: 'Projekt nicht gefunden' }); return; }
    const es = leiter.lies(p.folder);
    haupt.json(res, 200, { summe: leiter.summe(es), eintraege: es.slice(-40).reverse() }); return;
  }
  if (parts[1] !== 'lauf' || parts[2] || m !== 'GET') return WEITER;
  haupt.json(res, 200, { jetzt: Date.now(), chats: chatZeilen(haupt), vorhaben: vorhabenZeilen(haupt) });
}
