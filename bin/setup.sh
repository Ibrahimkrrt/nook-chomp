#!/usr/bin/env bash
# Downloads the official standalone yt-dlp into ./bin (normally the in-app "Update" button is enough).
set -euo pipefail
cd "$(dirname "$0")"
curl -fL -o yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp
chmod +x yt-dlp
python3 yt-dlp --version
