"""HTML swing report: phase frames with skeleton, 1-10 urgency per metric/phase, pro-range
bars, practice plan, progress vs last session, R50 shot data.
Usage (GolfDB reference swing): python report.py <golfdb id> [out.html]
Phone sessions use analyze.py, which calls render()."""

import base64
import html
import os
import sys

import cv2
import numpy as np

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
]
PHASES = (("setup", "Setup", "address"), ("top", "Top", "top"), ("impact", "Impact", "impact"))


def crop_box(shape, p, aspect=0.9):
    """(x0, y0, x1, y1) around the body with room above the head for the club, so a golfer who
    is small in a tall phone frame still fills the picture."""
    H, W = shape[:2]
    ok = ~np.isnan(p[:, 0])
    if ok.sum() < 10:
        return 0, 0, W, H
    y0, y1 = np.min(p[ok, 1]), np.max(p[ok, 1])
    body = max(y1 - y0, 1)
    top, bot = y0 - 0.55 * body, y1 + 0.12 * body
    h = bot - top
    w = h * aspect
    cx = np.median(p[ok, 0])
    x0 = int(np.clip(cx - w / 2, 0, max(0, W - w)))
    y0c = int(np.clip(top, 0, max(0, H - h)))
    return x0, y0c, int(min(W, x0 + w)), int(min(H, y0c + h))


def crop_to_golfer(f, p, aspect=0.9):
    """The frame cropped around the golfer."""
    x0, y0, x1, y1 = crop_box(f.shape, p, aspect)
    return f[y0:y1, x0:x1]


def draw_skeleton(f, p, height=420):
    """Draw pose on a BGR frame (p in the frame's own pixel coords). Returns base64 JPEG."""
    for a, b in BONES:
        if not (np.isnan(p[a, 0]) or np.isnan(p[b, 0])):
            cv2.line(f, tuple(map(int, p[a, :2])), tuple(map(int, p[b, :2])), (80, 220, 120), 3, cv2.LINE_AA)
    for j in (0, 14, 16, 24, 26):
        if not np.isnan(p[j, 0]):
            cv2.circle(f, tuple(map(int, p[j, :2])), 6, (255, 255, 255), -1, cv2.LINE_AA)
    f = crop_to_golfer(f, p)
    f = cv2.resize(f, (int(f.shape[1] * height / f.shape[0]), height))
    return base64.b64encode(cv2.imencode(".jpg", f, [cv2.IMWRITE_JPEG_QUALITY, 82])[1]).decode()


def tone(u):
    """Colour class for an urgency: good (1-3), warn (4-6), bad (7-10)."""
    return "good" if u <= 3 else ("warn" if u <= 6 else "bad")


def fmt(v, unit):
    """A metric value as text: degrees, or signed torso lengths."""
    return f"{v:.1f}°" if unit == "°" else f"{v:+.2f}"


e = html.escape


def bar(i, r):
    """HTML range bar: outer pros, middle 70%, the median, and this swing's dot."""
    span = r["p97_5"] - r["p2_5"]
    lo, hi = r["p2_5"] - 0.6 * span, r["p97_5"] + 0.6 * span
    pos = lambda x: 100 * (min(max(x, lo), hi) - lo) / (hi - lo)
    return (
        f'<div class="bar"><div class="outer" style="left:{pos(r["p2_5"]):.1f}%;width:{pos(r["p97_5"]) - pos(r["p2_5"]):.1f}%"></div>'
        f'<div class="band" style="left:{pos(r["p15"]):.1f}%;width:{pos(r["p85"]) - pos(r["p15"]):.1f}%"></div>'
        f'<div class="med" style="left:{pos(r["p50"]):.1f}%"></div>'
        f'<div class="dot {tone(i["urgency"])}" style="left:{pos(i["value"]):.1f}%"></div></div>'
    )


def plan_html(plan):
    """HTML for the practice plan: the focus fault and the one up next."""
    if not plan:
        return ""
    if not plan.get("focus"):
        return f'<section class="plan"><h2>Practice plan</h2><p>{e(plan["message"])}</p></section>'

    def block(it, tag):
        """One fault's card: urgency, why it matters, drills, goal."""
        drills = "".join(
            f'<li><b>{e(d["name"])}</b>{" · <span class=dose>" + e(d["dose"]) + "</span>" if d["dose"] else ""}'
            f'<div>{e(d["how"])}</div></li>'
            for d in it["drills"]
        )
        return (
            f'<div class="pblock"><div class="ptag">{tag}</div><h3>{e(it["label"])} '
            f'<span class="u {tone(it["urgency"])}">{it["urgency"]}</span></h3>'
            f'<p class="why">{e(it["why"])}</p><ol>{drills}</ol>'
            f'<p class="goal">Goal: {e(it["target"])}. {e(it["check"])}</p></div>'
        )

    nxt = block(plan["next"], "Next up") if plan.get("next") else ""
    return (
        f'<section class="plan"><h2>Practice plan</h2><p class="sched">{e(plan["schedule"])}</p>'
        f'<div class="pgrid">{block(plan["focus"], "Focus now")}{nxt}</div></section>'
    )


def r50_html(r50):
    """HTML table of Garmin R50 shot data next to each swing's urgency."""
    if not r50:
        return ""
    cols = r50["columns"]
    head = "".join(f"<th>{e(c)}</th>" for c in ["Swing", "Urgency"] + cols)
    body = "".join(
        "<tr>"
        + f"<td>{e(r['swing'])}</td><td><span class='u {tone(r['urgency'])}'>{r['urgency']}</span></td>"
        + "".join(f"<td>{e(str(r['data'].get(c, '')))}</td>" for c in cols)
        + "</tr>"
        for r in r50["rows"]
    )
    warn = f'<p class="warn-t">{e(r50["warning"])}</p>' if r50.get("warning") else ""
    return f'<section class="plan"><h2>R50 shot data</h2>{warn}<div class="tbl"><table><tr>{head}</tr>{body}</table></div></section>'


def render(title, subtitle, sc, ranges, images, plan=None, prev=None, r50=None, notes=()):
    """sc: scoring.score() output. images: {phase: base64 jpg}. prev: {metric: urgency} last session."""
    ff = sc["fix_first"]
    cards = []
    for ph, name, _ in PHASES:
        rows = []
        for i in sc["metrics"]:
            if i["phase"] != ph:
                continue
            trend = ""
            if prev and i["key"] in prev:
                d = i["urgency"] - prev[i["key"]]
                trend = f'<span class="trend {"up" if d > 0 else "down" if d < 0 else ""}">{prev[i["key"]]}→</span>'
            rows.append(
                f'<li><div class="row"><span class="name">{e(i["label"])}</span>'
                f'<span class="val">{fmt(i["value"], i["unit"])}</span>{trend}'
                f'<span class="u {tone(i["urgency"])}">{i["urgency"]}</span></div>{bar(i, ranges[i["key"]])}'
                f'<div class="issue">{e(i["issue"]) if i["issue"] and i["urgency"] > 3 else "&nbsp;"}</div></li>'
            )
        u = sc["phases"][ph]
        img = f'<img alt="{name} frame" src="data:image/jpeg;base64,{images[ph]}">' if images.get(ph) else ""
        cards.append(
            f'<section class="card"><header><h2>{name}</h2><span class="pu {tone(u)}">{u}</span></header>'
            f'{img}<ul>{"".join(rows)}</ul></section>'
        )
    hero = (
        (
            f'<div class="fix"><span class="k">Fix first</span><b>{e(ff["label"])}</b>'
            f'<span>{e(ff["issue"])} &middot; urgency {ff["urgency"]}/10</span></div>'
        )
        if ff
        else '<div class="fix"><span class="k">Fix first</span><b>Nothing urgent</b><span>every metric is inside the pro range</span></div>'
    )
    note_html = "".join(f'<p class="note">{e(n)}</p>' for n in notes)
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Swing Report</title>
<style>
:root{{--bg:#f6f5f1;--card:#fff;--ink:#1d1f1c;--mute:#6b6f68;--line:#e4e2dc;--band:#cfe8d6;--outer:#eef2ea;
--good:#2f8f5b;--warn:#d08a16;--bad:#c7362f}}
@media (prefers-color-scheme:dark){{:root:not([data-theme="light"]){{--bg:#141614;--card:#1d201d;--ink:#ecebe6;--mute:#9a9e96;--line:#2e322e;--band:#24452f;--outer:#222822;--good:#4cc283;--warn:#e9a93a;--bad:#ef5d55}}}}
:root[data-theme="dark"]{{--bg:#141614;--card:#1d201d;--ink:#ecebe6;--mute:#9a9e96;--line:#2e322e;--band:#24452f;--outer:#222822;--good:#4cc283;--warn:#e9a93a;--bad:#ef5d55}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}}
main{{max-width:1180px;margin:0 auto;padding:28px 16px 48px}}
.top{{display:flex;gap:20px;align-items:center;flex-wrap:wrap;margin-bottom:22px}}
.overall{{width:96px;height:96px;border-radius:50%;display:grid;place-items:center;font-size:40px;font-weight:700;color:#fff}}
.overall div{{text-align:center;line-height:1}}.overall small{{display:block;font-size:12px;font-weight:500;margin-top:4px;opacity:.85}}
h1{{margin:0;font-size:24px}}.sub{{color:var(--mute);margin-top:2px}}
.fix{{margin-left:auto;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 16px;display:flex;flex-direction:column;flex:0 1 300px}}
@media (max-width:640px){{.fix{{margin-left:0;flex:1 1 100%}}}}
.fix .k,.ptag{{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--mute)}}.fix b{{font-size:18px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}}
.card,.plan{{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}}
.card header{{display:flex;justify-content:space-between;align-items:center;padding:12px 16px}}
h2{{margin:0;font-size:17px}}h3{{margin:2px 0 6px;font-size:16px;display:flex;gap:8px;align-items:center}}
img{{display:block;width:100%;height:300px;object-fit:cover;object-position:center 40%;background:#000}}
ul{{list-style:none;margin:0;padding:6px 16px 12px}}li{{padding:8px 0;border-bottom:1px solid var(--line)}}ul li:last-child{{border:0}}
.row{{display:flex;align-items:center;gap:8px}}.name{{flex:1}}.val{{color:var(--mute);font-variant-numeric:tabular-nums}}
.u,.pu{{min-width:28px;height:24px;border-radius:12px;display:inline-grid;place-items:center;font-weight:700;color:#fff;font-size:13px;padding:0 8px}}
.pu{{height:30px;min-width:38px;font-size:16px;border-radius:15px}}
.good{{background:var(--good)}}.warn{{background:var(--warn)}}.bad{{background:var(--bad)}}
.trend{{font-size:12px;color:var(--mute)}}.trend.down{{color:var(--good)}}.trend.up{{color:var(--bad)}}
.bar{{position:relative;height:10px;margin:7px 0 2px}}.bar::before{{content:"";position:absolute;left:0;right:0;top:4px;height:2px;background:var(--line);border-radius:1px}}
.bar .outer{{position:absolute;top:2px;height:6px;background:var(--outer);border-radius:3px}}
.bar .band{{position:absolute;top:2px;height:6px;background:var(--band);border-radius:3px}}
.bar .med{{position:absolute;top:0;width:2px;height:10px;background:var(--mute);opacity:.6}}
.bar .dot{{position:absolute;top:-1px;width:12px;height:12px;margin-left:-6px;border-radius:50%;border:2px solid var(--card)}}
.issue{{font-size:12.5px;color:var(--mute);min-height:16px}}
.plan{{margin-top:16px;padding:16px}}.pgrid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;margin-top:10px}}
.pblock{{border:1px solid var(--line);border-radius:12px;padding:14px}}.pblock ol{{padding-left:18px;margin:6px 0}}.pblock li{{border:0;padding:4px 0}}
.why,.goal,.sched{{color:var(--mute);margin:4px 0}}.dose{{color:var(--mute);font-weight:400}}
.tbl{{overflow-x:auto}}table{{border-collapse:collapse;width:100%;font-size:13.5px;margin-top:8px}}td,th{{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}}
.note,.warn-t{{color:var(--mute);font-size:13px}}.warn-t{{color:var(--warn)}}
.legend{{color:var(--mute);font-size:12.5px;margin-top:18px}}
</style></head><body><main>
<div class="top"><div class="overall {tone(sc['overall'])}"><div>{sc['overall']}<small>/10</small></div></div>
<div><h1>{e(title)}</h1><div class="sub">{e(subtitle)}</div></div>{hero}</div>
{note_html}
<div class="grid">{''.join(cards)}</div>
{plan_html(plan)}{r50_html(r50)}
<p class="legend">Urgency: 1 = matches the pros, 10 = far outside every pro. Bars: dark green = middle 70% of pros,
light = 95% of pros, tick = pro median, dot = this swing. Phase score = its worst metric.{' Small grey number = last session.' if prev else ''}</p>
</main></body></html>"""


def golfdb_report(cid):
    """Report for one GolfDB reference swing, using its labelled pose."""
    from swing import data, metrics, plan, scoring
    from swing.phases import detect_phases

    s = data.load(cid)
    px = s["px"]
    ev = detect_phases(px)
    sc = scoring.score(metrics.compute(px, ev))
    R = scoring.load_ranges()
    w = int(np.load(f"data/pose/{cid}.npz")["wh"][0])
    images = {}
    for ph, _, fk in PHASES:
        cap = cv2.VideoCapture(f"data/clips/{cid}.mp4")
        cap.set(cv2.CAP_PROP_POS_FRAMES, ev[fk])
        ok, f = cap.read()
        cap.release()
        p = data.mirror(px[ev[fk]][None], w)[0] if s["lefty"] else px[ev[fk]]
        images[ph] = draw_skeleton(f, p)
    player = next(
        (l.split(",")[1].strip().title() for l in open("data/manifest.csv") if l.startswith(f"{cid},")), ""
    )
    sub = (
        f"GolfDB #{cid} · {player}{' · left-handed (mirrored)' if s['lefty'] else ''} · driver, down-the-line"
    )
    return render("Swing report", sub, sc, R, images, plan=plan.build_plan(sc))


if __name__ == "__main__":
    cid = int(sys.argv[1])
    out = sys.argv[2] if len(sys.argv) > 2 else f"reports/{cid}.html"
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    open(out, "w").write(golfdb_report(cid))
    print("wrote", out)
