// Versionsvergleich fuer die Update Funktion: liegt bei GitHub ein juengeres Release als das laufende?
// Reine Rechnerei ohne Netz und ohne Dateien, damit sie sich einzeln pruefen laesst.
export function zahl(v: string): number[] {
  return String(v || '').replace(/^v/i, '').split(/[.\-+]/).map((x) => Number(x) || 0);
}

// Ist die eine Version juenger als die andere? "v1.10.0" schlaegt "v1.9.3", fehlende Teile zaehlen als 0.
// Eine leere alte Version gilt als aelter, eine leere neue nie als neuer.
export function neuer(neu: string, alt: string): boolean {
  if (!neu) return false;
  if (!alt) return true;
  const a = zahl(neu); const b = zahl(alt);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0; const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}
