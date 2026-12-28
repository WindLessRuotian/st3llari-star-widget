# 摸头动图。做法和手的图来自 camprevail/pet-pet-gif（MIT）；这里改成 256 像素，并处理透明边
import sys, os
from PIL import Image
src, hands, out = sys.argv[1:4]; N, S, MS = 10, 256, 30
H = round(S * .84)
def hold(i):
    c = Image.new('RGBA', (S, S)); c.paste(Image.open(f'{hands}/pet{i}.gif').convert('RGBA').resize((H, H), Image.Resampling.LANCZOS), (0, -round(S * .015))); return c
hand = [hold(i) for i in range(N)]
def frame(base, i):
    q = i if i < N / 2 else N - i; w, h = .8 + q * .02, .8 - q * .05; x, y = (1 - w) * .5 + .06, 1 - h
    c = Image.new('RGBA', (S, S)); b = base.resize((round(w * S), round(h * S)), Image.Resampling.LANCZOS); c.paste(b, (round(x * S), round(y * S)), b); c.alpha_composite(hand[i]); return c
def flat(im):  # GIF 只有全透明和不透明两种，半透明的边按一半为界
    a = im.getchannel('A').point(lambda v: 255 if v > 127 else 0); p = im.convert('RGB').quantize(255, dither=Image.Dither.NONE); p.paste(255, a.point(lambda v: 255 - v)); return p
for f in sorted(os.listdir(src)):
    im = Image.open(f'{src}/{f}').convert('RGBA'); s = max(im.size); base = Image.new('RGBA', (s, s)); base.paste(im, ((s - im.width) // 2, s - im.height), im)
    frames = [frame(base, i) for i in range(N)]; ps = [flat(x) for x in frames]; dst = f'{out}/petpet-{f[:-4].lower()}.gif'
    ps[0].save(dst, save_all=True, append_images=ps[1:], duration=MS, loop=0, transparency=255, disposal=2, optimize=False)
    g = Image.open(dst); print(os.path.basename(dst), g.size, g.n_frames, '帧', os.path.getsize(dst) // 1024, 'KB')
# 检查用：每张取三帧，铺在浅底和深底上
names = sorted(os.listdir(out)); sheet = Image.new('RGB', (6 * 200, 4 * 200), 'white')
for k, f in enumerate(names):
    g = Image.open(f'{out}/{f}')
    for j, n in enumerate((0, 3, 5)):
        g.seek(n); t = g.convert('RGBA').resize((200, 200)); x, y = (k % 2) * 600 + j * 200, k // 2 * 200; sheet.paste((255, 255, 255) if j != 1 else (28, 28, 32), (x, y, x + 200, y + 200)); sheet.paste(t, (x, y), t)
sheet.save(sys.argv[4])
