"""Plot hand height + speed for a few swings with GolfDB's labels as vertical lines."""
import sys
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from swing import data, signals

ids = [int(a) for a in sys.argv[1:]] or [1, 3, 681, 1399]
fig, axes = plt.subplots(len(ids), 1, figsize=(10, 2.6 * len(ids)))
for ax, cid in zip(axes, ids):
    s = data.load(cid); sig = signals.hand_signals(s["px"])
    ax.plot(sig["height"], label="hand height (torso lengths)")
    ax2 = ax.twinx(); ax2.plot(sig["speed"], color="tab:orange", alpha=.7, label="hand speed")
    for n, c in [("address", "g"), ("top", "r"), ("impact", "k"), ("finish", "m")]:
        ax.axvline(s["events"][n], color=c, ls="--"); ax.text(s["events"][n], ax.get_ylim()[1], n, color=c, fontsize=8)
    ax.set_title(f"swing {cid}{' (lefty, mirrored)' if s['lefty'] else ''}", fontsize=9)
fig.tight_layout(); fig.savefig("check/signals.png", dpi=80); print("saved")
