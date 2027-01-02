// Swing check result: did the check swing fix the focus? Shows the before/after and what happens next.
import { useEffect, useState } from "react";
import { api } from "../../api.js";
import { Badge, bandWord, plural } from "../../kit.jsx";
import Photo from "../../photo.jsx";
import { Icon } from "../../icons.jsx";
import { rangeTheme } from "./shared.js";
import { Mascot } from "../../Mascot.jsx";

export const notYetLine = (line, c) =>
  c.urgency < c.start_urgency || !line ? line : line.replace(/,? but .*$/, ".");

/** A score that counts from the old number to the new one. */
export function NowBadge({ from, to }) {
  const [n, setN] = useState(from);
  useEffect(() => {
    setN(from);
    const seq = [];
    for (let x = from - 1; x >= to; x--) seq.push(x);
    for (let x = from + 1; x <= to; x++) seq.push(x);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setN(to);
      return undefined;
    }
    const ts = seq.map((x, i) => setTimeout(() => setN(x), 600 + i * 240));
    return () => ts.forEach(clearTimeout);
  }, [from, to]);
  const band = n >= 7 ? "bad" : n >= 4 ? "warn" : "good";
  const col = `var(--${band})`,
    r = band === "good" ? 24 : 12,
    landed = n === to;
  return (
    <span style={{ position: "relative", width: 48, height: 48, flex: "none" }}>
      {landed && (
        <i
          className="chk-ring"
          aria-hidden="true"
          style={{ position: "absolute", inset: 0, borderRadius: r, boxShadow: `inset 0 0 0 3px ${col}` }}
        />
      )}
      <span
        className={`d-now ${landed ? "chk-land" : ""}`}
        role="img"
        aria-label={`Now: ${to}, ${bandWord(to).toLowerCase()}`}
        style={{ borderRadius: r, boxShadow: `inset 0 0 0 3px ${col}`, color: col }}
      >
        {n}
        <i
          aria-hidden="true"
          style={{ boxShadow: `inset 0 0 0 2.5px ${col}`, opacity: band === "bad" ? 1 : 0 }}
        />
      </span>
    </span>
  );
}

/** The swing check's result. res: the check; index: its block; onNext: goes on with the session. */
export function Result({ s, res, index, onNext }) {
  const c = res.check,
    f = s.plan.focus;
  const passed = c.passed;
  const blocks = s.plan.blocks,
    count = blocks.length;
  const next = blocks[index + 1];
  const lines = f.check_lines || ["", ""];
  const night = rangeTheme() === "night";
  const [busy, setBusy] = useState(false);
  const img = c.visual?.images?.impact || c.visual?.image;
  return (
    <div className={`d-range ${night ? "night" : ""}`}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 44 }}>
        <span style={{ fontSize: 17, fontWeight: 800 }}>Swing check</span>
        <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>
          {index + 1} of {count}
        </span>
      </div>
      <div
        className="d-segs"
        aria-hidden="true"
        style={{ marginTop: 10, gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      >
        {blocks.map((_, i) => (
          <i key={i} className={i <= index ? "on" : ""} />
        ))}
      </div>
      <div className="chk-rise d-section" style={{ marginTop: 20, gap: 6 }}>
        {passed && <Mascot pose="celebrate" size={88} bounce style={{ alignSelf: "flex-start" }} />}
        <h1 className="d-title44" style={{ lineHeight: 1 }}>
          {passed ? "Goal reached." : "Not yet."}
        </h1>
        <p className="d-body" style={{ lineHeight: 1.3 }}>
          {passed ? lines[0] : notYetLine(lines[1], c)}
        </p>
      </div>
      <CheckFrame name={s.name} visual={c.visual} img={img} metric={f.metric} />
      <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "none" }}>
          <Badge
            n={c.start_urgency}
            size={48}
            ring={3}
            label={`Before: ${c.start_urgency}, ${bandWord(c.start_urgency).toLowerCase()}`}
          />
          <Icon
            name="arrow"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          />
          <NowBadge from={c.start_urgency} to={c.urgency} />
        </div>
        <div className="d-section" style={{ gap: 0, minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>{f.label}</span>
          <b style={{ fontSize: 17, fontWeight: 800 }}>
            {bandWord(c.start_urgency)} → {bandWord(c.urgency)}
          </b>
        </div>
      </div>
      <div style={{ flex: 1 }} />
      <p style={{ margin: "0 0 12px", textAlign: "center", fontSize: 15, color: "var(--mute)" }}>
        {next
          ? `Next: ${next.title}${next.balls ? `, ${plural(next.balls, "ball")}` : ""}`
          : "Last block done"}
      </p>
      <button
        className="d-btn big"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          onNext().catch(() => setBusy(false));
        }}
      >
        {passed || !next ? "Keep going" : "Back to feel work"}
      </button>
    </div>
  );
}

/**
 * The check swing's impact frame, whole (contain), 380 tall. Uses the check's own pose data when the
 * engine sent it, else the plain photo.
 */
export function CheckFrame({ name, visual, img, metric }) {
  if (visual?.keypoints) {
    return (
      <div style={{ marginTop: 18 }}>
        <Photo session={name} data={{ name, ...visual }} metric={metric} toggles={false} maxH={380} />
      </div>
    );
  }
  if (!img)
    return <div style={{ marginTop: 18, height: 380, borderRadius: 24, background: "#000", flex: "none" }} />;
  return (
    <img
      src={api.image(name, img)}
      alt="Your swing check at impact"
      style={{
        display: "block",
        margin: "18px auto 0",
        maxWidth: "100%",
        maxHeight: 380,
        borderRadius: 24,
        flex: "none",
      }}
    />
  );
}
