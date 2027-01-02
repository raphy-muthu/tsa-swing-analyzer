"""Right / wrong drill diagrams, drawn from real pro positions (no filming needed).

Every figure starts from the median GolfDB pro pose at a swing event (data/pro_pose.json), so
the posture is real. The "wrong" figure is the same body with the fault applied (stood up,
hips pushed in, elbow flying...). Props (club, bag, headcover, ball, tee) are drawn on top.

Coordinates: origin = mid-hip at address, unit = torso length, y down, golfer faces +x
(right-handed, filmed down the line). Run as a script to write web/public/diagrams/*.svg.
"""

import json
import math
import os
from collections.abc import Iterable

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
POSE = {
    k: np.array(v, float)
    for k, v in json.load(open(os.path.join(ROOT, "data", "pro_pose.json"))).items()
    if isinstance(v, list)
}

# landmarks (MediaPipe)
NOSE, L_SH, R_SH, L_EL, R_EL, L_WR, R_WR = 0, 11, 12, 13, 14, 15, 16
L_HIP, R_HIP, L_KN, R_KN, L_ANK, R_ANK, L_HEEL, R_HEEL, L_TOE, R_TOE = 23, 24, 25, 26, 27, 28, 29, 30, 31, 32
UPPER = list(range(0, 23))
HEAD = list(range(0, 11))
BONES = [
    (11, 12),
    (11, 13),
    (13, 15),
    (12, 14),
    (14, 16),
    (11, 23),
    (12, 24),
    (23, 24),
    (23, 25),
    (25, 27),
    (24, 26),
    (26, 28),
    (27, 31),
    (28, 32),
    (27, 29),
    (28, 30),
    (29, 31),
    (30, 32),
]

GOOD, BAD, WARN, PROP, BODY, GROUND = "#6ee7a8", "#f87171", "#f5b14a", "#c9a16a", "#e7e9ec", "#5b6470"


# ------------------------------------------------------------------ geometry helpers
def mid(p: np.ndarray, a: int, b: int) -> np.ndarray:
    """Midpoint of landmarks a and b."""
    return (p[a] + p[b]) / 2


def hip(p: np.ndarray) -> np.ndarray:
    """Mid-hip point."""
    return mid(p, L_HIP, R_HIP)


def chest(p: np.ndarray) -> np.ndarray:
    """Mid-shoulder point."""
    return mid(p, L_SH, R_SH)


def toes(p: np.ndarray) -> np.ndarray:
    """Midpoint of both toes."""
    return mid(p, L_TOE, R_TOE)


def hands(p: np.ndarray) -> np.ndarray:
    """Midpoint of both wrists."""
    return mid(p, L_WR, R_WR)


def head(p: np.ndarray) -> np.ndarray:
    """Head centre: between the ears, pulled a little toward the nose."""
    return (p[7] + p[8]) / 2 * 0.6 + p[NOSE] * 0.4


def ground(p: np.ndarray) -> float:
    """Ground line: just below the lowest heel or toe."""
    return max(p[L_TOE][1], p[R_TOE][1], p[L_HEEL][1], p[R_HEEL][1]) + 0.04


def rot(p: np.ndarray, idx: Iterable[int], center: np.ndarray, deg: float) -> np.ndarray:
    """Rotate points idx about center. + = clockwise on screen (bends forward when facing +x)."""
    q = p.copy()
    t = math.radians(deg)
    R = np.array([[math.cos(t), -math.sin(t)], [math.sin(t), math.cos(t)]])
    for i in idx:
        q[i] = center + R @ (p[i] - center)
    return q


def shift(p: np.ndarray, idx: list[int], d: tuple[float, float]) -> np.ndarray:
    """Copy of pose p with landmarks idx moved by d."""
    q = p.copy()
    q[idx] = q[idx] + np.array(d, float)
    return q


def straighten(p: np.ndarray, h: int, k: int, a: int, t: float = 1.0) -> np.ndarray:
    """Move knee k toward the hip-ankle line (t=1: fully straight)."""
    q = p.copy()
    q[k] = p[k] + t * ((p[h] + p[a]) / 2 - p[k])
    return q


def stand_up(p: np.ndarray, deg: float) -> np.ndarray:
    """Upper body rotated up about the hips by deg degrees (less forward bend)."""
    return rot(p, UPPER, hip(p), -deg)


def bend_over(p: np.ndarray, deg: float) -> np.ndarray:
    """Upper body rotated down about the hips by deg degrees (more forward bend)."""
    return rot(p, UPPER, hip(p), deg)


def squat(p: np.ndarray, amt: float = 0.15) -> np.ndarray:
    """Sit down: knees forward, hips and everything above drop."""
    q = shift(p, [L_KN, R_KN], (amt, amt * 0.3))
    return shift(q, UPPER + [L_HIP, R_HIP], (-amt * 0.3, amt * 0.8))


def hips_in(p: np.ndarray, amt: float = 0.25) -> np.ndarray:
    """Early extension: hips and knees move toward the ball, chest stands up."""
    q = shift(p, [L_HIP, R_HIP], (amt, -amt * 0.2))
    q = shift(q, [L_KN, R_KN], (amt * 0.5, 0))
    q = shift(q, UPPER, (amt * 0.6, -amt * 0.25))
    return stand_up(q, 8)


def fall(p: np.ndarray, deg: float) -> np.ndarray:
    """Whole body tips about the feet (+ = toward the ball, - = falling back)."""
    return rot(p, range(33), toes(p), deg)


def arms_reach(p: np.ndarray, amt: float = 0.3) -> np.ndarray:
    """Arms pushed out toward the ball by amt torso lengths (reaching)."""
    return shift(
        shift(p, [L_WR, R_WR] + list(range(17, 23)), (amt, -amt * 0.25)),
        [L_EL, R_EL],
        (amt * 0.5, -amt * 0.1),
    )


def elbow_fly(p: np.ndarray, amt: float = 0.35) -> np.ndarray:
    """Trail elbow lifted up and behind (a flying elbow)."""
    q = shift(p, [R_EL], (-0.06, -amt))
    return shift(q, [R_WR, L_WR] + list(range(17, 23)), (-0.04, -amt * 0.5))


# ------------------------------------------------------------------ drawing
class Fig:
    def __init__(self, p, ok):
        """A figure of pose p, drawn green when ok (the right way) or red (the wrong way)."""
        self.p, self.ok, self.under, self.over, self.extra_pts = p, ok, [], [], [list(x) for x in p]
        self.col = GOOD if ok else BAD

    def pts(self, *xs):
        """Remember points so the figure's frame grows to include them."""
        for x in xs:
            self.extra_pts.append(list(x))

    def line(self, a, b, color=None, w=0.035, dash="", under=False, cap="round"):
        """A line from a to b, drawn over the body, or under it with under=True."""
        self.pts(a, b)
        (self.under if under else self.over).append(
            f'<line x1="{a[0]:.3f}" y1="{a[1]:.3f}" x2="{b[0]:.3f}" y2="{b[1]:.3f}" stroke="{color or self.col}" '
            f'stroke-width="{w}" stroke-linecap="{cap}" stroke-dasharray="{dash}"/>'
        )

    def dot(self, c, r=0.06, color=None, under=False):
        """A filled circle at c."""
        self.pts(c + r, c - r)
        (self.under if under else self.over).append(
            f'<circle cx="{c[0]:.3f}" cy="{c[1]:.3f}" r="{r}" fill="{color or self.col}"/>'
        )

    def plumb(self, top, color=None):
        """A dashed vertical line from `top` down to the ground, with a dot at the top."""
        g = ground(self.p)
        self.line(top, np.array([top[0], g]), color, 0.035, ".02 .09", under=True)
        self.dot(top, 0.065, color)

    def club(self, a, b, under=False):
        """A club shaft from a to b."""
        self.line(a, b, PROP, 0.05, under=under, cap="butt")

    def club_end(self, c):
        """The butt end of the grip, as a ringed dot."""
        self.dot(c, 0.085, PROP)
        self.over.append(
            f'<circle cx="{c[0]:.3f}" cy="{c[1]:.3f}" r=".085" fill="none" stroke="#1b1e22" stroke-width=".025"/>'
        )

    def clubhead(self, c, toe_up=False):
        """A clubhead at c, tilted toe-up if toe_up."""
        ang = -25 if toe_up else 0
        self.pts(c + [0.2, 0.05], c - [0.1, 0.1])
        self.over.append(
            f'<rect x="{c[0] - 0.03:.3f}" y="{c[1] - 0.06:.3f}" width=".2" height=".07" rx=".03" fill="{PROP}" '
            f'transform="rotate({ang} {c[0]:.3f} {c[1]:.3f})"/>'
        )

    def bag(self, right_edge, top_y, dashed=False):
        """A golf bag standing on the ground with its right edge at right_edge (dashed = imagined)."""
        g = ground(self.p)
        x0 = right_edge - 0.34
        self.pts((x0, top_y), (right_edge, g))
        st = (
            f'fill="none" stroke="{PROP}" stroke-width=".035" stroke-dasharray=".06 .05"'
            if dashed
            else f'fill="#3a3329" stroke="{PROP}" stroke-width=".035"'
        )
        self.under.append(
            f'<rect x="{x0:.3f}" y="{top_y:.3f}" width=".34" height="{g - top_y:.3f}" rx=".07" {st}/>'
        )
        if not dashed:
            self.under.append(
                f'<rect x="{x0 - 0.03:.3f}" y="{top_y - 0.02:.3f}" width=".4" height=".1" rx=".04" fill="{PROP}"/>'
            )

    def headcover(self, c, falling=False):
        """A headcover at c; falling=True adds motion lines below it."""
        self.pts(c + 0.15, c - 0.15)
        self.over.append(
            f'<ellipse cx="{c[0]:.3f}" cy="{c[1]:.3f}" rx=".12" ry=".085" fill="#7aa2f7" stroke="#1b1e22" stroke-width=".02"/>'
        )
        if falling:
            for dx in (-0.06, 0.06):
                self.line(c + [dx, 0.14], c + [dx, 0.3], "#7aa2f7", 0.025)

    def ball(self, c, tee=False):
        """A ball at c, on a tee if tee=True."""
        if tee:
            self.line(c + [0, 0.05], c + [0, 0.14], "#e7e9ec", 0.025)
        self.dot(c, 0.055, "#ffffff")

    def flag(self, x, scale=1.0):
        """A target flag on the ground at x, scaled for distance."""
        g = ground(self.p)
        top = np.array([x, g - 0.9 * scale])
        self.line(np.array([x, g]), top, "#9aa3ad", 0.025)
        self.pts(top + [0.25 * scale, 0])
        self.over.append(
            f'<path d="M{x:.3f} {top[1]:.3f} l {0.25 * scale:.3f} {0.08 * scale:.3f} l {-0.25 * scale:.3f} {0.08 * scale:.3f}z" fill="{WARN}"/>'
        )

    def arrow(self, a, b, label=None, bend=0.0, color=WARN, label_at=None):
        """A curved arrow from a to b (bend sets the curve) with an optional label."""
        c = (a + b) / 2 + np.array([-(b - a)[1], (b - a)[0]]) * bend
        self.pts(a, b, c)
        # rounded, because the last digits differ between computers and the id must not
        mid_id = f"ah{abs(hash((*np.round(a, 6).tolist(), *np.round(b, 6).tolist()))) % 99999}"
        self.over.append(
            f'<defs><marker id="{mid_id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4.5" markerHeight="4.5" '
            f'orient="auto"><path d="M0 0L10 5L0 10z" fill="{color}"/></marker></defs>'
            f'<path d="M{a[0]:.3f} {a[1]:.3f} Q{c[0]:.3f} {c[1]:.3f} {b[0]:.3f} {b[1]:.3f}" stroke="{color}" '
            f'stroke-width=".045" fill="none" marker-end="url(#{mid_id})"/>'
        )
        if label:
            at = label_at if label_at is not None else c + [0, -0.08]
            self.label(at, label, color)

    def label(self, at, text, color=WARN):
        """Bold text centred at `at`."""
        self.pts(at + [-0.35, -0.12], at + [0.35, 0.04])
        self.over.append(
            f'<text x="{at[0]:.3f}" y="{at[1]:.3f}" fill="{color}" font-size=".14" font-weight="700" '
            f'text-anchor="middle" font-family="-apple-system,Inter,system-ui,sans-serif">{text}</text>'
        )

    def gap(self, a, b, color=None):
        """A short bracket showing a distance."""
        self.line(a, b, color, 0.03)
        n = np.array([-(b - a)[1], (b - a)[0]])
        n = n / (np.linalg.norm(n) + 1e-9) * 0.05
        self.line(a - n, a + n, color, 0.03)
        self.line(b - n, b + n, color, 0.03)

    def svg(self):
        """The finished SVG: ground line, props under the body, the stick figure, props and labels
        on top, framed with a fixed aspect ratio so every panel lines up in the app."""
        p = self.p
        g = ground(p)
        bones = "".join(
            f'<line x1="{p[a][0]:.3f}" y1="{p[a][1]:.3f}" x2="{p[b][0]:.3f}" y2="{p[b][1]:.3f}"/>'
            for a, b in BONES
        )
        hd = head(p)
        c = chest(p)
        r = 0.15
        v = (hd - c) / np.linalg.norm(hd - c)
        e = hd - v * r
        body = (
            f'<g stroke="{BODY}" stroke-width=".07" stroke-linecap="round" fill="none">{bones}'
            f'<line x1="{c[0]:.3f}" y1="{c[1]:.3f}" x2="{e[0]:.3f}" y2="{e[1]:.3f}"/>'
            f'<circle cx="{hd[0]:.3f}" cy="{hd[1]:.3f}" r="{r}"/></g>'
        )
        allp = np.array(self.extra_pts + [[hd[0] - r, hd[1] - r], [hd[0] + r, hd[1] + r]])
        x0, x1 = allp[:, 0].min() - 0.25, allp[:, 0].max() + 0.25
        y0, y1 = allp[:, 1].min() - 0.2, max(allp[:, 1].max(), g) + 0.15
        # fixed aspect so every panel lines up in the app
        w, h = x1 - x0, y1 - y0
        A = 0.82
        if w / h < A:
            cx = (x0 + x1) / 2
            w = h * A
            x0, x1 = cx - w / 2, cx + w / 2
        else:
            cy = (y0 + y1) / 2
            h = w / A
            y0, y1 = cy - h / 2, cy + h / 2
        gl = f'<line x1="{x0:.3f}" y1="{g:.3f}" x2="{x1:.3f}" y2="{g:.3f}" stroke="{GROUND}" stroke-width=".03"/>'
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.3f} {y0:.3f} {w:.3f} {h:.3f}">'
            f'{gl}{"".join(self.under)}{body}{"".join(self.over)}</svg>'
        )


# ------------------------------------------------------------------ the drills
A, MB, T, I, MF, F = (POSE[k] for k in ("address", "mid_backswing", "top", "impact", "mid_follow", "finish"))


def club_down(f: Fig, p: np.ndarray, toe_up: bool = False, reach: float = 0) -> np.ndarray:
    """Club from the hands to the ground in front of the feet."""
    hnd = hands(p)
    g = ground(p)
    head_at = np.array([toes(A)[0] + 0.95 + reach, g - (0.1 if toe_up else 0.04)])
    f.club(hnd, head_at)
    f.clubhead(head_at, toe_up)
    return head_at


def hip_crease(ok: bool) -> Fig:
    """Club on the hip crease: chest over the toes vs. stood up."""
    p = A if ok else stand_up(A, 14)
    f = Fig(p, ok)
    f.plumb(chest(p))
    f.club_end(hip(p) + [0.16, 0.02])
    if not ok:
        b = (chest(p) + hip(p)) / 2 + [-0.3, -0.1]
        f.arrow(b, b + [0.42, -0.5], "tip forward", bend=0.25, label_at=b + [-0.05, 0.22])
    return f


def setup_reps(ok: bool) -> Fig:
    """Setup: club sole flat and arms hanging vs. reaching with the toe up."""
    p = A if ok else arms_reach(stand_up(A, 10), 0.4)
    f = Fig(p, ok)
    h = club_down(f, p, toe_up=not ok, reach=0 if ok else 0.3)
    f.ball(h + [0.26, -0.01])
    f.dot(h + [0.07, 0.04], 0.05)
    f.label(h + [0.05, -0.25], "sole flat" if ok else "toe up", f.col)
    return f


def hang(ok: bool, ball: bool = False) -> Fig:
    """Gap between the hands and thighs: one hand's width vs. two or more (reaching)."""
    p = A if ok else arms_reach(A, 0.32)
    f = Fig(p, ok)
    thigh = (p[R_HIP] * 0.55 + p[R_KN] * 0.45) + [0.12, 0]
    hnd = hands(p)
    f.gap(np.array([thigh[0], hnd[1]]), hnd)
    f.label(np.array([(thigh[0] + hnd[0]) / 2, hnd[1] - 0.1]), "1 hand" if ok else "2+ hands", f.col)
    if ball:
        club_down(f, p)
        f.ball(np.array([toes(A)[0] + 1.1 + (0 if ok else 0.25), ground(p) - 0.05]), tee=True)
    return f


def tee_lands(ok: bool) -> Fig:
    """Let the club drop and tee the ball where it lands vs. shuffling the feet to reach."""
    p = A if ok else arms_reach(A, 0.3)
    f = Fig(p, ok)
    hnd = hands(p)
    g = ground(p)
    land = np.array([hnd[0] + (0.05 if ok else 0.45), g - 0.04])
    f.club(hnd, land)
    f.clubhead(land)
    f.line(land + [0.08, 0.02], land + [0.08, 0.12], "#e7e9ec", 0.025)
    if not ok:
        f.arrow(
            toes(p) + [-0.1, 0.1], toes(p) + [0.3, 0.1], "shuffle", bend=-0.1, label_at=toes(p) + [0.1, 0.3]
        )
    return f


def bag_back(ok: bool, base: np.ndarray | None = None, dashed: bool = False) -> Fig:
    """Trail pocket stays on a bag behind you going back vs. coming off it and standing up."""
    base = T if base is None else base
    p = base if ok else stand_up(shift(base, [L_HIP, R_HIP, L_KN, R_KN] + UPPER, (0.2, 0)), 10)
    f = Fig(p, ok)
    edge = hip(base)[0] - 0.17
    f.bag(edge, hip(base)[1] - 0.15, dashed)
    if ok and not dashed:
        f.dot(np.array([edge, hip(base)[1] + 0.05]), 0.06)
    elif not ok:
        f.gap(np.array([edge, hip(p)[1] + 0.05]), np.array([hip(p)[0] - 0.17, hip(p)[1] + 0.05]))
        f.label(np.array([edge - 0.2, hip(p)[1] - 0.25]), "off the bag", BAD)
    return f


def ball_under_foot(ok: bool) -> Fig:
    """Ball under the outside of the trail foot keeps the knee flexed vs. the leg straightening."""
    p = MB if ok else straighten(MB, R_HIP, R_KN, R_ANK, 1.0)
    f = Fig(p, ok)
    f.ball(p[R_HEEL] * 0.5 + p[R_TOE] * 0.5 + [0, 0.07])
    f.dot(p[R_KN], 0.065)
    if not ok:
        f.label(p[R_KN] + [-0.45, 0], "leg straightens", BAD)
    return f


def headcover(ok: bool, base: np.ndarray | None = None, cover: bool = True) -> Fig:
    """Headcover under the trail arm stays pinned vs. the elbow flying and the cover dropping."""
    base = T if base is None else base
    p = base if ok else elbow_fly(base)
    f = Fig(p, ok)
    arm = base[R_SH] * 0.55 + base[R_EL] * 0.45 + [0.05, 0.08]
    if cover:
        f.headcover(arm + ([0, 0] if ok else [-0.05, 0.35]), falling=not ok)
    f.dot(p[R_EL], 0.065)
    if not ok:
        f.line(
            np.array([p[R_SH][0] - 0.4, p[R_SH][1]]),
            np.array([p[R_SH][0] + 0.2, p[R_SH][1]]),
            BAD,
            0.025,
            ".05 .05",
            under=True,
        )
        f.label(p[R_EL] + [-0.3, -0.12], "elbow flies", BAD)
    return f


def bag_impact(ok: bool, base: np.ndarray | None = None, dashed: bool = False) -> Fig:
    """Backside stays on a bag behind you through impact vs. the hips moving in (early extension)."""
    base = I if base is None else base
    p = base if ok else hips_in(base, 0.25)
    f = Fig(p, ok)
    edge = hip(A)[0] - 0.17
    f.bag(edge, hip(A)[1] - 0.15, dashed)
    if ok and not dashed:
        f.dot(np.array([edge, hip(p)[1] + 0.05]), 0.06)
    elif not ok:
        f.gap(np.array([edge, hip(p)[1] + 0.05]), np.array([hip(p)[0] - 0.17, hip(p)[1] + 0.05]))
        # in front of the legs, not over them
        f.arrow(
            hip(p) + [0.3, 0.35], hip(p) + [0.65, 0.35], "hips in", label_at=hip(p) + [0.47, 0.55], color=BAD
        )
    return f


def club_on_cap(ok: bool) -> Fig:
    """Club resting on the cap: head stays under it vs. pushing it up through impact."""
    p = I if ok else shift(I, HEAD, (0.1, -0.14))
    f = Fig(p, ok)
    g = ground(p)
    cap = head(I) + [0.17, -0.05]
    top = cap if ok else head(p) + [0.17, -0.05]
    f.club(np.array([cap[0] + (0.0 if ok else 0.12), g]), top)
    f.dot(top, 0.05)
    if not ok:
        f.label(top + [0.1, -0.2], "pushed up", BAD)
    return f


def feet_together(ok: bool) -> Fig:
    """Feet-together swings: balanced finish vs. stumbling toward the ball."""
    base = F.copy()
    for a, b in ((L_ANK, R_ANK), (L_HEEL, R_HEEL), (L_TOE, R_TOE)):
        base[a] = base[b] + [0.02, 0]
    base[L_KN] = base[R_KN] + [0.04, -0.02]
    p = base if ok else fall(base, 14)
    f = Fig(p, ok)
    f.plumb(hip(p))
    if not ok:
        f.arrow(chest(p) + [0.2, -0.2], chest(p) + [0.6, 0.2], "stumble", bend=-0.2, color=BAD)
    return f


def watch_tee(ok: bool) -> Fig:
    """Eyes stay on the tee past impact vs. looking up early."""
    p = I if ok else rot(I, HEAD, chest(I), -22)
    f = Fig(p, ok)
    g = ground(p)
    tee = np.array([hands(I)[0] + 0.55, g - 0.05])
    f.ball(tee, tee=True)
    eye = head(p) + [0.08, 0.02]
    target = tee if ok else eye + [0.9, -0.55]
    f.line(eye, target, f.col, 0.03, ".04 .05")
    if not ok:
        f.label(eye + [0.5, -0.6], "looks up", BAD)
    return f


def spine_club(ok: bool) -> Fig:
    """Club down the spine touching hips, back and head vs. the head coming off it."""
    p = A if ok else shift(shift(A, HEAD, (0.16, 0.1)), [L_SH, R_SH], (0.08, 0.05))
    f = Fig(p, ok)
    u = chest(A) - hip(A)
    u = u / np.linalg.norm(u)
    n = np.array([u[1], -u[0]])
    if n[0] > 0:
        n = -n
    a = hip(A) - 0.25 * u + 0.17 * n
    b = chest(A) + 0.75 * u + 0.17 * n
    f.club(a, b)
    touches = [hip(A) - 0.1 * u + 0.17 * n, chest(A) + 0.17 * n, head(A) - 0.02 * u + 0.17 * n]
    for i, t in enumerate(touches):
        f.dot(t, 0.05, GOOD if ok or i == 0 else BAD)
    if not ok:
        f.label(head(p) + [0.1, -0.3], "head off the club", BAD)
    return f


def hinge_first(ok: bool) -> Fig:
    """Hinge from the hips, knees just soft vs. sitting into a squat."""
    p = A if ok else squat(A, 0.18)
    f = Fig(p, ok)
    f.dot(p[R_KN], 0.065)
    if not ok:
        f.arrow(
            hip(p) + [-0.35, -0.2], hip(p) + [-0.35, 0.15], "sitting", label_at=hip(p) + [-0.62, 0], color=BAD
        )
    return f


def laces(ok: bool) -> Fig:
    """Kneecaps over the laces vs. locked knees."""
    p = A if ok else straighten(straighten(A, R_HIP, R_KN, R_ANK), L_HIP, L_KN, L_ANK)
    f = Fig(p, ok)
    f.plumb(p[R_KN])
    if not ok:
        f.label(p[R_KN] + [-0.4, -0.05], "locked", BAD)
    return f


def shoulder_club(ok: bool, base: np.ndarray | None = None) -> Fig:
    """Club across the shoulders points at the ball at the top vs. at the feet (dipped)."""
    base = T if base is None else base
    p = base if ok else bend_over(base, 13)
    f = Fig(p, ok)
    g = ground(p)
    a, b = p[R_SH], p[L_SH]
    d = (b - a) / np.linalg.norm(b - a)
    f.club(a - d * 0.2, b + d * 0.35)
    ball = np.array([toes(A)[0] + 1.05, g - 0.05])
    aim = ball if ok else np.array([toes(p)[0] + 0.1, g - 0.03])
    f.line(b + d * 0.35, aim, f.col, 0.03, ".04 .05")
    f.dot(aim, 0.06)
    f.ball(ball)
    if not ok:
        f.label(aim + [0.2, -0.2], "at your feet", BAD)
    return f


def tall_turn(ok: bool, base: np.ndarray) -> Fig:
    """Head stays at its address height vs. dipping, at the pose `base`."""
    p = base if ok else bend_over(base, 12)
    f = Fig(p, ok)
    y = head(A)[1]
    f.line(
        np.array([head(A)[0] - 0.5, y]), np.array([head(A)[0] + 0.5, y]), f.col, 0.03, ".05 .05", under=True
    )
    if not ok:
        f.arrow(
            head(p) + [0.25, -0.3], head(p) + [0.25, 0.05], "dips", label_at=head(p) + [0.5, -0.1], color=BAD
        )
    f.ball(np.array([toes(A)[0] + 1.05, ground(p) - 0.05]), tee=base is MB)
    return f


def knee_put(ok: bool, base: np.ndarray) -> Fig:
    """Trail knee stays over the ball vs. caving in, at the pose `base`."""
    p = base if ok else shift(base, [R_KN], (0.22, 0.02))
    f = Fig(p, ok)
    g = ground(p)
    b = np.array([base[R_KN][0], g - 0.05])
    f.ball(b)
    f.line(p[R_KN], b, f.col, 0.03, ".04 .05", under=True)
    f.dot(p[R_KN], 0.065)
    if not ok:
        f.label(p[R_KN] + [0.35, -0.15], "caves in", BAD)
    return f


def post_up(ok: bool, base: np.ndarray) -> Fig:
    """Lead leg straightens up through impact vs. squatting, at the pose `base`."""
    p = straighten(base, L_HIP, L_KN, L_ANK, 0.8) if ok else squat(base, 0.17)
    f = Fig(p, ok)
    f.line(hip(p), p[L_ANK], f.col, 0.04, ".05 .06", under=True)
    if ok:
        f.arrow(p[L_ANK] + [0.25, 0], p[L_ANK] + [0.25, -0.45], "push up", label_at=p[L_ANK] + [0.55, -0.2])
    else:
        f.label(hip(p) + [-0.45, 0.1], "squatting", BAD)
    return f


def finish_tall(ok: bool) -> Fig:
    """Tall balanced finish facing the target vs. falling back."""
    p = F if ok else fall(F, -13)
    f = Fig(p, ok)
    f.plumb(hip(p))
    if not ok:
        f.arrow(chest(p) + [-0.1, -0.35], chest(p) + [-0.55, -0.05], "falls back", bend=0.2, color=BAD)
    return f


def step_through(ok: bool) -> Fig:
    """Trail foot steps through after impact vs. the weight staying back."""
    if ok:
        p = shift(F, [R_ANK, R_HEEL, R_TOE], (0.75, 0))
        p = shift(p, [R_KN], (0.45, 0.05))
    else:
        p = fall(F, -13)
    f = Fig(p, ok)
    if ok:
        f.arrow(F[R_TOE] + [0, 0.15], p[R_TOE] + [0, 0.15], "step", bend=-0.15)
    else:
        f.label(hip(p) + [-0.55, 0.35], "weight stays back", BAD)
    return f


def new_target(ok: bool) -> Fig:
    """Three flags at different distances: a new target every ball (no wrong figure)."""
    f = Fig(F, True)
    for x, s in ((1.2, 0.8), (1.9, 0.55), (2.5, 0.4)):
        f.flag(x, s)
    f.label(np.array([1.85, ground(F) - 1.05]), "new flag each ball", WARN)
    return f


# ------------------------------------------------------------------ swing plane
MD = POSE["mid_downswing"]


def plane_ball(p: np.ndarray) -> np.ndarray:
    """Where the ball sits: about one club length past the toes."""
    return np.array([toes(A)[0] + 1.05, ground(p) - 0.05])


def plane_club(
    f: Fig, p: np.ndarray, off: float = 0.0, aim_col: str | None = None, L: float = 1.45
) -> tuple[np.ndarray, np.ndarray]:
    """Club with the hands at hip height: the grip end's extension hits the ground at the ball + off
    (off < 0: inside, toward the toes = steep / over the top; off > 0: past the ball = flat / stuck).
    Returns (clubhead, where the extension lands)."""
    h = hands(p)
    aim = plane_ball(p) + [off, 0]
    u = (aim - h) / np.linalg.norm(aim - h)
    head_at = h - u * L
    f.club(h, head_at)
    f.clubhead(head_at)
    f.line(h + u * 0.08, aim, aim_col or f.col, 0.03, ".04 .05")
    f.dot(aim, 0.06, aim_col or f.col)
    return head_at, aim


def ring(f: Fig, c: np.ndarray, label: str, at: np.ndarray | None = None) -> None:
    """Red ring around a prop that gets hit, with a label under it."""
    f.over.append(
        f'<circle cx="{c[0]:.3f}" cy="{c[1]:.3f}" r=".2" fill="none" stroke="{BAD}" stroke-width=".035"/>'
    )
    f.pts(c + 0.2, c - 0.2)
    f.label(at if at is not None else c + [0, 0.35], label, BAD)


def plane_check(
    ok: bool, base: np.ndarray, wrong_off: float = -0.6, wrong_label: str = "at your toes", tee: bool = False
) -> Fig:
    """Grip end points at the ball with the hands at hip height (on plane) vs. off it
    (wrong_off: how far the grip end's line lands from the ball; wrong_label names the miss)."""
    f = Fig(base, ok)
    b = plane_ball(base)
    _, aim = plane_club(f, base, 0 if ok else wrong_off)
    f.ball(b, tee=tee)
    if not ok:
        f.label(aim + [0, 0.3], wrong_label, BAD)
    return f


def plane_cover(ok: bool, outside: bool) -> Fig:
    """Headcover outside the ball (fixes over the top) or inside it (fixes stuck)."""
    f = Fig(MD, ok)
    b = plane_ball(MD)
    cov = b + ([0.38, -0.02] if outside else [-0.4, -0.02])
    plane_club(f, MD, 0 if ok else (-0.6 if outside else 0.6))
    f.ball(b, tee=True)
    f.headcover(cov)
    if not ok:
        ring(f, cov, "hits the cover")
    return f


def plane_feel(ok: bool, steep_wrong: bool) -> Fig:
    """70% downswing feel: club drops behind (right) vs over the top / stuck (wrong)."""
    f = Fig(MD, ok)
    b = plane_ball(MD)
    head_at, aim = plane_club(f, MD, 0 if ok else (-0.6 if steep_wrong else 0.6))
    f.ball(b, tee=True)
    if ok:
        f.arrow(
            head_at + [0.1, -0.1],
            head_at + [-0.25, 0.3],
            "drops" if steep_wrong else "in front",
            bend=0.2,
            label_at=head_at + [-0.45, 0.05],
        )
    else:
        f.label(aim + [0, 0.3], "over the top" if steep_wrong else "stuck behind", BAD)
    return f


def roll_back(ok: bool) -> Fig:
    """Low and wide going back (fixes a steep, picked-up takeaway)."""
    f = Fig(MB, ok)
    b = plane_ball(MB)
    _, aim = plane_club(f, MB, 0 if ok else -0.6)
    f.ball(b)
    if ok:
        f.label(b + [0, 0.3], "rolls straight back", GOOD)
    else:
        f.label(aim + [0, 0.3], "picked up steep", BAD)
    return f


def cover_behind(ok: bool) -> Fig:
    """Headcover behind and just inside the ball (fixes whipping the club inside)."""
    f = Fig(MB, ok)
    b = plane_ball(MB)
    cov = b + [-0.32, -0.02]
    plane_club(f, MB, 0 if ok else 0.6)
    f.ball(b, tee=True)
    f.headcover(cov)
    if not ok:
        ring(f, cov, "whips inside into it")
    return f


DRILLS = {
    # id: (right fig, wrong fig or None, right caption, wrong caption)
    "club-on-the-hip-crease": (hip_crease, "Chest over the toes", "Chest back over the heels"),
    "setup-reps": (setup_reps, "Club sole flat, arms hang", "Reaching: club toe in the air"),
    "setup-then-hit": (setup_reps, "Same setup every ball", "Setup drifts as you rush"),
    "hang-and-grip": (lambda ok: hang(ok), "One hand between grip and thighs", "Reaching: two hands fit"),
    "tee-where-the-club-lands": (
        tee_lands,
        "Club drops straight down to the tee",
        "Shuffling feet to reach the ball",
    ),
    "hang-then-hit": (lambda ok: hang(ok, True), "Same gap every ball", "The gap grows"),
    "bag-on-the-trail-pocket": (
        lambda ok: bag_back(ok),
        "Trail pocket stays on the bag",
        "Came off the bag and stood up",
    ),
    "ball-under-the-trail-foot": (ball_under_foot, "Trail knee keeps its flex", "Trail leg straightens"),
    "trail-pocket-feel-70-swings": (
        lambda ok: bag_back(ok, dashed=True),
        "Turn back where the bag was",
        "Standing up out of it",
    ),
    "headcover-at-the-top": (
        lambda ok: headcover(ok),
        "Headcover pinned at the top",
        "Elbow flies, headcover drops",
    ),
    "headcover-half-swings": (lambda ok: headcover(ok, MB), "Pinned halfway back", "Drops in the backswing"),
    "headcover-feel-70-swings": (
        lambda ok: headcover(ok, cover=False),
        "Elbow stays in front",
        "Elbow flies behind",
    ),
    "bag-at-impact": (lambda ok: bag_impact(ok), "Backside stays on the bag", "Hips move toward the ball"),
    "bag-half-swings": (lambda ok: bag_impact(ok, MF), "Brushes the bag through", "Comes off the bag early"),
    "bag-feel-70-swings": (lambda ok: bag_impact(ok, dashed=True), "Hips turn back, not in", "Hips push in"),
    "club-on-the-cap": (club_on_cap, "Head stays under the grip", "Head pushes the club up"),
    "feet-together": (feet_together, "Balanced finish", "Stumbles toward the ball"),
    "watch-the-tee-70-swings": (watch_tee, "Eyes on the tee past impact", "Looks up early"),
    "new-target-every-ball": (new_target, "One shot, one target", None),
    "club-down-the-spine": (spine_club, "Three touches on the club", "Head and back come off"),
    "hinge-first-then-soften": (hinge_first, "Knees just soft", "Sitting into a squat"),
    "kneecaps-over-the-laces": (laces, "Kneecaps over the laces", "Knees locked"),
    "club-across-the-shoulders": (
        lambda ok: shoulder_club(ok),
        "Club points at the ball",
        "Points at your feet: dipped",
    ),
    "tall-turn-half-swings": (lambda ok: tall_turn(ok, MB), "Head stays at the line", "Head dips below it"),
    "tall-turn-70-swings": (lambda ok: tall_turn(ok, T), "Same height at the top", "Dips down"),
    "trail-knee-stays-put": (lambda ok: knee_put(ok, T), "Knee stays over the ball", "Knee caves in"),
    "firm-trail-knee-half-swings": (lambda ok: knee_put(ok, MB), "Knee holds its flex", "Knee caves in"),
    "post-up-at-impact": (lambda ok: post_up(ok, I), "Lead leg straightens", "Squatting through impact"),
    "post-up-half-swings": (lambda ok: post_up(ok, MF), "Finish up on the lead leg", "Stays low"),
    "post-up-feel-70-swings": (lambda ok: post_up(ok, I), "Up and through", "Down and stuck"),
    "finish-tall": (finish_tall, "Tall, facing the target", "Falling back"),
    "step-through-half-swings": (step_through, "Trail foot steps through", "Weight stays back"),
    "finish-tall-70-swings": (finish_tall, "Hold it, facing the target", "Falls back"),
    "grip-end-at-the-ball": (
        lambda ok: plane_check(ok, MD, wrong_label="over the top"),
        "Grip end points at the ball",
        "Points at your toes: steep",
    ),
    "headcover-outside-the-ball": (
        lambda ok: plane_cover(ok, True),
        "Club comes from inside, misses it",
        "Over the top into the cover",
    ),
    "club-drops-behind-you-70-swings": (
        lambda ok: plane_feel(ok, True),
        "Club drops behind you",
        "Over the top",
    ),
    "headcover-inside-the-ball": (
        lambda ok: plane_cover(ok, False),
        "Hands in front, misses it",
        "Stuck inside, hits the cover",
    ),
    "hands-in-front-70-swings": (
        lambda ok: plane_feel(ok, False),
        "Hands in front of the chest",
        "Stuck behind you",
    ),
    "grip-end-at-the-ball-going-back": (
        lambda ok: plane_check(ok, MB, wrong_label="off the ball"),
        "Grip end at the ball",
        "Points away from the ball",
    ),
    "roll-the-ball-back": (roll_back, "Low and on the line", "Picked up steep"),
    "headcover-behind-inside": (cover_behind, "Clubhead goes over it", "Whips inside into it"),
    "halfway-back-feel-70-swings": (
        lambda ok: plane_check(ok, MB, wrong_label="off the ball", tee=True),
        "Grip end at the ball",
        "Off the line",
    ),
}


def diagram_info(drill_id: str) -> dict | None:
    """Captions for a drill's diagrams, or None if it has none."""
    d = DRILLS.get(drill_id)
    if not d:
        return None
    return {
        "right": f"diagrams/{drill_id}-right.svg",
        "right_caption": d[1],
        "wrong": f"diagrams/{drill_id}-wrong.svg" if d[2] else None,
        "wrong_caption": d[2],
    }


def build_all(out_dir: str) -> int:
    """Write every drill's right and wrong SVG into out_dir. Returns the number of drills."""
    os.makedirs(out_dir, exist_ok=True)
    for did, (fn, _rc, wc) in DRILLS.items():
        open(os.path.join(out_dir, f"{did}-right.svg"), "w").write(fn(True).svg())
        if wc:
            open(os.path.join(out_dir, f"{did}-wrong.svg"), "w").write(fn(False).svg())
    return len(DRILLS)


if __name__ == "__main__":
    print(build_all(os.path.join(ROOT, "web", "public", "diagrams")), "drills drawn")
