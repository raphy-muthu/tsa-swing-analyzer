// Drills tab: Library -> Fault page -> Drill detail.
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { go } from "../App.jsx";
import {
  Back,
  Badge,
  Chev,
  ErrorCard,
  Gear,
  Pair,
  Screen,
  SkeletonList,
  Stats,
  Tags,
  Thumb,
  plural,
  useLoad,
} from "../kit.jsx";
import Photo from "../photo.jsx";
import { Icon } from "../icons.jsx";
import { Mascot } from "../Mascot.jsx";

const LEVELS = ["Hold", "Slow", "70%", "Full"];
const worstOf = (f) => Math.max(0, ...f.metrics.map((m) => m.rank_urgency ?? m.urgency ?? 0));
const topMetric = (f) =>
  [...f.metrics].sort((a, b) => (b.rank_urgency ?? b.urgency ?? 0) - (a.rank_urgency ?? a.urgency ?? 0))[0];
const drillCount = (f) => new Set(f.rungs.flatMap((r) => r.drills.map((d) => d.id))).size;
const startRung = (f) => f.start_rung || (worstOf(f) >= 7 ? 1 : 2);

/** The Drills tab: all faults, or one fault's page. metric: the measurement to show first. */
export default function Drills({ family, metric }) {
  const r = useLoad(() => api.drills(), []);
  if (r.error)
    return (
      <Screen rise={false}>
        <h1 className="d-title">Drills</h1>
        <ErrorCard error={r.error} onRetry={r.reload} />
      </Screen>
    );
  if (!r.data)
    return (
      <Screen rise={false}>
        <SkeletonList />
      </Screen>
    );
  const fam = family && r.data.families.find((f) => f.key === family);
  return fam ? (
    <Family key={fam.key} f={fam} metric={metric} session={r.data.session} />
  ) : (
    <Library families={r.data.families} />
  );
}

// ---------------------------------------------------------------- Library
function Library({ families }) {
  const sorted = [...families].sort((a, b) => worstOf(b) - worstOf(a));
  const focus = worstOf(sorted[0] || { metrics: [] }) >= 4 ? sorted[0] : null;
  const rest = focus ? sorted.slice(1) : sorted;
  const m = focus && topMetric(focus);
  return (
    <Screen style={{ gap: 28 }}>
      <h1 className="d-title" style={{ letterSpacing: "-0.02em", lineHeight: 1.1 }}>
        Drills
      </h1>
      {focus && (
        <a
          href={`#/drills/${focus.key}`}
          className="d-card"
          style={{ display: "flex", gap: 16, padding: 10 }}
        >
          <span className="d-panel" style={{ flex: "none", width: 124, height: 148, borderRadius: 18 }}>
            {focus.rungs[0]?.drills[0]?.diagram && (
              <img src={focus.rungs[0].drills[0].diagram.right} alt="" style={{ height: 132, width: 110 }} />
            )}
          </span>
          <span
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 10,
              minWidth: 0,
              paddingRight: 6,
            }}
          >
            <span className="d-eyebrow flag" style={{ letterSpacing: ".06em" }}>
              YOUR FOCUS
            </span>
            <span className="d-section g2">
              <b className="d-h24">{m.short || focus.label}</b>
              <span className="d-fine">{m.short ? focus.label : m.label}</span>
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Badge n={worstOf(focus)} size={34} />
              <span className="d-sub">{plural(drillCount(focus), "drill")}</span>
            </span>
          </span>
        </a>
      )}
      <section className="d-section" style={{ gap: 12 }}>
        <h2 className="d-eyebrow">{focus ? "ALL FAULTS" : "FAULTS"}</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          {rest.map((f) => {
            const d = f.rungs[0]?.drills[0];
            const w = worstOf(f);
            return (
              <a
                key={f.key}
                href={`#/drills/${f.key}`}
                className="d-card"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  padding: "8px 8px 12px",
                  borderRadius: 22,
                }}
              >
                <span className="d-panel" style={{ height: 116, borderRadius: 16 }}>
                  {d?.diagram && <img src={d.diagram.right} alt="" style={{ height: 104, width: 104 }} />}
                </span>
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "0 4px",
                  }}
                >
                  <b style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.2 }}>{f.label}</b>
                  {w > 0 && <Badge n={w} size={30} />}
                </span>
              </a>
            );
          })}
        </div>
      </section>
      <a className="d-card d-row" href="#/tempo" style={{ minHeight: 72, padding: "0 16px 0 20px" }}>
        <Mascot pose="stopwatch" size={44} />
        <span className="txt">
          <b>Tempo tones</b>
          <span>Swing to three beats: back, top, hit</span>
        </span>
        <Chev />
      </a>
    </Screen>
  );
}

// ---------------------------------------------------------------- Fault page
function Family({ f, metric, session }) {
  const initial = f.metrics.find((m) => m.key === metric) || topMetric(f);
  const [sel, setSel] = useState(initial.key);
  const [others, setOthers] = useState(false);
  const [bucket, setBucket] = useState(70);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const shown = f.metrics.find((m) => m.key === sel) || initial;
  const rungs = shown.rungs || f.rungs;
  const start = startRung(f);
  const practice = () => {
    setBusy(true);
    setErr(null);
    api
      .rangePractice(f.key, sel, bucket)
      .then(() => go("range"))
      .catch((e) => {
        setErr(e);
        setBusy(false);
      });
  };
  const row = (d, level, on) => (
    <a key={d.id + level} href={`#/drill/${d.id}`} className="d-drow">
      <Thumb d={d} />
      <span className="txt">
        <b>{d.name}</b>
        <span>
          <b style={{ fontSize: 15, fontWeight: 800, color: on ? "var(--flag)" : "var(--mute)" }}>{level}</b>{" "}
          · {d.cue}
        </span>
      </span>
      <Chev />
    </a>
  );
  return (
    <>
      <Screen
        className="top56"
        pinned={
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span className="d-sub">Bucket</span>
              <div
                role="radiogroup"
                aria-label="Bucket size"
                style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}
              >
                {[35, 70, 100].map((n) => (
                  <button
                    key={n}
                    role="radio"
                    aria-checked={bucket === n}
                    onClick={() => setBucket(n)}
                    style={{
                      height: 40,
                      borderRadius: 999,
                      border: 0,
                      cursor: "pointer",
                      background: bucket === n ? "var(--ink)" : "transparent",
                      color: bucket === n ? "var(--bg)" : "var(--ink)",
                      boxShadow: "inset 0 0 0 1.5px var(--line)",
                      fontSize: 17,
                      fontWeight: 800,
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <button className="d-btn" disabled={busy} onClick={practice}>
              {busy ? "Building…" : `Practice this · ${bucket} balls`}
            </button>
          </>
        }
      >
        <div style={{ marginBottom: -12 }}>
          <Back href="#/drills" label="Drills" />
        </div>
        <div className="d-section" style={{ gap: 12 }}>
          <div className="d-head">
            <h1 className="d-title">{shown.short || f.label}</h1>
            <span className="d-sub">{shown.short ? shown.label : f.tpi || ""}</span>
          </div>
          <Tags items={shown.causes} />
        </div>
        {session && (
          <Photo
            key={sel}
            session={session}
            metric={sel}
            link={`#/analysis/${encodeURIComponent(session)}?metric=${sel}&view=video`}
          />
        )}
        {shown.style_note && <p className="d-fine">{shown.style_note}</p>}
        <section className="d-section">
          <h2 className="d-eyebrow">MEASURED</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {f.metrics.map((m) => {
              const on = m.key === sel;
              return (
                <button
                  key={m.key}
                  aria-pressed={on}
                  onClick={() => setSel(m.key)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    minHeight: 48,
                    padding: "0 8px 0 16px",
                    borderRadius: 999,
                    border: 0,
                    background: "var(--raise2)",
                    color: "inherit",
                    boxShadow: on ? "inset 0 0 0 2px var(--ink)" : "none",
                    fontSize: 15,
                    fontWeight: on ? 800 : 500,
                    cursor: "pointer",
                  }}
                >
                  {m.label}
                  {m.urgency != null && <Badge n={m.rank_urgency ?? m.urgency} size={30} />}
                </button>
              );
            })}
          </div>
        </section>
        <section className="d-section g14">
          <h2 className="d-eyebrow">YOUR LADDER</h2>
          <ol
            aria-label={`Start at ${LEVELS[start - 1]}`}
            style={{
              position: "relative",
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            }}
          >
            <i
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "12.5%",
                right: "12.5%",
                top: 12,
                height: 2,
                background: "var(--line)",
              }}
            />
            {LEVELS.map((l, i) => {
              const on = i + 1 === start;
              return (
                <li
                  key={l}
                  style={{
                    position: "relative",
                    zIndex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <i
                    style={
                      on
                        ? {
                            width: 26,
                            height: 26,
                            borderRadius: 999,
                            background: "var(--flag)",
                            boxShadow: "0 0 0 5px oklch(0.6 0.15 62 / 0.18)",
                          }
                        : {
                            width: 26,
                            height: 26,
                            borderRadius: 999,
                            background: "var(--bg)",
                            boxShadow: "inset 0 0 0 2.5px var(--faint)",
                          }
                    }
                  />
                  {on ? (
                    <b style={{ fontSize: 15, fontWeight: 800 }}>{l}</b>
                  ) : (
                    <span style={{ fontSize: 15, color: "var(--mute)" }}>{l}</span>
                  )}
                  {on && (
                    <span style={{ fontSize: 13, fontWeight: 800, color: "var(--flag)" }}>Start here</span>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="d-drows">
            {rungs.map((r) => r.drills[0] && row(r.drills[0], r.name, r.rung === start))}
          </div>
          {f.others?.length > 0 && (
            <>
              <button
                aria-expanded={others}
                onClick={() => setOthers(!others)}
                className="d-card"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  minHeight: 56,
                  padding: "0 16px 0 20px",
                  borderRadius: 20,
                  border: 0,
                  color: "inherit",
                  fontSize: 17,
                  cursor: "pointer",
                }}
              >
                Other drills for this fault
                <Icon
                  name="chevron"
                  className="d-chev"
                  viewBox="0 0 10 16"
                  aria-hidden="true"
                  style={{ transform: others ? "rotate(90deg)" : "none", transition: "transform .2s ease" }}
                />
              </button>
              {others &&
                f.others.map((o, i) => (
                  <div key={i} className="d-section g8">
                    <p className="d-fine">
                      If{" "}
                      {o.for
                        .map((x) => x.title.replace(/\.$/, "").replace(/^\w/, (c) => c.toLowerCase()))
                        .join(", or ")}
                      :
                    </p>
                    <div className="d-drows">
                      {o.rungs.flatMap((r) => r.drills.map((d) => row(d, r.name, false)))}
                    </div>
                  </div>
                ))}
            </>
          )}
        </section>
        {err && <ErrorCard error={err} />}
      </Screen>
    </>
  );
}

// ---------------------------------------------------------------- Drill detail
/** One drill (#/drill/<id>): its pictures, steps and swing thought. */
export function DrillDetail({ id }) {
  const r = useLoad(() => Promise.all([api.drill(id), api.drills().catch(() => null)]), [id]);
  const [d, lib] = r.data || [];
  useEffect(() => {
    if (d) api.drillSeen(id).catch(() => {});
  }, [d]);
  const head = (
    <div style={{ marginBottom: -12 }}>
      <Back label="Back" />
    </div>
  );
  if (r.error)
    return (
      <Screen className="top56" rise={false}>
        {head}
        <ErrorCard error={r.error} onRetry={r.reload} />
      </Screen>
    );
  if (!d)
    return (
      <Screen className="top56" rise={false}>
        {head}
        <SkeletonList />
      </Screen>
    );
  const u = d.used_in?.[0];
  const fam = u && lib?.families.find((f) => f.key === u.family);
  const metric = fam ? topMetric(fam).key : null;
  const m = /^(\d+)\s+(.+)$/.exec(d.dose || "");
  const stats = [
    u && [u.level, "level"],
    m ? [m[1], m[2]] : d.dose && [d.dose, "dose"],
    d.minutes && [d.minutes, plural(d.minutes, "minute").replace(/^\d+ /, "")],
  ].filter(Boolean);
  const steps = d.short_steps || d.steps || [];
  return (
    <Screen
      className="top56"
      pinned={
        <a className="d-btn" href={`#/do/${encodeURIComponent(id)}`}>
          Try it now{d.dose ? ` · ${d.dose}` : ""}
        </a>
      }
    >
      {head}
      {d.diagram && <Pair d={d} />}
      <div className="d-section g14">
        <h1 className="d-title">{d.name}</h1>
        {stats.length > 0 && <Stats small items={stats} />}
      </div>
      <Gear gear={d.gear?.filter((g) => g !== "phone")} />
      {d.cue && (
        <section className="d-section" style={{ gap: 6 }}>
          <span className="d-eyebrow">YOUR SWING THOUGHT</span>
          <p
            style={{ margin: 0, fontSize: 34, fontWeight: 800, letterSpacing: "-0.025em", lineHeight: 1.08 }}
          >
            “{d.cue}”
          </p>
        </section>
      )}
      {steps.length > 0 && (
        <section className="d-section g8">
          <h2 className="d-eyebrow">DO IT</h2>
          <ol
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "grid",
              gridTemplateColumns: d.short_steps ? "repeat(3, minmax(0, 1fr))" : "1fr",
              gap: 8,
            }}
          >
            {steps.map((t, i) => (
              <li
                key={i}
                className="d-card"
                style={{
                  minHeight: 92,
                  borderRadius: 18,
                  padding: 12,
                  display: "flex",
                  flexDirection: d.short_steps ? "column" : "row",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 24, fontWeight: 800, color: "var(--mute)" }}>{i + 1}</span>
                <b
                  style={{
                    fontSize: 17,
                    fontWeight: d.short_steps ? 800 : 500,
                    lineHeight: 1.2,
                    flex: d.short_steps ? "none" : 1,
                  }}
                >
                  {t}
                </b>
              </li>
            ))}
          </ol>
        </section>
      )}
      {d.check === "live" && metric && (
        <a className="d-btn outline" href={`#/live?metric=${metric}`}>
          <Icon name="camera" aria-hidden="true" />
          Check it with the camera
        </a>
      )}
    </Screen>
  );
}
