// Schalter «Auto einspielen nach jedem Vorhaben» im Dreipunktmenü der Vorhabenliste. Er schaltet die Einstellung autoMerge,
// dieselbe wie unter Einstellungen, Merge und Push: Ein geprüftes Vorhaben geht vor dem Start des nächsten in den Hauptzweig.
// Ist der Projektordner nicht sauber oder gibt es einen Konflikt, bleibt der Zweig liegen und die Liste meldet es.
import { useEffect, useState } from 'react';
import { api } from './api';
import type { SchalterZeile } from './planTablet';

export function useAutoMerge(notify: (m: string) => void): { an: boolean | null; zeile: SchalterZeile | null } {
  const [an, setAn] = useState<boolean | null>(null);
  useEffect(() => {
    let weg = false;
    api('/api/settings').then((s: any) => { if (!weg && s) setAn(s.autoMerge !== false); }).catch(() => { /* ohne Einstellung wird der Schalter nicht gezeigt */ });
    return () => { weg = true; };
  }, []);
  const um = async () => {
    const neu = !an; setAn(neu);
    try { const s: any = await api('/api/settings', { method: 'PUT', body: { autoMerge: neu } }); setAn(s?.autoMerge !== false); }
    catch (e: any) { setAn(!neu); notify(e.message); }
  };
  const zeile: SchalterZeile | null = an === null ? null : {
    titel: 'Auto einspielen nach jedem Vorhaben',
    sub: an ? 'Jeder geprüfte Zweig geht vor dem nächsten Vorhaben in den Hauptzweig' : 'Zweige warten auf deine Übernahme',
    an, um,
  };
  return { an, zeile };
}
