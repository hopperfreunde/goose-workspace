#!/usr/bin/env bash
# deploy.sh - Stand sauber in die laufende Goose-Weboberflaeche einspielen.
#
# Warum es das gibt: Quelle (Entwicklungsstand) und Ziel (laufende App unter
# <Arbeitsordner>/goose-workspace, Port 4777) duerfen nie derselbe Ordner sein.
# Sonst reisst das Einspielen den eigenen Server ab oder ueberschreibt
# unfertige Arbeit. Dieses Skript holt den Stand aus einem Worktree je Zweig,
# prueft Typpruefung und Build und startet dann den verzoegerten Helfer.
#
# Aufruf:
#   ./deploy.sh                 # aktueller Zweig, 30 s Wartezeit
#   ./deploy.sh endausbau       # bestimmter Zweig
#   ./deploy.sh master 45       # Zweig + Wartezeit in Sekunden
#
# Der Helfer haelt laufende Chats kurz an und stossen sie danach wieder an
# (--anstupsen). Die App startet nach der Wartezeit neu.
set -euo pipefail

REPO="<Arbeitsordner>/goose-workspace"
WT="<Arbeitsordner>/goose-workspace.wt"
BRANCH="${1:-$(git -C "$REPO" rev-parse --abbrev-ref HEAD)}"
WAIT="${2:-30}"
# Worktree-Name ohne Schraegstriche, damit der Pfad flach bleibt.
SAFE="$(echo "$BRANCH" | tr '/' '_')"
SRC="$WT/$SAFE"

echo "== deploy: Zweig '$BRANCH' aus '$SRC' in die laufende App =="

# 1. Worktree sicherstellen.
if [ ! -d "$SRC" ]; then
  echo "Lege Worktree fuer '$BRANCH' an ..."
  git -C "$REPO" worktree add "$SRC" "$BRANCH"
fi

# 2. node_modules verlinken, falls noch nicht vorhanden (spart Platz).
if [ ! -e "$SRC/node_modules" ]; then
  echo "Verknuepfe node_modules ..."
  ln -s "$REPO/node_modules" "$SRC/node_modules"
fi

# 3. Quelle auf den gewuenschten Zweig bringen.
git -C "$SRC" checkout "$BRANCH" 2>/dev/null || true

# 4. Typpruefung und Build in der Quelle.
echo "-- Typpruefung --"
( cd "$SRC" && npm run typecheck )
echo "-- Build --"
( cd "$SRC" && npm run build )

# 5. Verzoegert einspielen. Der Helfer laeuft aus dem app-Ordner (Ziel).
echo "-- Einspielen (Wartezeit ${WAIT}s) --"
( cd "$REPO" && node tools/einspielen-spaeter.mjs "$SRC" "$WAIT" --anstupsen )
echo "== Helfer eingeplant. Die App startet in ca. ${WAIT}s neu. =="
