"""painted: Petr's pasture reference next to the same-framing game shot (390x844 each).
Usage (from the repo root): python3 -I tools/capture/painted-compare.py <pasture.png> <out.jpg>"""
import sys
from PIL import Image

shot, out = sys.argv[1], sys.argv[2]
W, H = 390, 844
ref = Image.open('docs/design/reference/petr-pasture.png').convert('RGB').resize((W, H), Image.LANCZOS)
game = Image.open(shot).convert('RGB').resize((W, H), Image.LANCZOS)
gap = 12
sheet = Image.new('RGB', (2 * W + 3 * gap, H + 2 * gap), (40, 36, 30))
sheet.paste(ref, (gap, gap))
sheet.paste(game, (2 * gap + W, gap))
sheet.save(out, quality=88)
print('ok')
