# Glowfall — LaunchBox / Big Box media

Media for the Vermilion cabinet's LaunchBox "Arcade" platform, made from the game itself by
`node scripts/launchbox-media.mjs` (default: the `latest` release, not the unreleased rework; `--ref .` for this checkout,
`--art-only` to recompose the logo and posters from the screenshots here). `SOURCE.txt` names the captured commit.

The folders mirror LaunchBox's own, and files are named `<Title>-01` so LaunchBox matches them to the game.
To install or restore, close LaunchBox and Big Box, then copy `Images/` and `Videos/` over
`C:\Users\arcade\LaunchBox\` (this tree is the backup; the cabinet's collector does not archive media).
Glowfall is not installed on the cabinet yet; these files are prepared for later installation under the exact title **Glowfall**.

Requires installed dependencies, Google Chrome (Playwright `channel: 'chrome'`, Metal ANGLE), and ffmpeg/ffprobe.
Captures at 1050 × 1680 with `?test&seed=42`; Space starts and fires the swinging launcher near centre.
The gameplay still is taken during the first flight after at least three peg hits. The video uses real keyboard play,
cutting away the initial load, encoded as 30 seconds of silent H.264 at 720 pixels wide.

Artwork keeps the approved Coin Quake layout. The released game's `src/style.css` uses **Avenir Next** (system font,
with Segoe UI/sans-serif fallbacks), not a bundled font. The logo uses its cyan `#e3faff` and amber `#ffb65d`,
on navy `#050b19`. “Time your shot. Light every orange.” is the released title screen's instruction,
matching the README's one-button timing and orange-target goal. The poster crops off the score HUD;
portrait gameplay has no in-game title to duplicate. `/tmp/glowfall-launchbox-overview.png` is a review sheet outside the install tree.

Outputs: six PNGs in `Images/Arcade/` (Game Title, Gameplay, Clear Logo, Box - Front, Banner, Fanart - Background),
and `Videos/Arcade/Glowfall-01.mp4`. `--art-only` leaves captured screenshots, video and provenance untouched.
