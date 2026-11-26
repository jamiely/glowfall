"""Re-subset the bundled display font to the characters the game actually uses.

Run after adding new shouted text (needs fontTools and brotli: `pip install fonttools brotli`):
  python3 scripts/subset-font.py /path/to/DelaGothicOne-Regular.ttf
The full font comes from https://github.com/google/fonts/tree/main/ofl/delagothicone (SIL OFL 1.1).
"""
import glob, subprocess, sys

chars = {chr(c) for c in range(0x20, 0x7F)}
for path in glob.glob('src/**/*.ts', recursive=True) + glob.glob('src/**/*.css', recursive=True):
    chars |= {c for c in open(path, encoding='utf-8').read() if ord(c) > 0x7E}
text = ''.join(sorted(chars))
subprocess.run(['pyftsubset', sys.argv[1], f'--text={text}', '--flavor=woff2', "--layout-features=*",
                '--output-file=src/fonts/DelaGothicOne-subset.woff2'], check=True)
print(f'{len(chars)} characters')
