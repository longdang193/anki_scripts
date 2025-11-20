#!/usr/bin/env bash
set -euo pipefail

# Edit this path or set ANKI_MEDIA_PATH/ANKI_MEDIA before running the script.
if [[ -z "${ANKI_MEDIA_PATH:-}" && -z "${ANKI_MEDIA:-}" ]]; then
  if [[ -d "$HOME/Library/Application Support/Anki2/User 1/collection.media" ]]; then
    ANKI_MEDIA="$HOME/Library/Application Support/Anki2/User 1/collection.media"
  elif [[ -d "$HOME/.local/share/Anki2/User 1/collection.media" ]]; then
    ANKI_MEDIA="$HOME/.local/share/Anki2/User 1/collection.media"
  elif [[ -d "$HOME/AppData/Roaming/Anki2/User 1/collection.media" ]]; then
    ANKI_MEDIA="$HOME/AppData/Roaming/Anki2/User 1/collection.media"
  else
    echo "Could not auto-detect Anki media folder."
    echo "Set ANKI_MEDIA or ANKI_MEDIA_PATH, e.g.:"
    echo "  ANKI_MEDIA=\"/path/to/collection.media\" ./scripts/deploy-media.sh"
    exit 1
  fi
fi

ANKI_MEDIA="${ANKI_MEDIA_PATH:-${ANKI_MEDIA:-}}"

if [[ ! -d "$ANKI_MEDIA" ]]; then
  echo "Anki media folder not found: $ANKI_MEDIA" >&2
  echo "Update ANKI_MEDIA in $(basename "$0") or export ANKI_MEDIA_PATH before running." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

declare -A FILE_MAP=(
  ["_styles/card-base.css"]="_gv_card-base.css"
  ["_styles/card-components.css"]="_gv_card-components.css"
  ["_scripts/contextHighlighter.js"]="_gv_contextHighlighter.js"
  ["_scripts/pronunciationTooltips.js"]="_gv_pronunciationTooltips.js"
  ["_scripts/audioAutoplay.js"]="_gv_audioAutoplay.js"
  ["_scripts/separators.js"]="_gv_separators.js"
  ["_scripts/concealWords.js"]="_gv_concealWords.js"
)

for REL_PATH in "${!FILE_MAP[@]}"; do
  SRC="$ROOT/$REL_PATH"
  DEST="$ANKI_MEDIA/${FILE_MAP[$REL_PATH]}"

  if [[ ! -f "$SRC" ]]; then
    echo "Warning: missing source file $SRC" >&2
    continue
  fi

  cp -f "$SRC" "$DEST"
  echo "Copied $(basename "$SRC") -> $DEST"
done

echo "Done. Restart the Anki previewer or sync devices to pick up the changes."

