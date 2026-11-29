Third-party notices — Glowfall

THREE 0.186.1: MIT; full text in THREE-MIT.txt (from the locked npm package).
Dela Gothic One (including the bundled subset): SIL Open Font License 1.1;
original copyright and full license in DelaGothicOne-OFL.txt, preserved verbatim
from the source font notice. That copyright block specifies no Reserved Font Name.

Browser builds copy this directory to dist/third-party-notices.
Desktop builds also copy it outside ASAR to resources/third-party-notices
(Contents/Resources/third-party-notices on macOS), then add:
  LICENSE.electron.txt — Electron MIT license
  LICENSES.chromium.html — Chromium and bundled third-party notices
These two files come ONLY from the actual target runtime in the package output;
packaging fails if either is absent or empty. They do not apply to web-only builds.
This directory grants no license to the game's original code or assets.

Maintenance: when updating dependencies, refresh applicable exact license texts
from the installed locked versions. Run npm run test:notices and inspect an
unpublished package before release. Keep these files with browser distributions,
including when copying the otherwise self-contained index.html.
