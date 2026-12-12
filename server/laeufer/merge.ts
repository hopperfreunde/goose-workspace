// Zusammenführen nach bestandener Prüfung (aus dem Direktlauf ausgelagert, verhaltensgleich).
// Warum hier: Der Block ist in sich geschlossen und machte den Läufer länger als die Größensperre erlaubt.
// Er ändert nichts an der Entscheidung, wer wann zusammenführt; die Regeln (mergeErlaubt, mergeAus) kommen von außen.

export type MergeUmgebung = {
  git: (dir: string, args: string[], timeout?: number) => Promise<string>;
  folder: string;
  ident: string[];
  id: string;
  wt: { path: string; base: string; branch: string };
  einwand?: boolean;
  erlaubt: boolean;
  ausGrund: string;
  stand: (folder: string, ids: string[]) => Promise<string | null>;
};

export async function zusammenfuehren(o: MergeUmgebung): Promise<string> {
  let merged = '';
  try {
    const head = (await o.git(o.folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
    const dirty = (await o.git(o.folder, ['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude)plan'])).trim();
    if (head === o.wt.base && !dirty && o.erlaubt && !o.einwand) {
      await o.git(o.folder, [...o.ident, 'merge', '--no-ff', '-m', 'Merge ' + o.wt.branch + ' (Goose Weboberfläche)', o.wt.branch], 120000);
      const sn = await o.stand(o.folder, [o.id]);
      merged = ' In ' + o.wt.base + ' zusammengeführt' + (sn ? ', Projekt Stand ' + sn : '') + '.';
    } else {
      merged = ' Zweig ' + o.wt.branch + ' wartet auf Übernahme (' + (o.einwand ? 'Einwand des Prüfers, du entscheidest' : head !== o.wt.base ? 'anderer Zweig ausgecheckt' : dirty ? 'ungesicherte Änderungen im Projektordner' : o.ausGrund) + ').';
    }
  } catch (e: any) {
    try { await o.git(o.folder, ['merge', '--abort']); } catch { /* kein offener Merge */ }
    merged = ' Merge fehlgeschlagen, Zweig ' + o.wt.branch + ' bleibt liegen: ' + String(e?.message || e).slice(0, 120);
  }
  if (merged.startsWith(' In ')) { try { await o.git(o.folder, ['worktree', 'remove', '--force', o.wt.path], 60000); } catch { /* Arbeitsordner bleibt liegen */ } }
  return merged;
}
