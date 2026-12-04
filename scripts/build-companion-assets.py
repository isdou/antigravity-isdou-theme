#!/usr/bin/env python3
"""
构建「小豆工作台伴侣」内置资产模块 (core/daemon/companion-assets.mjs)

- 基于 xiaodou-icon-promo/assets/xiaodou-claude-code.png 无损拆件生成 10行×8列 多状态精灵表
  (单格 96×104，严格等比对齐 Codex Pet 192×208 网格规范，额外附带第 9 行 sleep 休眠态)
- 将全部 13 枚「小豆换图标」家族角色压制为底边对齐的高清轻量 WebP Data URL
- 对 xiaodou-opencode 提取精确腹部透明窗坐标，支持实时 5h 配额液位显示
"""

from __future__ import annotations

import base64
import io
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "xiaodou-icon-promo" / "assets"
OUT_MJS = ROOT / "core" / "daemon" / "companion-assets.mjs"

CELL_W = 84
CELL_H = 91
COLS = 8
ROWS = 10

OUTLINE_RGBA = (62, 23, 1, 255)
BODY_YELLOW = (253, 200, 73, 255)
SOCK_ORANGE = (244, 122, 85, 255)
HAT_ORANGE = (245, 146, 35, 255)
CLOUD_DARK = (58, 63, 78, 245)
CLOUD_MID = (86, 94, 114, 245)
SPARK_GOLD = (255, 206, 68, 255)
ALERT_AMBER = (245, 158, 11, 255)


def encode_webp_data_url(img: Image.Image, quality: int = 88, lossless: bool = False) -> tuple[str, int]:
    buf = io.BytesIO()
    save_kwargs = {"format": "WEBP", "method": 6}
    if lossless:
        save_kwargs["lossless"] = True
    else:
        save_kwargs["quality"] = quality
    img.save(buf, **save_kwargs)
    raw = buf.getvalue()
    return "data:image/webp;base64," + base64.b64encode(raw).decode("ascii"), len(raw)


def extract_claude_code_parts(src: Image.Image) -> dict[str, Image.Image]:
    arr = np.array(src.convert("RGBA"))

    # 1. 左右手臂 (x: 144..260, y: 612..793) 与 (x: 993..1110, y: 612..793)
    left_arm = Image.fromarray(arr[612:793, 144:262].copy())
    right_arm = Image.fromarray(arr[612:793, 992:1110].copy())

    # 2. 四条独立小短腿 (y: 892..1052)
    leg_boxes = [
        (258, 892, 396, 1052),
        (436, 892, 572, 1052),
        (681, 892, 815, 1052),
        (856, 892, 996, 1052),
    ]
    legs = [Image.fromarray(arr[y0:y1, x0:x1].copy()) for (x0, y0, x1, y1) in leg_boxes]

    # 3. 纯净躯干（移除外伸手臂与下方四条短腿，并补齐侧边与底边原色深棕描边，确保抬手/缩腿时无缝）
    torso_arr = arr.copy()
    torso_arr[600:805, :259] = 0
    torso_arr[600:805, 995:] = 0
    torso_arr[912:, :] = 0

    # 修复左右躯干在手臂切口处的棕边 (x: 259..284, y: 612..792) 与 (x: 969..994, y: 612..792)
    torso_arr[615:790, 259:284] = OUTLINE_RGBA
    torso_arr[615:790, 970:995] = OUTLINE_RGBA
    # 修复底部躯干在四条腿切口处的连续下沿棕边 (y: 888..912, x: 259..995)
    torso_arr[888:912, 259:995] = OUTLINE_RGBA
    torso_arr[872:888, 284:970] = BODY_YELLOW

    torso_base = Image.fromarray(torso_arr)
    return {
        "torso": torso_base,
        "left_arm": left_arm,
        "right_arm": right_arm,
        "legs": legs,
        "leg_xs": [b[0] for b in leg_boxes],
    }


def make_face_variant(torso: Image.Image, expr: str, look_dx: int = 0) -> Image.Image:
    """
    在原图躯干上绘制像素级表情变体：
    - normal: 默认方眼（支持 look_dx 左右微看）
    - blink: 闭眼横线 (睡眠/眨眼)
    - happy: 开心像素笑弯眼 ^ ^
    - hurt: 报错委屈像素眼 > < + 小撇嘴
    """
    im = torso.copy()
    draw = ImageDraw.Draw(im)
    # 先用原图奶黄色覆盖原眼睛与嘴巴区域
    draw.rectangle([406, 630, 498, 720], fill=BODY_YELLOW)
    draw.rectangle([756, 630, 848, 720], fill=BODY_YELLOW)
    draw.rectangle([574, 698, 680, 734], fill=BODY_YELLOW)

    eye_Color = OUTLINE_RGBA
    if expr == "normal":
        for ex in (414 + look_dx, 764 + look_dx):
            draw.rectangle([ex, 638, ex + 75, 711], fill=eye_Color)
        draw.rectangle([580 + look_dx // 2, 704, 674 + look_dx // 2, 728], fill=eye_Color)
    elif expr == "blink":
        for ex in (410, 760):
            draw.rectangle([ex, 676, ex + 82, 698], fill=eye_Color)
        draw.rectangle([588, 708, 666, 726], fill=eye_Color)
    elif expr == "happy":
        # 像素阶梯 ^ ^ 笑弯眼
        for cx in (451, 801):
            draw.rectangle([cx - 16, 646, cx + 16, 668], fill=eye_Color)
            draw.rectangle([cx - 34, 664, cx - 10, 688], fill=eye_Color)
            draw.rectangle([cx + 10, 664, cx + 34, 688], fill=eye_Color)
        # 微笑小弧线嘴
        draw.rectangle([582, 700, 604, 720], fill=eye_Color)
        draw.rectangle([650, 700, 672, 720], fill=eye_Color)
        draw.rectangle([598, 714, 656, 734], fill=eye_Color)
    elif expr == "hurt":
        # 左眼 >
        draw.rectangle([416, 640, 444, 662], fill=eye_Color)
        draw.rectangle([438, 658, 468, 680], fill=eye_Color)
        draw.rectangle([456, 666, 484, 688], fill=eye_Color)
        draw.rectangle([438, 678, 468, 700], fill=eye_Color)
        draw.rectangle([416, 694, 444, 716], fill=eye_Color)
        # 右眼 <
        draw.rectangle([810, 640, 838, 662], fill=eye_Color)
        draw.rectangle([786, 658, 816, 680], fill=eye_Color)
        draw.rectangle([770, 666, 798, 688], fill=eye_Color)
        draw.rectangle([786, 678, 816, 700], fill=eye_Color)
        draw.rectangle([810, 694, 838, 716], fill=eye_Color)
        # 波浪小委屈嘴
        draw.rectangle([582, 714, 616, 734], fill=eye_Color)
        draw.rectangle([610, 700, 644, 720], fill=eye_Color)
        draw.rectangle([638, 714, 672, 734], fill=eye_Color)

    return im


def draw_pixel_overlay(canvas: Image.Image, kind: str, phase: int) -> None:
    """在 1254×1254 高清工作画布顶部/两侧绘制状态像素特效（缩放后依然保持清脆像素块）"""
    d = ImageDraw.Draw(canvas)
    u = 22  # 单个逻辑像素块尺寸

    def px(gx: int, gy: int, gw: int, gh: int, color: tuple[int, int, int, int]) -> None:
        d.rectangle([gx, gy, gx + gw * u, gy + gh * u], fill=color)

    if kind == "cloud":
        bob = (phase % 2) * 14
        cx, cy = 455, 42 + bob
        # 深色像素小乌云
        px(cx + 2 * u, cy, 11, 2, CLOUD_DARK)
        px(cx, cy + 2 * u, 15, 3, CLOUD_DARK)
        px(cx + 2 * u, cy + u, 11, 3, CLOUD_MID)
        # 闪烁小闪电
        if phase % 3 != 2:
            lx, ly = 605, cy + 5 * u
            px(lx + u, ly, 2, 2, SPARK_GOLD)
            px(lx, ly + 2 * u, 3, 1, SPARK_GOLD)
            px(lx + u, ly + 3 * u, 2, 2, SPARK_GOLD)
    elif kind == "alert":
        bob = [0, -18, -28, -18, 0, -10][phase % 6]
        ax, ay = 955, 160 + bob
        # 琥珀金像素感叹号小气泡
        px(ax - u, ay - u, 5, 7, OUTLINE_RGBA)
        px(ax, ay, 3, 5, ALERT_AMBER)
        px(ax - u, ay + 7 * u, 5, 4, OUTLINE_RGBA)
        px(ax, ay + 8 * u, 3, 2, ALERT_AMBER)
    elif kind == "work_sparks":
        # 敲键盘时顶部轻快跳动的三颗思考像素点
        dots = [(490, 96), (610, 74), (730, 96)]
        active_idx = phase % 3
        for idx, (dx, dy) in enumerate(dots):
            lift = -22 if idx == active_idx else 0
            col = SPARK_GOLD if idx == active_idx else HAT_ORANGE
            px(dx - u // 2, dy + lift - u // 2, 3, 3, OUTLINE_RGBA)
            px(dx, dy + lift, 2, 2, col)
    elif kind == "stars":
        # 完工庆祝左右闪烁像素十字星 ✦
        for idx, (sx, sy) in enumerate([(175, 290), (1035, 250)]):
            on = (phase + idx) % 2 == 0
            scale = 2 if on else 1
            px(sx, sy - scale * u, 1, scale * 2 + 1, SPARK_GOLD)
            px(sx - scale * u, sy, scale * 2 + 1, 1, SPARK_GOLD)


def compose_pose(
    parts: dict,
    *,
    expr: str = "normal",
    look_dx: int = 0,
    body_dx: int = 0,
    body_dy: int = 0,
    left_arm_dy: int = 0,
    right_arm_dy: int = 0,
    left_arm_rot: float = 0.0,
    right_arm_rot: float = 0.0,
    leg_dys: tuple[int, int, int, int] = (0, 0, 0, 0),
    hide_legs: bool = False,
    squash_x: float = 1.0,
    squash_y: float = 1.0,
    overlay: str | None = None,
    phase: int = 0,
) -> Image.Image:
    stage = Image.new("RGBA", (1254, 1254), (0, 0, 0, 0))

    # 1. 先贴四条腿（位于身体下沿后方，抬腿自然无缝）
    if not hide_legs:
        for idx, leg in enumerate(parts["legs"]):
            lx = parts["leg_xs"][idx] + body_dx
            ly = 892 + body_dy + leg_dys[idx]
            stage.alpha_composite(leg, (lx, ly))

    # 2. 贴左右手臂
    la = parts["left_arm"]
    if left_arm_rot:
        la = la.rotate(left_arm_rot, resample=Image.Resampling.BICUBIC, expand=True)
    stage.alpha_composite(la, (144 + body_dx, 612 + body_dy + left_arm_dy))

    ra = parts["right_arm"]
    if right_arm_rot:
        ra = ra.rotate(right_arm_rot, resample=Image.Resampling.BICUBIC, expand=True)
    stage.alpha_composite(ra, (992 + body_dx, 612 + body_dy + right_arm_dy))

    # 3. 贴带表情的躯干
    torso = make_face_variant(parts["torso"], expr=expr, look_dx=look_dx)
    stage.alpha_composite(torso, (body_dx, body_dy))

    # 4. 如果有整体果冻弹性缩放（以脚底中心 (627, 1050) 为锚点！）
    if abs(squash_x - 1.0) > 1e-3 or abs(squash_y - 1.0) > 1e-3:
        nw = max(1, int(round(1254 * squash_x)))
        nh = max(1, int(round(1254 * squash_y)))
        warped = stage.resize((nw, nh), Image.Resampling.LANCZOS)
        reanchored = Image.new("RGBA", (1254, 1254), (0, 0, 0, 0))
        anchor_y = 912 if hide_legs else 1050
        new_anchor_y = int(round(anchor_y * squash_y))
        ox = 627 - nw // 2
        oy = anchor_y - new_anchor_y
        # 安全粘贴
        src_x0 = max(0, -ox)
        src_y0 = max(0, -oy)
        dst_x0 = max(0, ox)
        dst_y0 = max(0, oy)
        cw = min(nw - src_x0, 1254 - dst_x0)
        ch = min(nh - src_y0, 1254 - dst_y0)
        if cw > 0 and ch > 0:
            reanchored.alpha_composite(warped.crop((src_x0, src_y0, src_x0 + cw, src_y0 + ch)), (dst_x0, dst_y0))
        stage = reanchored

    if overlay:
        draw_pixel_overlay(stage, overlay, phase)

    # 统一将脚底 y=1050 精确对齐到单格 (96×104) 的底部 y=101（留 3px 透明安全底边防截断，顶部留充足空间给气泡/跳跃）
    # 裁剪窗口: x: 97..1157 (宽 1060), y: -98..1050 (高 1148) -> 恰好 96:104 比例！
    crop_w = 1060
    crop_h = int(round(crop_w * CELL_H / CELL_W))  # 1148
    padded = Image.new("RGBA", (crop_w, crop_h), (0, 0, 0, 0))
    # 把 stage 的 y=1050 映射到 padded 的 y = crop_h - 32 (约底部留 3px @ 96x104)
    y_shift = (crop_h - 32) - 1050  # 1116 - 1050 = +66
    x_shift = (crop_w - 1254) // 2  # -97
    src_x0 = max(0, -x_shift)
    src_y0 = max(0, -y_shift)
    dst_x0 = max(0, x_shift)
    dst_y0 = max(0, y_shift)
    cw = min(1254 - src_x0, crop_w - dst_x0)
    ch = min(1254 - src_y0, crop_h - dst_y0)
    padded.alpha_composite(stage.crop((src_x0, src_y0, src_x0 + cw, src_y0 + ch)), (dst_x0, dst_y0))

    return padded.resize((CELL_W, CELL_H), Image.Resampling.LANCZOS)


def build_default_spritesheet(parts: dict) -> tuple[Image.Image, dict]:
    sheet = Image.new("RGBA", (CELL_W * COLS, CELL_H * ROWS), (0, 0, 0, 0))

    def put(row: int, col: int, frame: Image.Image) -> None:
        sheet.alpha_composite(frame, (col * CELL_W, row * CELL_H))

    # Row 0: idle (6 frames) — 轻柔呼吸 + 第 4 帧眨眼
    idle_cfg = [
        ("normal", 0, 1.00, 1.00, 0),
        ("normal", 8, 1.01, 0.99, 6),
        ("normal", 14, 1.02, 0.98, 10),
        ("normal", 8, 1.01, 0.99, 6),
        ("blink", 0, 1.00, 1.00, 0),
        ("normal", -6, 0.995, 1.005, -4),
    ]
    for c, (ex, bdy, sx, sy, ady) in enumerate(idle_cfg):
        put(0, c, compose_pose(parts, expr=ex, body_dy=bdy, squash_x=sx, squash_y=sy, left_arm_dy=ady, right_arm_dy=ady))

    # Row 1 & Row 2: running-right (row 1, 8 frames) & running-left (row 2, 8 frames)
    gait = [
        ((-42, 0, -42, 0), -14, -18, 18),
        ((-22, -10, -22, -10), -6, -8, 8),
        ((0, 0, 0, 0), 6, 0, 0),
        ((0, -42, 0, -42), -14, 18, -18),
        ((-10, -22, -10, -22), -6, 8, -8),
        ((0, 0, 0, 0), 6, 0, 0),
        ((-36, 0, -36, 0), -12, -14, 14),
        ((0, -36, 0, -36), -12, 14, -14),
    ]
    for c, (legs_dy, bdy, la_dy, ra_dy) in enumerate(gait):
        put(
            1,
            c,
            compose_pose(
                parts,
                expr="normal",
                look_dx=16,
                body_dx=8,
                body_dy=bdy,
                leg_dys=legs_dy,
                left_arm_dy=la_dy,
                right_arm_dy=ra_dy,
            ),
        )
        put(
            2,
            c,
            compose_pose(
                parts,
                expr="normal",
                look_dx=-16,
                body_dx=-8,
                body_dy=bdy,
                leg_dys=legs_dy[::-1],
                left_arm_dy=ra_dy,
                right_arm_dy=la_dy,
            ),
        )

    # Row 3: waving (4 frames) — 右手高举挥手 + 开心笑眼
    wave_cfg = [
        (-58, 18.0, 0),
        (-86, 28.0, -10),
        (-48, 10.0, 4),
        (-82, 26.0, -8),
    ]
    for c, (ra_dy, ra_rot, bdy) in enumerate(wave_cfg):
        put(
            3,
            c,
            compose_pose(
                parts,
                expr="happy",
                body_dy=bdy,
                left_arm_dy=10,
                right_arm_dy=ra_dy,
                right_arm_rot=ra_rot,
            ),
        )

    # Row 4: jumping (5 frames) — 蓄力蹲 -> 腾空 -> 顶点张手 -> 落回 -> 回弹
    jump_cfg = [
        ("normal", 22, 1.06, 0.92, (0, 0, 0, 0), 18),
        ("happy", -52, 0.95, 1.05, (-26, -12, -12, -26), -34),
        ("happy", -92, 0.97, 1.03, (-38, -24, -24, -38), -56),
        ("happy", -36, 0.98, 1.02, (-16, -8, -8, -16), -20),
        ("normal", 14, 1.04, 0.95, (0, 0, 0, 0), 10),
    ]
    for c, (ex, bdy, sx, sy, l_dy, a_dy) in enumerate(jump_cfg):
        put(
            4,
            c,
            compose_pose(
                parts,
                expr=ex,
                body_dy=bdy,
                squash_x=sx,
                squash_y=sy,
                leg_dys=l_dy,
                left_arm_dy=a_dy,
                right_arm_dy=a_dy,
            ),
        )

    # Row 5: failed / error (8 frames) — 报错委屈眼 + 轻抖 + 头顶闪电乌云
    shake_xs = [-16, 16, -12, 12, -6, 6, 0, 0]
    for c, dx in enumerate(shake_xs):
        put(
            5,
            c,
            compose_pose(
                parts,
                expr="hurt",
                body_dx=dx,
                body_dy=10,
                left_arm_dy=22,
                right_arm_dy=22,
                overlay="cloud",
                phase=c,
            ),
        )

    # Row 6: waiting / approval (6 frames) — 举小手 + 琥珀感叹号气泡
    for c in range(6):
        ra_dy = [-64, -76, -64, -52, -64, -72][c]
        bdy = [0, -8, 0, 4, 0, -6][c]
        put(
            6,
            c,
            compose_pose(
                parts,
                expr="normal",
                look_dx=8,
                body_dy=bdy,
                right_arm_dy=ra_dy,
                right_arm_rot=20.0,
                overlay="alert",
                phase=c,
            ),
        )

    # Row 7: running / active task (6 frames) — 专注交替敲键盘 + 头顶思考火花
    for c in range(6):
        la_dy = -34 if c % 2 == 0 else 24
        ra_dy = 24 if c % 2 == 0 else -34
        bdy = -6 if c % 2 == 0 else 4
        put(
            7,
            c,
            compose_pose(
                parts,
                expr="normal",
                body_dy=bdy,
                left_arm_dy=la_dy,
                right_arm_dy=ra_dy,
                leg_dys=(-12, 0, 0, -12) if c % 2 == 0 else (0, -12, -12, 0),
                overlay="work_sparks",
                phase=c,
            ),
        )

    # Row 8: review / finished (6 frames) — 开心小跳 + 两侧闪烁星芒
    for c in range(6):
        bdy = [0, -44, -64, -22, 8, 0][c]
        a_dy = [0, -48, -68, -28, 8, 0][c]
        put(
            8,
            c,
            compose_pose(
                parts,
                expr="happy",
                body_dy=bdy,
                left_arm_dy=a_dy,
                right_arm_dy=a_dy,
                overlay="stars",
                phase=c,
            ),
        )

    # Row 9: sleep (4 frames) — 缩起四条小短腿趴在窗台上闭眼打盹 (第 0 帧即为 0fps 休眠静态帧)
    for c in range(4):
        sx = [1.03, 1.045, 1.03, 1.015][c]
        sy = [0.96, 0.945, 0.96, 0.975][c]
        # 缩腿后将躯干向下贴到 y=1050 窗台线 (原躯干底 912 -> +138 贴地)
        put(
            9,
            c,
            compose_pose(
                parts,
                expr="blink",
                body_dy=136,
                left_arm_dy=36,
                right_arm_dy=36,
                hide_legs=True,
                squash_x=sx,
                squash_y=sy,
            ),
        )

    row_counts = {
        "idle": {"row": 0, "frames": 6, "fps": 5},
        "running-right": {"row": 1, "frames": 8, "fps": 11},
        "running-left": {"row": 2, "frames": 8, "fps": 11},
        "waving": {"row": 3, "frames": 4, "fps": 7},
        "jumping": {"row": 4, "frames": 5, "fps": 10},
        "failed": {"row": 5, "frames": 8, "fps": 8},
        "waiting": {"row": 6, "frames": 6, "fps": 6},
        "running": {"row": 7, "frames": 6, "fps": 9},
        "review": {"row": 8, "frames": 6, "fps": 9},
        "sleep": {"row": 9, "frames": 4, "fps": 0},
    }
    return sheet, row_counts


def prepare_jelly_sprite(src_path: Path, slug: str, out_size: int = 112) -> tuple[Image.Image, dict]:
    im = Image.open(src_path).convert("RGBA")
    bbox = im.getbbox()
    cropped = im.crop(bbox) if bbox else im
    extra_meta: dict = {}

    # 对 opencode 处理腹部配额液位透明窗：将其内部固定半截琥珀块转为极淡玻璃底，交给前端按真实 5h 配额灌注液位
    if slug == "xiaodou-opencode":
        arr = np.array(cropped)
        ch, cw = arr.shape[:2]
        # 定位中心透明洞 + 琥珀液块区域 (x: 32%..68%, y: 36%..76%)
        sub = arr[int(ch * 0.35) : int(ch * 0.77), int(cw * 0.30) : int(cw * 0.70)]
        is_hole = sub[:, :, 3] < 30
        is_amber = (
            (sub[:, :, 0] > 180)
            & (sub[:, :, 1] > 110)
            & (sub[:, :, 1] < 175)
            & (sub[:, :, 2] < 45)
            & (sub[:, :, 3] > 180)
        )
        win_mask = is_hole | is_amber
        ys, xs = np.where(win_mask)
        wx0 = int(xs.min() + int(cw * 0.30))
        wx1 = int(xs.max() + int(cw * 0.30))
        wy0 = int(ys.min() + int(ch * 0.35))
        wy1 = int(ys.max() + int(ch * 0.35))
        # 将静态琥珀色彻底清空为全透明，使整个腹部视窗从 0% 到 100% 浑然一体无分层线
        amber_global = np.zeros((ch, cw), dtype=bool)
        amber_global[int(ch * 0.35) : int(ch * 0.77), int(cw * 0.30) : int(cw * 0.70)] = is_amber
        arr[amber_global] = (0, 0, 0, 0)
        cropped = Image.fromarray(arr)

    cw, ch = cropped.size
    # 底边对齐画布（底部留 2px 抗锯齿余量，顶部与左右留果冻拉伸余量）
    usable = out_size - 8
    scale = min(usable / cw, usable / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
    dx = (out_size - nw) // 2
    dy = (out_size - 2) - nh
    canvas.alpha_composite(resized, (dx, dy))

    if slug == "xiaodou-opencode":
        # 计算归一化到 out_size 画布的窗口百分比
        rx0 = (dx + wx0 * scale) / out_size
        ry0 = (dy + wy0 * scale) / out_size
        rw = ((wx1 - wx0 + 1) * scale) / out_size
        rh = ((wy1 - wy0 + 1) * scale) / out_size
        extra_meta["gaugeWindow"] = {
            "leftPct": round(rx0 * 100, 2),
            "topPct": round(ry0 * 100, 2),
            "widthPct": round(rw * 100, 2),
            "heightPct": round(rh * 100, 2),
        }

    return canvas, extra_meta


def main() -> None:
    cc_src = Image.open(ASSETS_DIR / "xiaodou-claude-code.png").convert("RGBA")
    parts = extract_claude_code_parts(cc_src)
    sheet_img, row_map = build_default_spritesheet(parts)
    sheet_url, sheet_bytes = encode_webp_data_url(sheet_img, quality=84)

    # 默认角色缩略图（直接用高质量底边对齐 112×112）
    cc_thumb_img, _ = prepare_jelly_sprite(ASSETS_DIR / "xiaodou-claude-code.png", "xiaodou-claude-code", 112)
    cc_thumb_url, cc_thumb_bytes = encode_webp_data_url(cc_thumb_img, quality=88)

    catalog_defs = [
        ("xiaodou-claude-code", "像素小豆 · Claude Code", "四脚像素步态 · 默认主力", "sprite", "default"),
        ("xiaodou-antigravity", "长腿小豆 · Antigravity", "主场 A 字摇摆迈步", "jelly", "antigravity"),
        ("xiaodou-opencode", "能量槽小豆 · OpenCode", "腹部实时显示 5h 配额液位", "jelly", "quota-tank"),
        ("xiaodou-cline", "天线小豆 · Cline", "头顶圆球信号呼吸闪烁", "jelly", "antenna"),
        ("xiaodou-codex", "云朵小豆 · Codex", "轻飘云朵 · 终端光标闪烁", "jelly", "terminal"),
        ("xiaodou-github-copilot", "护目镜小豆 · Copilot", "高思考档位镜片流光", "jelly", "goggles"),
        ("xiaodou-windsurf", "海浪小豆 · Windsurf", "波浪尺蠖滑行律动", "jelly", "wave"),
        ("xiaodou-claude", "花火小豆 · Claude", "思考时星芒轻旋呼吸", "jelly", "spark"),
        ("xiaodou-cursor", "魔方小豆 · Cursor", "几何切面果冻弹跳", "jelly", "cube"),
        ("xiaodou-gemini-cli", "极光框小豆 · Gemini CLI", "终端方框Q弹律动", "jelly", "frame"),
        ("xiaodou-grok-bot", "歪头团子 · Grok Bot", "呆萌糯米团挤压弹跳", "jelly", "mochi"),
        ("xiaodou-chatgpt", "绳结小豆 · ChatGPT", "温润花结轻盈浮动", "jelly", "knot"),
        ("xiaodou-grok", "星环小豆 · Grok", "引力星环微倾悬浮", "jelly", "orbit"),
    ]

    companions = []
    total_bytes = sheet_bytes + cc_thumb_bytes

    for cid, name, subtitle, mode, trait in catalog_defs:
        if mode == "sprite":
            companions.append(
                {
                    "id": cid,
                    "name": name,
                    "subtitle": subtitle,
                    "source": "builtin",
                    "renderMode": "sprite",
                    "trait": trait,
                    "previewUrl": cc_thumb_url,
                    "spritesheetUrl": sheet_url,
                    "cellWidth": CELL_W,
                    "cellHeight": CELL_H,
                    "columns": COLS,
                    "rows": ROWS,
                    "animations": row_map,
                }
            )
        else:
            img, extra = prepare_jelly_sprite(ASSETS_DIR / f"{cid}.png", cid, 112)
            url, nbytes = encode_webp_data_url(img, quality=86)
            total_bytes += nbytes
            entry = {
                "id": cid,
                "name": name,
                "subtitle": subtitle,
                "source": "builtin",
                "renderMode": "jelly",
                "trait": trait,
                "previewUrl": url,
                "imageUrl": url,
            }
            entry.update(extra)
            companions.append(entry)

    mjs_content = (
        "/**\n"
        " * core/daemon/companion-assets.mjs — 内置 13 款「小豆换图标」伴侣资产表 (由 scripts/build-companion-assets.py 生成)\n"
        " *\n"
        " * 纯 ASCII Base64 WebP 自包含模块，兼容 manifest SHA-256 校验与宿主严格 CSP。\n"
        " */\n\n"
        f"export const DEFAULT_COMPANION_ID = 'xiaodou-claude-code';\n\n"
        f"export const BUILTIN_COMPANIONS = Object.freeze({json.dumps(companions, ensure_ascii=False, indent=2)});\n"
    )
    OUT_MJS.write_text(mjs_content, encoding="utf-8")
    print(f"Wrote {OUT_MJS} | sheet={sheet_bytes/1024:.1f}KB | total_webp={total_bytes/1024:.1f}KB | count={len(companions)}")


if __name__ == "__main__":
    main()
