#!/usr/bin/env python3
"""
Machine Speed — Full 7-Room Shaded Fauxel Pixel-Art Building Generator
Pure Python 3 stdlib (zlib + struct PNG writer — zero pip dependencies, deterministic).

Generates TWO 920x760 nearest-neighbor upscaled PNGs (230x190 virtual pixels * 4x):
  - public/assets/building_daylight.png  (warm sunny Alpine Executive Daylight)
  - public/assets/building_dark.png      (cozy evening Dark Slate with lit desks/pods)

Coordinate system aligns 1-to-1 with public/src/ui/floorplan.js (SVG viewBox="0 0 920 760").
"""

import os
import struct
import zlib

VW, VH = 230, 190
SCALE = 4
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "assets")


def hex_rgb(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def clamp(v):
    return 0 if v < 0 else (255 if v > 255 else int(v))


class Canvas:
    def __init__(self, w, h, bg="#1E293B"):
        self.w = w
        self.h = h
        c = hex_rgb(bg)
        self.buf = [c] * (w * h)

    def px(self, x, y, color):
        ix, iy = int(x), int(y)
        if 0 <= ix < self.w and 0 <= iy < self.h:
            self.buf[iy * self.w + ix] = hex_rgb(color) if isinstance(color, str) else color

    def blend(self, x, y, color, alpha):
        ix, iy = int(x), int(y)
        if 0 <= ix < self.w and 0 <= iy < self.h:
            br, bg, bb = self.buf[iy * self.w + ix]
            fr, fg, fb = hex_rgb(color) if isinstance(color, str) else color
            self.buf[iy * self.w + ix] = (
                clamp(br * (1 - alpha) + fr * alpha),
                clamp(bg * (1 - alpha) + fg * alpha),
                clamp(bb * (1 - alpha) + fb * alpha),
            )

    def rect(self, x, y, w, h, color):
        rgb = hex_rgb(color) if isinstance(color, str) else color
        for py in range(int(y), int(y + h)):
            if 0 <= py < self.h:
                row = py * self.w
                for px in range(int(x), int(x + w)):
                    if 0 <= px < self.w:
                        self.buf[row + px] = rgb

    def rect_blend(self, x, y, w, h, color, alpha):
        rgb = hex_rgb(color) if isinstance(color, str) else color
        for py in range(int(y), int(y + h)):
            for px in range(int(x), int(x + w)):
                self.blend(px, py, rgb, alpha)

    def ellipse_blend(self, cx, cy, rx, ry, color, alpha):
        rgb = hex_rgb(color) if isinstance(color, str) else color
        for py in range(int(cy - ry - 1), int(cy + ry + 2)):
            for px in range(int(cx - rx - 1), int(cx + rx + 2)):
                dx = (px + 0.5 - cx) / max(0.5, rx)
                dy = (py + 0.5 - cy) / max(0.5, ry)
                if dx * dx + dy * dy <= 1.0:
                    self.blend(px, py, rgb, alpha)

    def rect_outline(self, x, y, w, h, fill, outline):
        self.rect(x, y, w, h, outline)
        if w > 2 and h > 2:
            self.rect(x + 1, y + 1, w - 2, h - 2, fill)

    def hline(self, x, y, length, color):
        self.rect(x, y, length, 1, color)

    def vline(self, x, y, length, color):
        self.rect(x, y, 1, length, color)

    def write_png(self, path, scale=1):
        sw, sh = self.w * scale, self.h * scale
        raw = bytearray()
        for y in range(self.h):
            row = bytearray([0])
            base = y * self.w
            for x in range(self.w):
                r, g, b = self.buf[base + x]
                for _ in range(scale):
                    row.extend((r, g, b))
            for _ in range(scale):
                raw.extend(row)

        def chunk(tag, data):
            return (
                struct.pack(">I", len(data))
                + tag
                + data
                + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
            )

        ihdr = struct.pack(">IIBBBBB", sw, sh, 8, 2, 0, 0, 0)
        png = (
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
            + chunk(b"IEND", b"")
        )
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(png)


def make_palette(dark):
    if not dark:
        return dict(
            outer_bg="#FBF7EC",
            wall_rim="#1E293B",
            wall_cap="#334155",
            wall_hi="#475569",
            plaster="#F6EFE0",
            plaster_sh="#E3D9C4",
            plaster_mid="#EDE4D0",
            plaster_cool="#E2E8F0",
            plaster_cool_sh="#CBD5E1",
            plaster_mint="#ECFDF5",
            plaster_mint_sh="#D1FAE5",
            plaster_lab="#E0F2FE",
            plaster_lab_sh="#BAE6FD",
            base_hi="#C89D6C",
            base_mid="#9E6E3E",
            base_sh="#724C28",
            hall_a="#ECE4D2",
            hall_b="#E1D7C1",
            hall_grout="#CEC3AA",
            oak=["#E9C992", "#E2BC81", "#D8AC69", "#E5C187"],
            oak_seam="#B8884B",
            oak_hi="#F1D8A8",
            oak_dk="#CFA160",
            walnut=["#D6B283", "#CCA473", "#C29864", "#D0AC7B"],
            walnut_seam="#9A7243",
            tile_soc_a="#CBD5E1",
            tile_soc_b="#C0CBD9",
            tile_soc_g="#A8B6C8",
            tile_lab_a="#E0EEF8",
            tile_lab_b="#D4E5F2",
            tile_lab_g="#B8CEE0",
            tile_inf_a="#CBD5E1",
            tile_inf_b="#C3CEDC",
            tile_inf_g="#94A3B8",
            tile_cx_a="#E9F7F0",
            tile_cx_b="#FAF6EA",
            tile_cx_g="#D3DDD2",
            desk_top="#DEB37A",
            desk_hi="#EED0A2",
            desk_ap="#BE8B4E",
            desk_dk="#8D5E32",
            desk_soc="#334155",
            desk_soc_hi="#475569",
            desk_soc_ap="#1E293B",
            shadow="#1E293B",
            shadow_warm="#451A03",
            sun_alpha=0.18,
            glow_alpha=0.0,
        )
    # Cozy Evening Dark Slate palette — illuminated monitors, warm desk glows!
    return dict(
        outer_bg="#0F172A",
        wall_rim="#090D16",
        wall_cap="#1E293B",
        wall_hi="#3B4B66",
        plaster="#2C303D",
        plaster_sh="#1F2430",
        plaster_mid="#262B38",
        plaster_cool="#1E293B",
        plaster_cool_sh="#151E2E",
        plaster_mint="#1E3330",
        plaster_mint_sh="#162624",
        plaster_lab="#1A2C42",
        plaster_lab_sh="#132133",
        base_hi="#6E5238",
        base_mid="#4E3824",
        base_sh="#2D1F14",
        hall_a="#243044",
        hall_b="#1E283A",
        hall_grout="#151D2C",
        oak=["#4D3C2A", "#463625", "#3F3021", "#4A3927"],
        oak_seam="#2F2318",
        oak_hi="#5A4732",
        oak_dk="#36281B",
        walnut=["#3E2F23", "#37291E", "#31241A", "#3B2C20"],
        walnut_seam="#251B13",
        tile_soc_a="#1F2A3C",
        tile_soc_b="#1B2535",
        tile_soc_g="#131B28",
        tile_lab_a="#1C2E44",
        tile_lab_b="#18283C",
        tile_lab_g="#121E2E",
        tile_inf_a="#1E2736",
        tile_inf_b="#192130",
        tile_inf_g="#111824",
        tile_cx_a="#1F332E",
        tile_cx_b="#2B2E36",
        tile_cx_g="#162220",
        desk_top="#694E35",
        desk_hi="#7D5E41",
        desk_ap="#4F3926",
        desk_dk="#362619",
        desk_soc="#263348",
        desk_soc_hi="#364761",
        desk_soc_ap="#151F2E",
        shadow="#020617",
        shadow_warm="#020617",
        sun_alpha=0.0,
        glow_alpha=0.16,
    )


def fill_planks(cv, x, y, w, h, tones, seam, hi=None, dk=None):
    for py in range(y, y + h):
        row = (py - y) // 4
        in_row = (py - y) % 4
        offset = (row * 11) % 20
        for px in range(x, x + w):
            idx = (px + offset) // 20
            joint = (px + offset) % 20 == 0
            if in_row == 0 or joint:
                col = seam
            else:
                col = tones[(row + idx * 3) % len(tones)]
                if hi and in_row == 1 and ((px + row * 9) % 23 == 0):
                    col = hi
                elif dk and in_row == 2 and ((px + idx * 7) % 19 == 0):
                    col = dk
            cv.px(px, py, col)


def fill_tiles(cv, x, y, w, h, a, b, grout, size=6, flecks=False):
    for py in range(y, y + h):
        for px in range(x, x + w):
            if (px % size == 0) or (py % size == 0):
                col = grout
            else:
                col = a if ((px // size) + (py // size)) % 2 == 0 else b
                if flecks and ((px * 31 + py * 17) % 37 == 0):
                    col = grout
            cv.px(px, py, col)


def draw_wall_face(cv, x, y, w, h, fill, sh, P):
    cv.rect(x, y, w, h, fill)
    cv.hline(x, y, w, sh)
    cv.rect_blend(x, y + 1, w, 1, P["shadow"], 0.08)
    # Wooden baseboard
    cv.hline(x, y + h - 3, w, P["base_hi"])
    cv.hline(x, y + h - 2, w, P["base_mid"])
    cv.hline(x, y + h - 1, w, P["base_sh"])
    cv.rect_blend(x, y + h, w, 2, P["shadow_warm"], 0.22)


def draw_rug(cv, x, y, w, h, c_a, c_b, border, inner, fringe=True):
    cv.rect_blend(x + 1, y + 1, w, h, "#0F172A", 0.20)
    for py in range(y, y + h):
        for px in range(x, x + w):
            if px == x or px == x + w - 1 or py == y or py == y + h - 1:
                col = border
            elif px == x + 2 or px == x + w - 3 or py == y + 2 or py == y + h - 3:
                col = inner
            else:
                col = c_a if ((px + py) % 2 == 0) else c_b
            cv.px(px, py, col)
    if fringe:
        for fy in range(y + 2, y + h - 2, 2):
            cv.px(x - 1, fy, "#CBD5E1")
            cv.px(x + w, fy, "#CBD5E1")


def draw_plant(cv, cx, cy, size="md"):
    r = 4 if size == "lg" else (3 if size == "md" else 2)
    cv.ellipse_blend(cx + 1, cy + r, r + 2, 2, "#0F172A", 0.24)
    cv.rect_outline(cx - r + 1, cy, r * 2 - 2, r + 1, "#EA580C", "#431407")
    cv.hline(cx - r + 2, cy + 1, max(1, r * 2 - 4), "#FB923C")
    cv.rect_outline(cx - r, cy - 1, r * 2, 2, "#C2410C", "#431407")
    clusters = (
        [(-2, -3, 3), (2, -3, 3), (0, -5, 3), (-1, -1, 2), (2, -1, 2)]
        if size == "lg"
        else ([(-2, -3, 2), (2, -2, 2), (0, -4, 2)] if size == "md" else [(0, -2, 2)])
    )
    for ox, oy, rad in clusters:
        lx, ly = cx + ox, cy + oy
        for dy in range(-rad, rad + 1):
            for dx in range(-rad, rad + 1):
                d = (dx * dx + dy * dy) ** 0.5
                if d <= rad + 0.25:
                    if d > rad - 0.7:
                        cv.px(lx + dx, ly + dy, "#14532D")
                    elif dy < 0 and dx < 1:
                        cv.px(lx + dx, ly + dy, "#4ADE80")
                    elif dy < 1:
                        cv.px(lx + dx, ly + dy, "#22C55E")
                    else:
                        cv.px(lx + dx, ly + dy, "#15803D")


def draw_water_cooler(cv, x, y, P):
    cv.rect_blend(x + 1, y + 1, 7, 11, P["shadow"], 0.24)
    cv.rect_outline(x, y + 3, 7, 8, "#F8FAFC", "#334155")
    cv.hline(x + 1, y + 4, 5, "#FFFFFF")
    cv.px(x + 2, y + 7, "#3B82F6")
    cv.px(x + 4, y + 7, "#EF4444")
    # Blue jug
    cv.rect_outline(x + 1, y - 2, 5, 6, "#7DD3FC", "#0369A1")
    cv.hline(x + 2, y - 1, 2, "#E0F2FE")


def draw_desk(cv, x, y, P, style="oak", screen="#0EA5E9", code="#7DD3FC", double=True, accessory=None):
    w, h = 26, 10
    cv.rect_blend(x + 1, y + 2, w, h + 1, P["shadow"], 0.25)
    # Evening monitor glow cast onto desk/floor!
    if P["glow_alpha"] > 0:
        cv.ellipse_blend(x + w // 2, y + 4, 15, 9, screen, P["glow_alpha"])

    # Legs
    cv.rect(x + 2, y + h - 1, 2, 2, "#334155")
    cv.rect(x + w - 4, y + h - 1, 2, 2, "#334155")

    # Chair directly south of desk
    cx = x + w // 2
    cy = y + h + 2
    cv.ellipse_blend(cx + 1, cy + 3, 5, 2, P["shadow"], 0.26)
    cv.rect_outline(cx - 4, cy - 1, 8, 5, "#334155", "#0F172A")
    cv.hline(cx - 3, cy, 6, "#475569")

    # Beveled tabletop
    top = P["desk_soc"] if style == "soc" else P["desk_top"]
    hi = P["desk_soc_hi"] if style == "soc" else P["desk_hi"]
    ap = P["desk_soc_ap"] if style == "soc" else P["desk_ap"]
    dk = "#0F172A" if style == "soc" else P["desk_dk"]
    cv.rect_outline(x, y, w, h, top, "#1E293B")
    cv.hline(x + 1, y + 1, w - 2, hi)
    cv.hline(x + 1, y + h - 2, w - 2, ap)
    cv.hline(x + 1, y + h - 1, w - 2, dk)

    # Monitors
    mon_xs = (x + 2, x + 14) if double else (x + 8,)
    for mx in mon_xs:
        cv.rect_outline(mx, y - 3, 10, 6, "#0F172A", "#1E293B")
        cv.hline(mx + 1, y - 3, 8, "#475569")
        cv.rect(mx + 1, y - 2, 8, 4, screen)
        cv.hline(mx + 2, y - 1, 4, code)
        cv.hline(mx + 2, y, 5, "#FFFFFF")
        cv.px(mx + 7, y - 1, "#E0F2FE")

    # Keyboard & mouse
    cv.rect(x + 7, y + 5, 11, 3, "#1E293B")
    for kx in range(x + 8, x + 17, 2):
        cv.px(kx, y + 6, "#94A3B8")
    cv.rect(x + 20, y + 5, 3, 3, "#475569")
    cv.px(x + 21, y + 6, "#E2E8F0")

    if accessory == "mug":
        cv.rect(x + 2, y + 5, 3, 3, "#FFFFFF")
        cv.hline(x + 2, y + 5, 3, "#78350F")
    elif accessory == "plant":
        cv.rect(x + 2, y + 5, 3, 3, "#C2410C")
        cv.rect(x + 2, y + 3, 3, 2, "#22C55E")
    elif accessory == "note":
        cv.rect(x + 2, y + 5, 3, 3, "#FDE047")
    elif accessory == "headset":
        cv.rect(x + 2, y + 5, 4, 2, "#38BDF8")


def draw_tiny_human_seated(cv, cx, cy, hair="#5A3822", hair_hi="#8C5B3A", shirt="#0D9488", shirt_hi="#2DD4BF", skin="#F2C9AC"):
    # Shoulders
    cv.rect_outline(cx - 4, cy - 1, 8, 6, shirt, "#1E293B")
    cv.hline(cx - 3, cy, 6, shirt_hi)
    # Head
    cv.rect_outline(cx - 4, cy - 7, 8, 7, hair, "#1E293B")
    cv.hline(cx - 3, cy - 6, 4, hair_hi)
    cv.px(cx - 4, cy - 3, skin)
    cv.px(cx + 3, cy - 3, skin)


def draw_static_building(dark=False):
    P = make_palette(dark)
    cv = Canvas(VW, VH, P["outer_bg"])

    # ── Outer Building Frame ──
    cv.rect(3, 2, 224, 186, P["wall_rim"])
    cv.rect(4, 3, 222, 184, P["wall_cap"])
    cv.hline(4, 3, 222, P["wall_hi"])

    # ── Continuous T-Shaped Checkered Terrazzo Main Hallway ──
    fill_tiles(cv, 5, 59, 220, 13, P["hall_a"], P["hall_b"], P["hall_grout"], size=6, flecks=True)
    fill_tiles(cv, 107, 72, 16, 114, P["hall_a"], P["hall_b"], P["hall_grout"], size=6, flecks=True)
    # Subtle wall shadows inside hallway
    cv.rect_blend(5, 59, 220, 2, P["shadow"], 0.14)
    cv.rect_blend(107, 72, 2, 114, P["shadow"], 0.12)
    cv.rect_blend(121, 72, 2, 114, P["shadow"], 0.10)

    # Hallway decor (clear of doorways)
    draw_plant(cv, 13, 66, "sm")
    draw_plant(cv, 217, 66, "sm")
    draw_plant(cv, 115, 179, "sm")
    # Cute oak bench in horizontal hallway
    cv.rect_blend(60, 66, 16, 4, P["shadow"], 0.20)
    cv.rect_outline(59, 61, 16, 6, "#C6925D", "#4A3222")
    cv.hline(60, 62, 14, "#E5BF8D")
    cv.rect(62, 63, 4, 2, "#F8FAFC")
    cv.hline(62, 63, 4, "#0284C7")
    # Doormats at all 7 open doorways
    for (mx, my, mw, mh) in [
        (34, 59, 13, 4), (109, 59, 12, 4), (183, 59, 13, 4),
        (107, 97, 4, 10), (119, 97, 4, 10),
        (107, 155, 4, 10), (119, 155, 4, 10),
    ]:
        cv.rect_outline(mx, my, mw, mh, "#64748B", "#334155")
        cv.hline(mx + 1, my + 1, max(1, mw - 2), "#B45309")

    # ── 1. HR OFFICE (vx: 5..73, vy: 4..56) ──
    fill_planks(cv, 5, 18, 68, 38, P["oak"], P["oak_seam"], P["oak_hi"], P["oak_dk"])
    draw_wall_face(cv, 5, 4, 68, 14, P["plaster"], P["plaster_sh"], P)
    # Corkboard with colorful resumes
    cv.rect_outline(20, 6, 32, 9, "#B45309", "#451A03")
    for (rx, rc) in [(22, "#DBEAFE"), (28, "#FECACA"), (34, "#D1FAE5"), (40, "#FEF3C7"), (46, "#EDE9FE")]:
        cv.rect(rx, 7, 4, 6, rc)
        cv.px(rx + 1, 7, "#EF4444")
    # Clock
    cv.rect_outline(59, 6, 7, 7, "#F8FAFC", "#334155")
    cv.px(62, 9, "#0F172A")
    cv.px(62, 8, "#0F172A")
    cv.px(63, 9, "#DC2626")
    # Side credenza & fern
    cv.rect_outline(7, 25, 8, 16, "#B08968", "#3B2618")
    cv.hline(8, 26, 6, "#D6B283")
    draw_plant(cv, 11, 21, "sm")
    draw_water_cooler(cv, 62, 23, P)
    # HR hiring desk + PC + clipboards + shaded recruiter
    draw_desk(cv, 26, 25, P, style="oak", screen="#10B981", code="#A7F3D0", double=False, accessory="note")
    draw_tiny_human_seated(cv, 39, 36, hair="#7C4A2D", hair_hi="#B07A50", shirt="#059669", shirt_hi="#34D399")
    # 2 coral visitor chairs
    for vx in (27, 45):
        cv.rect_blend(vx + 1, 41, 7, 5, P["shadow"], 0.22)
        cv.rect_outline(vx, 39, 7, 6, "#FB7185", "#4C0519")
        cv.hline(vx + 1, 40, 5, "#FDA4AF")

    # ── 2. CONFERENCE ROOM (vx: 75..155, vy: 4..56) ──
    fill_planks(cv, 75, 18, 80, 38, P["walnut"], P["walnut_seam"])
    draw_wall_face(cv, 75, 4, 80, 14, P["plaster"], P["plaster_sh"], P)
    # Hockey-stick growth whiteboard
    cv.rect_outline(96, 6, 38, 9, "#F8FAFC", "#64748B")
    for (gx, gy) in [(100, 13), (105, 12), (110, 12), (115, 10), (120, 9), (125, 8), (130, 7)]:
        cv.rect(gx, gy, 2, 2, "#059669")
    draw_plant(cv, 84, 21, "sm")
    draw_plant(cv, 146, 21, "sm")
    # Warm terracotta woven rug
    draw_rug(cv, 86, 21, 58, 28,
             "#8C4A3A" if dark else "#EBD2C5",
             "#7D4032" if dark else "#DFC2B2",
             "#B45309", "#D97706", fringe=False)
    # Evening warm glow above conference table
    if dark:
        cv.ellipse_blend(115, 34, 28, 13, "#FBBF24", 0.14)
    # 8 neat pushed-in empty chairs around the walnut oval table (no static baked-in people!)
    chair_spots = [
        (101, 23), (115, 23), (129, 23),   # 3 north
        (101, 42), (115, 42), (129, 42),   # 3 south
        (90, 32), (138, 32),               # 1 west, 1 east
    ]
    for (cx, cy) in chair_spots:
        cv.rect_blend(cx - 3, cy - 2, 8, 6, P["shadow"], 0.22)
        cv.rect_outline(cx - 4, cy - 3, 8, 6, "#475569", "#1E293B")
        cv.hline(cx - 3, cy - 2, 6, "#64748B")
    # Beveled walnut oval conference table (drawn cleanly above pushed-in chairs)
    cv.rect_blend(94, 27, 44, 17, P["shadow"], 0.28)
    cv.rect_outline(93, 25, 44, 16, "#8C6239", "#2C1B0E")
    cv.hline(95, 26, 40, "#B08968")
    cv.hline(95, 39, 40, "#5E3C1F")
    # Clean table centerpiece pad (leaves table spotless for live team gatherings!)
    cv.rect(108, 30, 14, 6, "#7C5329")
    cv.hline(109, 31, 12, "#9A6B3F")

    # ── 3. AI LAB (vx: 157..225, vy: 4..56) ──
    fill_tiles(cv, 157, 18, 68, 38, P["tile_lab_a"], P["tile_lab_b"], P["tile_lab_g"], size=6)
    draw_wall_face(cv, 157, 4, 68, 14, P["plaster_lab"], P["plaster_lab_sh"], P)
    # Dark north telemetry screen
    cv.rect_outline(172, 6, 38, 9, "#0F172A", "#1E293B")
    for (tx, ty) in [(175, 11), (179, 10), (183, 8), (187, 12), (191, 9), (195, 10), (199, 7), (203, 9)]:
        cv.rect(tx, ty, 3, 2, "#22D3EE")
    # 2 Cyan AI Charging Pods (left wall of AI Lab)
    for py in (21, 35):
        if dark:
            cv.ellipse_blend(166, py + 6, 9, 8, "#22D3EE", 0.18)
        cv.rect_blend(162, py + 2, 10, 11, P["shadow"], 0.25)
        cv.rect_outline(161, py, 10, 12, "#CFFAFE", "#1E293B")
        cv.rect_outline(162, py + 2, 8, 7, "#22D3EE", "#0E7490")
        cv.rect(164, py + 4, 4, 3, "#0F172A")
        cv.px(164, py + 5, "#A5F3FC")
        cv.px(167, py + 5, "#A5F3FC")
        cv.px(163, py + 10, "#34D399")
        cv.px(166, py + 10, "#FBBF24")
    # Framed Mint-Green AI Pets Habitat Pen (vx: 176..221, vy: 20..46)
    cv.rect_outline(176, 20, 45, 26, "#DCFCE7" if not dark else "#134E4A", "#1E293B")
    # Park City snowy mountain mural across top band of pen
    cv.rect(177, 21, 43, 8, "#DBEAFE" if not dark else "#1E3A5F")
    cv.px(214, 23, "#FDE047")
    for dy in range(5):
        cv.rect(184 - dy, 24 + dy, 1 + dy * 2, 1, "#475569" if dy > 1 else "#FFFFFF")
        cv.rect(199 - dy, 23 + dy, 1 + dy * 2, 1, "#334155" if dy > 1 else "#F8FAFC")
    # Soft grass speckles + cute red water bowl inside AI Pets pen
    for (gx, gy) in [(181, 33), (190, 38), (202, 34), (213, 39), (186, 42), (208, 41)]:
        cv.hline(gx, gy, 2, "#86EFAC" if not dark else "#14B8A6")
    cv.rect_outline(211, 41, 6, 3, "#38BDF8", "#B91C1C")
    # Tiny plant outside pen
    draw_plant(cv, 219, 50, "sm")

    # ── 4. PRODUCT / DEV (vx: 5..107, vy: 72..129) ──
    # Top clean header band (vy: 72..80) + North plaster wall (vy: 80..89)
    fill_planks(cv, 5, 89, 102, 40, P["oak"], P["oak_seam"], P["oak_hi"], P["oak_dk"])
    draw_wall_face(cv, 5, 72, 102, 17, P["plaster"], P["plaster_sh"], P)
    # Sticky-note whiteboard (clear below top header strip y=72..80!)
    cv.rect_outline(11, 81, 38, 7, "#F8FAFC", "#64748B")
    for (sx, sc) in [(13, "#FDE047"), (18, "#86EFAC"), (23, "#93C5FD"), (28, "#FCA5A5"), (33, "#FDE047"), (38, "#C4B5FD"), (43, "#FDBA74")]:
        cv.rect(sx, 82, 3, 3, sc)
    # Clock + Park City Alpine Painting + Shelf
    cv.rect_outline(56, 81, 6, 6, "#F8FAFC", "#334155")
    cv.px(59, 83, "#0F172A")
    cv.px(60, 84, "#DC2626")
    cv.rect_outline(66, 81, 11, 6, "#BAE6FD", "#7C5329")
    cv.px(74, 82, "#FDE047")
    cv.hline(67, 85, 9, "#16A34A")
    cv.rect(82, 85, 14, 2, "#8D5E32")
    cv.rect(84, 82, 2, 3, "#2563EB")
    cv.rect(86, 81, 2, 4, "#DC2626")
    cv.rect(91, 83, 3, 2, "#22C55E")
    # Woven fringed pale-blue area rug
    draw_rug(cv, 10, 92, 65, 34,
             "#1F3A56" if dark else "#DCE8F2",
             "#1B334C" if dark else "#D0E0EE",
             "#64748B" if dark else "#7C9AB8",
             "#3B5978" if dark else "#A4C0DA")
    # 4 dual-monitor dev desks (matched to STATIONS.dev!)
    draw_desk(cv, 14, 94, P, "oak", "#0EA5E9", "#7DD3FC", True, "mug")
    draw_desk(cv, 44, 94, P, "oak", "#6366F1", "#A5B4FC", True, "note")
    draw_desk(cv, 14, 112, P, "oak", "#0EA5E9", "#4ADE80", True, "plant")
    draw_desk(cv, 44, 112, P, "oak", "#6366F1", "#FDE047", True, None)
    # Cozy right corner: Espresso bar + plump golden beanbag + layered ficus
    cv.rect_blend(81, 95, 22, 10, P["shadow"], 0.25)
    cv.rect_outline(80, 93, 22, 10, "#F8FAFC", "#2C221A")
    cv.hline(81, 99, 20, "#5E3C1F")
    cv.rect(81, 100, 20, 2, "#4A3222")
    # Mint espresso machine
    cv.rect_outline(82, 90, 9, 8, "#14B8A6", "#1E293B")
    cv.hline(83, 91, 7, "#5EEAD4")
    cv.rect(83, 95, 7, 2, "#0F766E")
    cv.px(88, 92, "#EF4444")
    # Steaming mug
    cv.rect(94, 94, 4, 3, "#FFFFFF")
    cv.hline(94, 94, 4, "#78350F")
    # Golden pixel beanbag
    cx, cy = 86, 114
    cv.ellipse_blend(cx + 1, cy + 3, 7, 5, P["shadow"], 0.26)
    for dy in range(-5, 6):
        for dx in range(-6, 7):
            d = (dx / 6.2) ** 2 + (dy / 5.2) ** 2
            if d <= 1.0:
                if d > 0.72:
                    cv.px(cx + dx, cy + dy, "#713F12")
                elif dx < -1 and dy < -1:
                    cv.px(cx + dx, cy + dy, "#FEF08A")
                elif dy > 2:
                    cv.px(cx + dx, cy + dy, "#CA8A04")
                else:
                    cv.px(cx + dx, cy + dy, "#FACC15")
    draw_plant(cv, 98, 120, "lg")

    # ── 5. SECURITY (vx: 123..225, vy: 72..129) ──
    fill_tiles(cv, 123, 89, 102, 40, P["tile_soc_a"], P["tile_soc_b"], P["tile_soc_g"], size=6)
    draw_wall_face(cv, 123, 72, 102, 17, P["plaster_cool"], P["plaster_cool_sh"], P)
    # Wall Shield crest + dark radar/threat wall screen
    cv.rect_outline(130, 81, 6, 6, "#047857", "#1E293B")
    cv.px(132, 83, "#6EE7B7")
    cv.px(133, 84, "#6EE7B7")
    if dark:
        cv.ellipse_blend(160, 85, 22, 8, "#10B981", 0.16)
    cv.rect_outline(140, 81, 44, 7, "#0F172A", "#1E293B")
    cv.rect(143, 82, 5, 5, "#064E3B")
    cv.px(145, 84, "#34D399")
    for (rx, ry) in [(152, 85), (156, 83), (160, 84), (164, 82), (168, 85), (172, 83), (176, 84)]:
        cv.rect(rx, ry, 2, 2, "#38BDF8")
    # Heavy beveled steel vault safe
    cv.rect_blend(199, 89, 20, 14, P["shadow"], 0.30)
    cv.rect_outline(198, 87, 20, 14, "#64748B", "#0F172A")
    cv.hline(199, 88, 18, "#94A3B8")
    cv.rect_outline(204, 91, 8, 7, "#CBD5E1", "#1E293B")
    cv.px(207, 94, "#0F172A")
    # Teal woven SOC rug
    draw_rug(cv, 134, 92, 62, 34,
             "#0F3F3A" if dark else "#CCFBF1",
             "#0B332F" if dark else "#BAEBE0",
             "#047857", "#14B8A6", fringe=False)
    # 4 dark-teal SOC analyst desks
    draw_desk(cv, 138, 94, P, "soc", "#10B981", "#6EE7B7", True, "mug")
    draw_desk(cv, 168, 94, P, "soc", "#06B6D4", "#67E8F9", True, "note")
    draw_desk(cv, 138, 112, P, "soc", "#10B981", "#34D399", True, None)
    draw_desk(cv, 168, 112, P, "soc", "#0EA5E9", "#7DD3FC", True, None)
    draw_plant(cv, 215, 119, "lg")

    # ── 6. SERVERS & CLOUD (INFRA) (vx: 5..107, vy: 130..186) ──
    fill_tiles(cv, 5, 146, 102, 40, P["tile_inf_a"], P["tile_inf_b"], P["tile_inf_g"], size=7)
    draw_wall_face(cv, 5, 130, 102, 16, P["plaster_cool"], P["plaster_cool_sh"], P)
    # Wall AC unit + bright yellow overhead cable tray
    cv.rect_outline(12, 139, 18, 5, "#F8FAFC", "#475569")
    cv.hline(14, 142, 14, "#94A3B8")
    cv.rect(34, 142, 66, 2, "#FACC15")
    cv.hline(34, 142, 66, "#FEF08A")
    # 3 Tall Dark-Slate GPU/Server Racks (spaced cleanly left of upper NOC console!)
    for rx in (9, 23, 37):
        if dark:
            cv.ellipse_blend(rx + 6, 152, 8, 8, "#10B981", 0.14)
        cv.rect_blend(rx + 1, 149, 12, 12, P["shadow"], 0.30)
        cv.rect_outline(rx, 146, 12, 12, "#1E293B", "#0F172A")
        for ry in (148, 151, 154):
            cv.rect(rx + 2, ry, 8, 2, "#334155")
            cv.px(rx + 3, ry, "#34D399")
            cv.px(rx + 6, ry, "#FBBF24" if rx == 23 else "#38BDF8")
    # 2 Side Server Racks SW
    for ry in (163, 174):
        cv.rect_blend(13, ry + 2, 16, 9, P["shadow"], 0.28)
        cv.rect_outline(12, ry, 16, 9, "#1E293B", "#0F172A")
        cv.rect(14, ry + 2, 12, 2, "#334155")
        cv.rect(14, ry + 5, 12, 2, "#334155")
        cv.px(16, ry + 2, "#22D3EE")
        cv.px(19, ry + 5, "#34D399")
    # 2 Beveled NOC Engineer Consoles (shifted up cleanly inside south wall!)
    draw_desk(cv, 46, 155, P, "soc", "#06B6D4", "#A5F3FC", True, "mug")
    draw_desk(cv, 46, 169, P, "soc", "#0EA5E9", "#7DD3FC", True, None)
    # Industrial Cooling Unit
    cv.rect_blend(84, 163, 16, 13, P["shadow"], 0.25)
    cv.rect_outline(83, 160, 16, 13, "#94A3B8", "#1E293B")
    cv.rect_outline(86, 162, 10, 9, "#CBD5E1", "#334155")
    cv.hline(87, 166, 8, "#475569")
    cv.vline(90, 163, 7, "#475569")
    draw_plant(cv, 96, 152, "sm")

    # ── 7. HELP DESK (CX) (vx: 123..225, vy: 130..186) ──
    fill_tiles(cv, 123, 146, 102, 40, P["tile_cx_a"], P["tile_cx_b"], P["tile_cx_g"], size=6)
    draw_wall_face(cv, 123, 130, 102, 16, P["plaster_mint"], P["plaster_mint_sh"], P)
    # Cheerful CSAT Smiley & Heart Wall Monitor
    cv.rect_outline(138, 139, 34, 6, "#F8FAFC", "#059669")
    cv.rect(141, 140, 4, 4, "#34D399")
    cv.px(142, 141, "#0F172A")
    cv.px(144, 141, "#0F172A")
    cv.rect(149, 141, 4, 2, "#FB7185")
    cv.hline(156, 141, 12, "#10B981")
    # Trophy shelf
    cv.rect(182, 142, 18, 2, "#B08968")
    cv.rect(184, 139, 3, 3, "#FBBF24")
    cv.rect(190, 140, 2, 2, "#38BDF8")
    draw_water_cooler(cv, 211, 149, P)
    # Soft-mint woven rug
    draw_rug(cv, 134, 150, 62, 33,
             "#133F34" if dark else "#DCFCE7",
             "#0F352C" if dark else "#CCF5DA",
             "#047857", "#6EE7B7", fringe=False)
    # 4 Welcoming Support Desks w/ headset hints
    draw_desk(cv, 138, 152, P, "oak", "#A78BFA", "#EDE9FE", False, "headset")
    draw_desk(cv, 168, 152, P, "oak", "#FBBF24", "#FEF3C7", False, "headset")
    draw_desk(cv, 138, 170, P, "oak", "#34D399", "#D1FAE5", False, "headset")
    draw_desk(cv, 168, 170, P, "oak", "#60A5FA", "#DBEAFE", False, "mug")
    draw_plant(cv, 215, 176, "lg")

    # ── Shared Interior Structural Walls + Real Open Doorways (drawn crisply on top!) ──
    # Dividers between HR | Conference | AI Lab
    for wx in (73, 155):
        cv.rect(wx, 4, 3, 55, P["wall_rim"])
        cv.vline(wx + 1, 5, 53, P["wall_cap"])

    # South wall of HR (open doorway vx: 33..48)
    for (wx, ww) in [(4, 29), (48, 28)]:
        cv.rect(wx, 56, ww, 3, P["wall_rim"])
        cv.hline(wx + 1, 57, ww - 2, P["wall_cap"])
    # Glass south wall of Conference Room (open doorway vx: 108..122)
    for (wx, ww) in [(75, 33), (122, 33)]:
        cv.rect(wx, 56, ww, 3, "#1E293B")
        cv.hline(wx + 1, 57, ww - 2, "#38BDF8")
        for gx in range(wx + 8, wx + ww - 2, 8):
            cv.vline(gx, 56, 3, "#1E293B")
            cv.px(gx - 3, 57, "#E0F2FE")
    # South wall of AI Lab (open doorway vx: 182..197)
    for (wx, ww) in [(155, 27), (197, 29)]:
        cv.rect(wx, 56, ww, 3, P["wall_rim"])
        cv.hline(wx + 1, 57, ww - 2, P["wall_cap"])

    # Horizontal divider between Dev/Infra and Sec/CX
    for (wx, ww) in [(4, 103), (123, 103)]:
        cv.rect(wx, 128, ww, 3, P["wall_rim"])
        cv.hline(wx + 1, 129, ww - 2, P["wall_cap"])

    # North wall of Dev & Sec along horizontal hallway
    for (wx, ww) in [(4, 103), (123, 103)]:
        cv.rect(wx, 71, ww, 2, P["wall_rim"])
        cv.hline(wx + 1, 71, ww - 2, P["wall_hi"])

    # Vertical hallway walls (open doors vy: 94..108 & vy: 152..166)
    for wx in (106, 122):
        for (wy, wh) in [(71, 23), (108, 44), (166, 20)]:
            cv.rect(wx, wy, 2, wh, P["wall_rim"])
            cv.vline(wx, wy + 1, max(1, wh - 2), P["wall_cap"])

    # Warm oak door jamb accents
    for (jx, jy) in [(32, 56), (47, 56), (107, 56), (121, 56), (181, 56), (196, 56)]:
        cv.rect(jx, jy, 1, 3, "#B88450")

    # Subtle sunlight spills through doorways (Daylight only!)
    if P["sun_alpha"] > 0:
        for (dx, dy) in [(36, 59), (111, 59), (185, 59)]:
            cv.rect_blend(dx, dy, 10, 6, "#FFFBEB", P["sun_alpha"])
        cv.rect_blend(16, 90, 26, 20, "#FFFBEB", 0.08)
        cv.rect_blend(140, 90, 26, 18, "#E0F2FE", 0.08)

    return cv


def main():
    for dark, fname in [(False, "building_daylight.png"), (True, "building_dark.png")]:
        cv = draw_static_building(dark=dark)
        out = os.path.join(OUT_DIR, fname)
        cv.write_png(out, scale=SCALE)
        print(f"Wrote {out} ({VW * SCALE}x{VH * SCALE})")


if __name__ == "__main__":
    main()
