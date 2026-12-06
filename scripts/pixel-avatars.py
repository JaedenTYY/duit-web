# Run: python3 scripts/pixel-avatars.py  -> regenerates src/components/avatar/pixelAvatars.ts
# 16x16 chibi pixel people. Layers paint a grid; an auto outline is added around the silhouette.
import argparse
import json
from pathlib import Path
N = 16
SK = {"a": ("#f6d3b3", "#e7b994"), "b": ("#e9b88f", "#d39d72"), "c": ("#c98e62", "#b07548"), "d": ("#9a6643", "#82522f")}
INK, BLUSH, MOUTH = "#2a1d17", "#f28b95", "#c4505c"

def R(g, x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if 0 <= x < N and 0 <= y < N: g[y][x] = c
def P(g, pts, c):
    for x, y in pts: g[y][x] = c

def base(skin, shirt, shirt2=None):
    s, sd = SK[skin]
    g = [[None] * N for _ in range(N)]
    R(g, 3, 13, 12, 13, shirt); R(g, 1, 14, 14, 15, shirt)        # shoulders
    if shirt2: R(g, 6, 13, 9, 15, shirt2)                          # collar / inner top
    R(g, 7, 12, 8, 13, sd)                                         # neck
    R(g, 4, 5, 11, 10, s); R(g, 5, 11, 10, 11, s)                  # face, rounded chin
    P(g, [(3, 8), (12, 8)], s)                                     # ears
    return g

def face(g, eye=INK, mouth=MOUTH, lashes=False):
    P(g, [(6, 8), (9, 8)], eye)
    P(g, [(5, 9), (10, 9)], BLUSH)
    P(g, [(7, 10), (8, 10)], mouth)
    if lashes: P(g, [(5, 7), (10, 7)], eye)

def short_hair(g, c, hl=None):
    R(g, 5, 2, 10, 2, c); R(g, 4, 3, 11, 4, c); R(g, 3, 5, 12, 5, c); P(g, [(3, 6), (12, 6), (4, 6), (11, 6), (7, 6), (8, 6), (9, 6)], c)
    if hl: P(g, [(6, 3), (7, 3)], hl)

def long_hair(g, c, hl=None):
    short_hair(g, c, hl); R(g, 3, 6, 3, 12, c); R(g, 12, 6, 12, 12, c); R(g, 2, 9, 2, 13, c); R(g, 13, 9, 13, 13, c)
    P(g, [(3, 8), (12, 8)], c)

def hijab(g, c, c2):
    R(g, 5, 1, 10, 1, c); R(g, 4, 2, 11, 2, c); R(g, 3, 3, 12, 12, c); R(g, 2, 5, 13, 13, c); R(g, 1, 13, 14, 15, c)
    # open the face back up
    R(g, 5, 5, 10, 10, None); R(g, 6, 11, 9, 11, None)
    return c2

def fill_face(g, skin, x0=5, y0=5, x1=10, y1=10):
    s, _ = SK[skin]
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if g[y][x] is None: g[y][x] = s
    for x in range(6, 10):
        if g[11][x] is None: g[11][x] = s

def glasses(g, c):
    # light rims and a bridge, so the eye pixels stay readable
    P(g, [(5, 7), (7, 7), (8, 7), (10, 7), (5, 8), (7, 8), (8, 8), (10, 8), (6, 9), (9, 9)], c)

def outline(g, c=INK):
    out = [row[:] for row in g]
    for y in range(N):
        for x in range(N):
            if g[y][x] is None and any(0 <= x + dx < N and 0 <= y + dy < N and g[y + dy][x + dx] is not None
                                       for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                out[y][x] = c
    return out

A = {}
# 1 Aiman: short black hair, teal tee
g = base("b", "#0e5a52", "#e2eeea"); short_hair(g, "#2b211c", "#4a3a30"); face(g); A["aiman"] = g
# 2 Siti: plum tudung
g = base("a", "#6a4c93"); hijab(g, "#8a6bb5", None); fill_face(g, "a"); P(g, [(5, 4), (6, 4), (9, 4), (10, 4)], "#6a4c93"); face(g, lashes=True); A["siti"] = g
# 3 Mei: twin buns, saffron top
g = base("a", "#f2b544", "#fff6e3"); short_hair(g, "#2b211c", "#4a3a30"); R(g, 2, 1, 4, 3, "#2b211c"); R(g, 11, 1, 13, 3, "#2b211c"); P(g, [(3, 1), (12, 1)], "#4a3a30"); face(g, lashes=True); A["mei"] = g
# 4 Arjun: wavy hair, blue shirt
g = base("c", "#3c74b8", "#dcebf7"); short_hair(g, "#1f1814"); P(g, [(4, 2), (11, 2), (6, 1), (9, 1)], "#1f1814"); P(g, [(5, 6), (10, 6)], "#1f1814"); face(g); A["arjun"] = g
# 5 Nurul: pink tudung + glasses
g = base("b", "#e7758a"); hijab(g, "#f4a3b4", None); fill_face(g, "b"); P(g, [(5, 4), (10, 4)], "#e7758a"); face(g); glasses(g, "#c4505c"); A["nurul"] = g
# 6 Wei: spiky hair, glasses, grey hoodie
g = base("a", "#8d969a", "#b9c0c2"); short_hair(g, "#2b211c"); P(g, [(5, 1), (7, 0), (8, 1), (10, 1), (7, 1)], "#2b211c"); face(g); glasses(g, "#3c74b8"); R(g, 6, 14, 6, 15, "#f6f3ec"); R(g, 9, 14, 9, 15, "#f6f3ec"); A["wei"] = g
# 7 Priya: long hair, red top, flower
g = base("c", "#d2493f", "#f7c9c3"); long_hair(g, "#1f1814", "#3c2c24"); P(g, [(11, 3), (12, 4)], "#f2b544"); P(g, [(12, 3), (11, 4)], "#ffffff"); face(g, lashes=True); A["priya"] = g
# 8 Hafiz: songkok, green baju melayu
g = base("b", "#2f8a5f", "#2f8a5f"); short_hair(g, "#2b211c"); R(g, 4, 1, 11, 4, "#23222a"); P(g, [(5, 2), (6, 2)], "#3b3a44"); P(g, [(7, 13), (7, 14), (8, 14)], "#f2b544"); face(g); A["hafiz"] = g
# 9 Lina: auburn bob + yellow clip
g = base("a", "#4aa3a0", "#dff3e6"); short_hair(g, "#9c4a2a", "#c2673d"); R(g, 3, 6, 3, 10, "#9c4a2a"); R(g, 12, 6, 12, 10, "#9c4a2a"); P(g, [(4, 9), (11, 9), (4, 10), (11, 10)], "#9c4a2a"); P(g, [(10, 4), (11, 4)], "#f2b544"); face(g, lashes=True); A["lina"] = g
# 10 Danial: red cap, white tee
g = base("d", "#f4f1ea", "#d2493f"); short_hair(g, "#1f1814"); R(g, 4, 2, 11, 4, "#d2493f"); R(g, 5, 1, 10, 1, "#d2493f"); R(g, 10, 5, 13, 5, "#a8352d"); P(g, [(7, 2)], "#f4f1ea"); face(g); A["danial"] = g
# 11 Ah Ma: grey bun, round glasses, cardigan
g = base("a", "#c98aa0", "#fbf0d9"); short_hair(g, "#b8b4ad", "#d9d5ce"); R(g, 6, 0, 9, 1, "#b8b4ad"); P(g, [(7, 0)], "#d9d5ce"); face(g); glasses(g, "#c9a24e"); A["ahma"] = g
# 12 Kai: curly hair + headphones
g = base("c", "#f2b544", "#13201e"); short_hair(g, "#3a2418", "#5c3c25"); P(g, [(4, 2), (11, 2), (3, 4), (12, 4), (6, 1), (9, 1)], "#3a2418")
R(g, 4, 1, 11, 1, "#13201e"); R(g, 2, 6, 3, 9, "#13201e"); R(g, 12, 6, 13, 9, "#13201e"); P(g, [(3, 2), (12, 2), (3, 3), (12, 3), (2, 4), (13, 4), (2, 5), (13, 5)], "#13201e"); P(g, [(2, 7), (13, 7)], "#0e5a52"); face(g); A["kai"] = g

# --- export for the Vue app: per avatar, a palette and [x, y, width, paletteIndex] runs ---
META = [("aiman","Aiman","Saves every sen","#e2eeea"),("siti","Siti","Budget queen","#efe8f5"),("mei","Mei","Bubble tea fund","#fbf0d9"),
  ("arjun","Arjun","Splits the bill","#dcebf7"),("nurul","Nurul","Receipt keeper","#f9e1e4"),("wei","Wei","Spreadsheet fan","#e6e1f7"),
  ("priya","Priya","Weekend explorer","#f9e1e4"),("hafiz","Hafiz","Raya savings","#dff3e6"),("lina","Lina","Café hopper","#dff3e6"),
  ("danial","Danial","Mamak regular","#fbf0d9"),("ahma","Ah Ma","Ang pao boss","#efe4d3"),("kai","Kai","Gig budgeter","#e2eeea")]
lines = []
for k, name, tag, bg in META:
    g = outline(A[k]); pal = []; runs = []
    for y in range(N):
        x = 0
        while x < N:
            c = g[y][x]
            if c is None: x += 1; continue
            x0 = x
            while x < N and g[y][x] == c: x += 1
            if c not in pal: pal.append(c)
            runs.append([x0, y, x - x0, pal.index(c)])
    lines.append(f"  {{ id: '{k}', name: '{name}', tagline: '{tag}', bg: '{bg}', palette: {json.dumps(pal)}, runs: {json.dumps(runs, separators=(',', ':'))} }},")
ts = f"""// Generated from a 16x16 pixel grid (see the Avatars page of the design canvas).
// Each run is [x, y, width, paletteIndex]: one horizontal strip of same-coloured pixels.
export type PixelRun = [number, number, number, number]

export interface PixelAvatar {{
  id: string
  name: string
  tagline: string
  bg: string
  palette: string[]
  runs: PixelRun[]
}}

export const PIXEL_AVATARS: PixelAvatar[] = [
{chr(10).join(lines)}
]

export const AVATAR_BACKGROUNDS = {json.dumps(["#e2eeea","#fbf0d9","#efe8f5","#dcebf7","#f9e1e4","#dff3e6","#efe4d3","#e6e1f7","#0e5a52","#13201e"])}
"""
parser = argparse.ArgumentParser(description="Generate the tracked Duit pixel avatars.")
parser.add_argument("--check", action="store_true", help="Fail if the tracked definitions differ.")
args = parser.parse_args()
output = Path(__file__).resolve().parents[1] / "src/components/avatar/pixelAvatars.ts"
if args.check:
    if output.read_bytes() != ts.encode("utf-8"):
        parser.exit(1, "Generated avatars differ from the tracked definitions.\n")
else:
    output.write_bytes(ts.encode("utf-8"))
