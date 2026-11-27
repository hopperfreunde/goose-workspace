// Gesamter Serverquelltext (server/**/*.ts) als ein Text, für Tests, die Aufrufstellen suchen.
// Seit S4 liegt der Code verteilt auf main.ts, server/laeufer/ und server/routen/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server');
export function serverQuelle() {
  const teile = [];
  const geh = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const a = path.join(d, e.name);
      if (e.isDirectory()) geh(a); else if (e.name.endsWith('.ts')) teile.push('// ==== ' + path.relative(server, a) + '\n' + fs.readFileSync(a, 'utf8'));
    }
  };
  geh(server);
  return teile.join('\n');
}
