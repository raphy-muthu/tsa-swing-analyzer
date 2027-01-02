// Range start: choose how to begin (film now, live camera, or earlier swings) and the bucket size.
import { useEffect, useRef, useState } from "react";
import { api } from "../../api.js";
import { ClubPicker } from "../../ClubPicker.jsx";
import { ErrorCard, Screen, shortDate } from "../../kit.jsx";
import { Icon } from "../../icons.jsx";
import SwingCam from "../SwingCam.jsx";
import { CoachPick } from "./CoachPick.jsx";
import { RetestNote } from "./Retest.jsx";

/** The start screen. onStarted(name, url) when a session exists; earlierFirst: picks earlier swings. */
export function Start({ tabBar, onStarted, earlierFirst }) {
  const [src, setSrc] = useState(earlierFirst ? "earlier" : "film");
  const [bucket, setBucket] = useState(70);
  const [custom, setCustom] = useState(50);
  const [club, setClub] = useState("driver"); // what the swings are hit with: the pros all hit driver
  const [earlier, setEarlier] = useState(null);
  const [pct, setPct] = useState(null);
  const [error, setError] = useState(null);
  const [live, setLive] = useState(null); // live camera: { clips: [File], error } while open
  const [prog, setProg] = useState(null); // what to retest, and an assignment from a coach
  const [useCoach, setUseCoach] = useState(true);
  const pick = useRef(null);
  useEffect(() => {
    api
      .swings()
      .then((d) => {
        const s0 = d.swings.find((w) => !w.reused)?.session || d.swings[0]?.session;
        setEarlier(s0 ? d.swings.filter((w) => w.session === s0).slice(0, 2) : []);
      })
      .catch(() => setEarlier([]));
    api
      .progress()
      .then((p) => {
        setProg(p);
        if (p.retest) setClub(p.retest.club);
      })
      .catch(() => {}); // the session works without it
  }, []);
  const coach = prog?.coach && useCoach;
  const balls = bucket === "other" ? custom : bucket;

  const upload = async (files) => {
    if (!files.length) return;
    setError(null);
    const f = new FormData();
    files.slice(0, 2).forEach((c) => f.append("clips", c));
    f.append("bucket", String(balls));
    f.append("club", club);
    if (coach) f.append("coach", "1");
    setPct(0);
    try {
      const r = await api.upload(f, setPct, "/api/range");
      onStarted(r.name, URL.createObjectURL(files[0]));
    } catch (e) {
      setError(e);
      setPct(null);
      if (live) setLive({ clips: [], error: e.message || String(e) });
    }
  };
  // Live camera: it records each swing on its own. Two swings -> build; after one, "Use 1 swing".
  const liveClip = (clip) => {
    const n = (live?.clips.length || 0) + 1;
    const ext = (clip.name.match(/\.\w+$/) || [".mp4"])[0];
    const clips = [...(live?.clips || []), new File([clip], `swing${n}${ext}`, { type: clip.type })];
    setLive({ clips, error: null });
    if (clips.length >= 2) upload(clips);
  };
  const build = async () => {
    if (src === "film") return pick.current.click();
    if (src === "live") {
      setError(null);
      return setLive({ clips: [], error: null });
    }
    setError(null);
    try {
      const r = await api.rangeFromSwings(
        earlier.map((w) => ({ session: w.session, clip: w.clip })),
        balls,
        !!coach,
      );
      onStarted(r.name, null);
    } catch (e) {
      setError(e);
    }
  };
  const tick = (on) => (
    <span style={{ opacity: on ? 1 : 0 }} aria-hidden="true">
      <Icon
        name="check"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </span>
  );
  const ring = (on) => ({ boxShadow: on ? "inset 0 0 0 2px var(--ink)" : "inset 0 0 0 1px var(--edge)" });
  const hasEarlier = earlier?.length > 0;

  if (live) {
    const got = live.clips.length;
    const sending = pct != null;
    return (
      <SwingCam
        label="Your swings"
        step={sending ? "" : `Swing ${got + 1} of 2`}
        again
        state={sending ? "saved" : null}
        error={live.error}
        hint={sending ? `Uploading ${Math.round(pct * 100)}%` : ""}
        extra={
          got === 1 && !sending ? (
            <button
              className="manual"
              style={{ background: "#fff", color: "#000" }}
              onClick={() => upload(live.clips)}
            >
              Use 1 swing
            </button>
          ) : null
        }
        onClip={liveClip}
        onClose={() => {
          setLive(null);
          setPct(null);
        }}
      />
    );
  }

  return (
    <>
      <Screen style={{ gap: 28 }}>
        <h1 className="d-title" style={{ letterSpacing: "-0.02em", lineHeight: 1.1 }}>
          Range
        </h1>
        {prog?.coach && (
          <CoachPick
            a={prog.coach}
            on={useCoach}
            onChange={setUseCoach}
            onRemove={() => api.setCoach({}).then(() => setProg({ ...prog, coach: null }))}
          />
        )}
        {src !== "earlier" && !coach && <RetestNote due={prog?.retest} club={club} />}
        <div className="d-section" role="radiogroup" aria-label="Which swings">
          <h2 className="d-eyebrow">SWINGS</h2>
          <input
            ref={pick}
            type="file"
            accept="video/*"
            multiple
            hidden
            onChange={(e) => upload([...e.target.files])}
          />
          <button
            data-tour="film"
            role="radio"
            aria-checked={src === "film"}
            onClick={() => setSrc("film")}
            className="d-steprow"
            style={{
              minHeight: 96,
              border: 0,
              color: "inherit",
              textAlign: "left",
              cursor: "pointer",
              ...ring(src === "film"),
            }}
          >
            <span className="d-ico" style={{ width: 64, height: 64, borderRadius: 18 }} aria-hidden="true">
              <Icon name="camera" style={{ width: 30, height: 30 }} />
            </span>
            <span className="d-section g2" style={{ flex: 1 }}>
              <b>Film 1 or 2 swings</b>
              <span className="d-sub">Now, at the range</span>
            </span>
            {tick(src === "film")}
          </button>
          <button
            role="radio"
            aria-checked={src === "live"}
            onClick={() => setSrc("live")}
            className="d-steprow"
            style={{
              minHeight: 72,
              border: 0,
              color: "inherit",
              textAlign: "left",
              cursor: "pointer",
              ...ring(src === "live"),
            }}
          >
            <span
              className="d-ico"
              style={{ width: 48, height: 48, margin: "0 8px", borderRadius: 14 }}
              aria-hidden="true"
            >
              <Icon name="live" style={{ width: 26, height: 26 }} />
            </span>
            <span className="d-section g2" style={{ flex: 1 }}>
              <b style={{ fontWeight: 500 }}>Swing at the camera</b>
              <span className="d-sub">Records when you swing</span>
            </span>
            {tick(src === "live")}
          </button>
          <button
            role="radio"
            aria-checked={src === "earlier"}
            disabled={!hasEarlier}
            onClick={() => setSrc("earlier")}
            className="d-steprow"
            style={{
              minHeight: 72,
              border: 0,
              color: "inherit",
              textAlign: "left",
              cursor: "pointer",
              opacity: earlier && !hasEarlier ? 0.5 : 1,
              ...ring(src === "earlier"),
            }}
          >
            <span
              className="d-ico"
              style={{ width: 48, height: 48, margin: "0 8px", borderRadius: 14 }}
              aria-hidden="true"
            >
              <Icon name="history" style={{ width: 26, height: 26 }} />
            </span>
            <span className="d-section g2" style={{ flex: 1 }}>
              <b style={{ fontWeight: 500 }}>Use earlier swings</b>
              <span className="d-sub">
                {hasEarlier ? `From ${shortDate(earlier[0].session)}` : "None yet"}
              </span>
            </span>
            {tick(src === "earlier")}
          </button>
        </div>
        {src !== "earlier" && <ClubPicker club={club} onChange={setClub} />}
        <section className="d-section">
          <h2 className="d-eyebrow">BUCKET</h2>
          <div
            role="radiogroup"
            aria-label="Bucket size"
            style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}
          >
            {[
              [35, "Small"],
              [70, "Medium"],
              [100, "Large"],
              ["other", "Other"],
            ].map(([n, l]) => {
              const on = bucket === n;
              return (
                <button
                  key={l}
                  role="radio"
                  aria-checked={on}
                  onClick={() => setBucket(n)}
                  style={{
                    height: 96,
                    borderRadius: 22,
                    border: 0,
                    background: on ? "var(--ink)" : "var(--card)",
                    color: on ? "var(--bg)" : "var(--ink)",
                    boxShadow: "inset 0 0 0 1px var(--edge)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 4,
                    cursor: "pointer",
                  }}
                >
                  <span style={{ fontSize: n === "other" && !on ? 24 : 34, fontWeight: 800, lineHeight: 1 }}>
                    {n === "other" ? (on ? custom : "···") : n}
                  </span>
                  <span style={{ fontSize: 15, opacity: 0.75 }}>{l}</span>
                </button>
              );
            })}
          </div>
          {bucket === "other" && (
            <div
              className="d-card"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                minHeight: 72,
                padding: "0 12px",
                borderRadius: 22,
                boxShadow: "inset 0 0 0 2px var(--ink)",
              }}
            >
              <button
                className="d-round"
                style={{ background: "var(--raise2)", boxShadow: "none" }}
                onClick={() => setCustom(Math.max(10, custom - 5))}
                aria-label="5 fewer balls"
              >
                <Icon name="minus" width="20" height="20" strokeWidth="2.6" />
              </button>
              <span
                role="status"
                aria-live="polite"
                style={{ display: "flex", alignItems: "baseline", gap: 6 }}
              >
                <b style={{ fontSize: 34, fontWeight: 800, lineHeight: 1 }}>{custom}</b>
                <span className="d-sub">balls</span>
              </span>
              <button
                className="d-round"
                style={{ background: "var(--raise2)", boxShadow: "none" }}
                onClick={() => setCustom(Math.min(200, custom + 5))}
                aria-label="5 more balls"
              >
                <Icon name="plus" width="20" height="20" strokeWidth="2.6" />
              </button>
            </div>
          )}
        </section>
        {error && <ErrorCard error={error} />}
        {pct != null ? (
          <div
            className="d-btn"
            role="progressbar"
            aria-valuenow={Math.round(pct * 100)}
            aria-valuemin="0"
            aria-valuemax="100"
            style={{
              position: "relative",
              overflow: "hidden",
              background: "var(--raise2)",
              color: "var(--ink)",
            }}
          >
            <i
              style={{
                position: "absolute",
                inset: 0,
                width: `${pct * 100}%`,
                background: "var(--ink)",
                opacity: 0.18,
              }}
            />
            <span style={{ position: "relative", color: "var(--ink)" }}>
              Uploading {Math.round(pct * 100)}%
            </span>
          </div>
        ) : (
          <button className="d-btn" onClick={build} disabled={src === "earlier" && !hasEarlier}>
            Build my session
          </button>
        )}
      </Screen>
      {tabBar}
    </>
  );
}
