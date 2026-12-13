// Werkzeugserver eines einzelnen Chats. Startet als eigener Prozess, spricht MCP ueber die Standardein- und -ausgabe
// (MCP ist die Sprachnorm, mit der Goose Werkzeugserver aufruft) und kennt genau zwei Werkzeuge.
// Er entscheidet nichts selbst: jeder Aufruf geht an die App, und die App prueft am Schluessel, welche Chats erreichbar sind.
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';

// Adresse und Schluessel kommen als Aufrufargument (Goose erlaubt keine Geheimnisse in der Umgebung).
function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? String(process.argv[i + 1]) : '';
}
const BASIS = (arg('basis') || process.env.GOOSE_WERKZEUG_BASIS || '').replace(/\/+$/, '');
const SCHLUESSEL = arg('schluessel') || process.env.GOOSE_WERKZEUG_SCHLUESSEL || '';

if (!BASIS || !SCHLUESSEL) {
  process.stderr.write('Werkzeugserver: Basisadresse oder Schluessel fehlt\n');
  process.exit(2);
}

async function ruf(pfad, koerper) {
  let antwort;
  try {
    antwort = await fetch(BASIS + pfad, {
      method: koerper ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-werkzeug-schluessel': SCHLUESSEL },
      body: koerper ? JSON.stringify(koerper) : undefined,
      signal: AbortSignal.timeout(30000),
    });
  } catch (e) {
    throw new Error('Die App ist nicht erreichbar: ' + (e && e.message ? e.message : String(e)));
  }
  let daten = null;
  try { daten = await antwort.json(); } catch { /* Antwort ohne Inhalt */ }
  if (!antwort.ok) throw new Error((daten && daten.error) || 'Die App antwortet mit ' + antwort.status);
  return daten || {};
}

const text = (t) => ({ content: [{ type: 'text', text: String(t) }] });
const abgelehnt = (t) => ({ content: [{ type: 'text', text: String(t) }], isError: true });

serveStdio(() => {
  const server = new McpServer({ name: 'chatwerkzeuge', version: '0.1.0' }, { capabilities: { tools: {} } });

  server.registerTool('chats_auflisten', {
    title: 'Chats auflisten',
    description: 'Listet die Chats, die dieser Sitzung erreichbar sind, je Zeile Kennung, Titel und Projekt.',
    inputSchema: z.object({}),
  }, async () => {
    try {
      const d = await ruf('/api/werkzeuge/chats');
      const zeilen = (d.chats || []).map((c) => c.kennung + ' | ' + c.titel + (c.projekt ? ' | ' + c.projekt : ''));
      return text(zeilen.length ? zeilen.join('\n') : 'Keine Chats erreichbar');
    } catch (e) { return abgelehnt('Fehler: ' + e.message); }
  });

  server.registerTool('nachricht_senden', {
    title: 'Nachricht senden',
    description: 'Schickt einen Text in einen erreichbaren Chat. Die Kennung kommt aus «Chats auflisten».',
    inputSchema: z.object({
      kennung: z.string().describe('Kennung des Zielchats aus «Chats auflisten»'),
      text: z.string().describe('Der Text der Nachricht'),
    }),
  }, async ({ kennung, text: nachricht }) => {
    try {
      if (!String(nachricht || '').trim()) return abgelehnt('Abgelehnt: Der Text ist leer.');
      const d = await ruf('/api/werkzeuge/nachricht', { kennung, text: nachricht });
      return text('Zugestellt an ' + (d.titel || kennung) + '.');
    } catch (e) { return abgelehnt('Abgelehnt: ' + e.message); }
  });

  return server;
});
