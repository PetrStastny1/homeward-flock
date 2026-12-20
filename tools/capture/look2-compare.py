"""look2 side by side: the references on top (the owner's title painting, then Petr's map and salaš panels and his
pasture), the game's four screens below (title, map, salaš, pasture), plus the four 390x844 jpgs.
Usage (from the repo root): python3 -I tools/capture/look2-compare.py <shotsDir> <outDir> [titleArt]"""
import sys
from PIL import Image

shots, out = sys.argv[1], sys.argv[2]
title_art = sys.argv[3] if len(sys.argv) > 3 else '/home/claude/assets-gpt/hf-title-background.png'
W, H = 390, 844


def fit(im):
    k = H / im.height
    im = im.resize((round(im.width * k), H), Image.LANCZOS)
    x = (im.width - W) // 2
    return im.crop((x, 0, x + W, H)) if im.width >= W else im.resize((W, H), Image.LANCZOS)


ref = Image.open('docs/design/reference/petr-reference.png').convert('RGB')
refs = [fit(Image.open(title_art).convert('RGB'))]
refs += [fit(ref.crop(b)) for b in [(8, 8, 440, 880), (892, 8, 1322, 880)]]
refs.append(fit(Image.open('docs/design/reference/petr-pasture.png').convert('RGB')))
game = []
for i, n in enumerate(['title', 'map', 'salas', 'pasture']):
    im = Image.open(f'{shots}/{n}.png').convert('RGB').resize((W, H), Image.LANCZOS)
    im.save(f'{out}/homeward-look2-{i + 1}.jpg', quality=90)
    game.append(im)
gap = 12
sheet = Image.new('RGB', (4 * W + 5 * gap, 2 * H + 3 * gap), (40, 36, 30))
for i in range(4):
    sheet.paste(refs[i], (gap + i * (W + gap), gap))
    sheet.paste(game[i], (gap + i * (W + gap), 2 * gap + H))
sheet.save(f'{out}/homeward-look2-vs-ref.jpg', quality=88)
print('ok')
