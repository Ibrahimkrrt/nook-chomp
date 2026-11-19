# Chomp

Feed it a link. Get MP3 or MP4.

A room in the Nook, a small self-hosted home for personal apps. Mascot: **Chomp**.

Built on [nook-kit](https://github.com/Ibrahimkrrt/nook-kit) (design system, mascots and Python bricks).
It runs inside the Nook hub server, which isn't published, so this repo is mainly here to read.
Only download what you have the right to download.

| I want to… | Command |
|---|---|
| Work on the front end with live reload | `cd web && npm run dev` → http://localhost:5173/chomp/ |
| …while also changing the kit | `cd web && NOOK_KIT_DEV=1 npm run dev` |
| Publish front-end changes | `cd web && npm run build` (refresh the page) |
| Apply back-end changes | `systemctl --user restart nook` |
| Check the persona / mascot | `cd web && npm run check` |
| Update to a newer kit | `cd web && npm update @nook/kit && npm run build` |

## Notes

- Downloads go to `~/Downloads/Chomp/` (older Bitbop downloads stay in `~/Downloads/Bitbop/`).
- yt-dlp lives in `bin/` (not in git). Update it with the ↻ button in the app, or `bin/setup.sh` if it's missing.
- Needs `ffmpeg` for MP3 and for joining video + sound.
- One download at a time (`nookkit.jobs.Job`); the page polls `/api/chomp/status`.
