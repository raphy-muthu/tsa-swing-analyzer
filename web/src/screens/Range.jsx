import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import {
  Badge,
  Dots,
  ErrorCard,
  Gear,
  ICONS,
  PagerTrack,
  Pair,
  Screen,
  SkeletonList,
  Stats,
  Tags,
  Thumb,
  bandWord,
  plural,
  shortDate,
  twoLines,
  useFit,
  usePager,
} from "../kit.jsx";
import Photo from "../photo.jsx";
import SwingCam from "./SwingCam.jsx";
import { Icon } from "../icons.jsx";

// Range tab: Start -> Reading your swings -> Session plan -> per block: Learn (first time) -> Do ->
// Feel sheet -> next block. The swing check block opens the camera, then the result. State lives on
// the server, so a session survives the phone locking.

const KIND_GROUP = {
  warmup: "WARM UP",
  hold: "DRILLS",
  drill: "DRILLS",
  feel: "DRILLS",
  check: "SWING CHECK",
  random: "PLAY",
  game: "PLAY",
  routine: "PLAY",
};
const minutes = (balls) => Math.max(1, Math.round(balls * 0.65));
// Real length from first block opened to finish. Falls back to the estimate when there's no start
// time (sessions from before it was recorded) or the session was left open far longer than planned.
const realMinutes = (s, balls) => {
  const est = minutes(balls);
  const real =
    s.started && s.finished ? Math.round((new Date(s.finished) - new Date(s.started)) / 60000) : NaN;
  return real >= 1 && real <= Math.max(3 * est, est + 60) ? real : est;
};
const dose = (b, d) => (b?.balls ? plural(b.balls, "ball") : d?.dose || "");
const rangeTheme = () => {
  try {
    return localStorage.getItem("rangeMode") === "night" ? "night" : "day";
  } catch {
    return "day";
  }
};

export default function Range({ tabBar }) {
  const [cur, setCur] = useState(undefined);
  const [error, setError] = useState(null);
  const [local, setLocal] = useState(null); // object URL of the clip just filmed (Reading screen)
  const load = () => {
    setError(null);
    api
      .rangeCurrent()
      .then((r) => setCur(r.current && !r.finished ? r.current : null))
      .catch(setError);
  };
  useEffect(load, []);
  if (error)
    return (
      <>
        <Screen rise={false}>
          <h1 className="d-title">Range</h1>
          <ErrorCard error={error} onRetry={load} />
        </Screen>
        {tabBar}
      </>
    );
  if (cur === undefined)
    return (
      <>
        <Screen rise={false}>
          <SkeletonList />
        </Screen>
        {tabBar}
      </>
    );
  if (!cur)
    return (
      <Start
        tabBar={tabBar}
        onStarted={(name, url) => {
          setLocal(url);
          setCur(name);
        }}
      />
    );
  return (
    <Session
      name={cur}
      local={local}
      tabBar={tabBar}
      onNew={() => {
        setLocal(null);
        setCur(null);
      }}
    />
  );
}

// ---------------------------------------------------------------- Range start
function Start({ tabBar, onStarted, earlierFirst }) {
  const [src, setSrc] = useState(earlierFirst ? "earlier" : "film");
  const [bucket, setBucket] = useState(70);
  const [custom, setCustom] = useState(50);
  const [earlier, setEarlier] = useState(null);
  const [pct, setPct] = useState(null);
  const [error, setError] = useState(null);
  const [live, setLive] = useState(null); // live camera: { clips: [File], error } while open
  const pick = useRef(null);
  useEffect(() => {
    api
      .swings()
      .then((d) => {
        const s0 = d.swings.find((w) => !w.reused)?.session || d.swings[0]?.session;
        setEarlier(s0 ? d.swings.filter((w) => w.session === s0).slice(0, 2) : []);
      })
      .catch(() => setEarlier([]));
  }, []);
  const balls = bucket === "other" ? custom : bucket;

  const upload = async (files) => {
    if (!files.length) return;
    setError(null);
    const f = new FormData();
    files.slice(0, 2).forEach((c) => f.append("clips", c));
    f.append("bucket", String(balls));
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
        <section className="d-section" role="radiogroup" aria-label="Which swings">
          <h3 className="d-eyebrow">SWINGS</h3>
          <input
            ref={pick}
            type="file"
            accept="video/*"
            multiple
            hidden
            onChange={(e) => upload([...e.target.files])}
          />
          <button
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
        </section>
        <section className="d-section">
          <h3 className="d-eyebrow">BUCKET</h3>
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

// ---------------------------------------------------------------- the session state machine
function Session({ name, local, tabBar, onNew }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState("plan"); // plan | learn | do | cam | result | restart
  const [feel, setFeel] = useState(false);
  const [check, setCheck] = useState({ state: null, res: null, error: null });
  const reload = () =>
    api
      .range(name)
      .then((d) => {
        setS(d);
        return d;
      })
      .catch((e) => {
        setError(e);
        throw e;
      });

  useEffect(() => {
    let alive = true,
      t;
    const tick = () =>
      api
        .range(name)
        .then((d) => {
          if (!alive) return;
          setS(d);
          if (d.analyzing && !d.failed) t = setTimeout(tick, 1500);
        })
        .catch((e) => alive && setError(e));
    tick();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [name]);

  if (view === "restart")
    return <Start tabBar={tabBar} earlierFirst onStarted={() => window.location.reload()} />;
  if (error)
    return (
      <>
        <Screen rise={false}>
          <h1 className="d-title">Range</h1>
          <ErrorCard
            error={error}
            onRetry={() => {
              setError(null);
              reload();
            }}
          />
        </Screen>
        {tabBar}
      </>
    );
  if (!s)
    return (
      <>
        <Screen rise={false}>
          <SkeletonList />
        </Screen>
        {tabBar}
      </>
    );
  if (s.analyzing)
    return (
      <Reading s={s} local={local} tabBar={tabBar} onAgain={onNew} onEarlier={() => setView("restart")} />
    );
  if (s.finished) return <Summary s={s} />;

  const { plan, progress } = s;
  const current = progress.findIndex((p) => !p.done);
  const block = current >= 0 ? plan.blocks[current] : null;
  const drill = block?.steps?.[0];

  // Open a block the right way: the swing check -> camera; a new drill with pictures -> Learn; else Do.
  const open = (st, i) => {
    const b = st.plan.blocks[i];
    if (!b) return api.rangeFinish(name).then(setS);
    if (!st.started) api.rangeProgress(name, { block: i, start: true }).catch(() => {});
    if (b.kind === "check") {
      if (!st.plan.focus)
        return api
          .rangeProgress(name, { block: i, done: true })
          .then(reload)
          .then((d) =>
            open(
              d,
              d.progress.findIndex((p) => !p.done),
            ),
          );
      setCheck({ state: null, res: null, error: null });
      return setView("cam");
    }
    const d = b.steps?.[0];
    setView(d?.diagram && !new Set(st.seen_drills || []).has(d.id) ? "learn" : "do");
  };
  const finish = (feelN) =>
    api
      .rangeProgress(name, { block: current, done: true, ...(feelN != null ? { feel: feelN } : {}) })
      .then(reload)
      .then((d) => {
        setFeel(false);
        open(
          d,
          d.progress.findIndex((p) => !p.done),
        );
      });

  const sendCheck = async (clip) => {
    setCheck({ state: "saved", res: null, error: null });
    const fd = new FormData();
    fd.append("clip", clip);
    try {
      await api.upload(fd, () => {}, `/api/range/${encodeURIComponent(name)}/check`);
      const t0 = Date.now();
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        const d = await api.rangeCheckStatus(name);
        if (d.finished) {
          await reload();
          setCheck({ state: "done", res: d, error: null });
          setView("plan");
          return;
        }
        if (d.failed || Date.now() - t0 > 180000)
          throw new Error(
            "We couldn't read that swing. Keep your whole body and the club in frame, from setup to finish.",
          );
      }
    } catch (e) {
      setCheck({ state: null, res: null, error: e.message });
    }
  };

  if (view === "learn" && drill) {
    return (
      <Learn
        d={drill}
        focus={plan.focus}
        name={name}
        block={block}
        onSkip={() => {
          api.drillSeen(drill.id).catch(() => {});
          setS({ ...s, seen_drills: [...(s.seen_drills || []), drill.id] });
          setView("do");
        }}
      />
    );
  }
  if (view === "do" && block) {
    return (
      <div className="d-screen">
        <Do
          d={drill}
          block={block}
          index={current}
          count={plan.blocks.length}
          onClose={() => setView("plan")}
          onDone={() => setFeel(true)}
        />
        {feel && (
          <FeelSheet
            done={dose(block, drill) ? `${dose(block, drill)} done` : "Done"}
            next={plan.blocks[current + 1]}
            onClose={() => setFeel(false)}
            onNext={finish}
          />
        )}
      </div>
    );
  }
  if (view === "cam" && block) {
    return (
      <SwingCam
        label="Swing check"
        step={`${current + 1} of ${plan.blocks.length}`}
        state={check.state}
        error={check.error}
        hint={plan.focus ? `Measuring ${(plan.focus.label || "").toLowerCase()} only` : ""}
        onClip={sendCheck}
        onClose={() => setView("plan")}
      />
    );
  }
  // The swing check block stays open until "Keep going", so a result also shows after the app was closed.
  if (block?.kind === "check" && s.check && view !== "cam") {
    return <Result s={s} res={check.res || { check: s.check }} index={current} onNext={() => finish(null)} />;
  }
  return (
    <Plan
      s={s}
      current={current}
      tabBar={tabBar}
      onStart={() => open(s, current)}
      onEnd={() => api.rangeFinish(name).then(() => reload())}
    />
  );
}

// ---------------------------------------------------------------- Reading your swings (C)
const STEPS = ["Finding the swing", "Finding address", "Measuring your body", "Comparing with pros"];
function Reading({ s, local, tabBar, onAgain, onEarlier }) {
  const [k, setK] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setK((x) => (x >= 3 ? (clearInterval(t), x) : x + 1)), 1100);
    return () => clearInterval(t);
  }, []);
  if (s.failed) {
    return (
      <>
        <div className="d-scroll" style={{ justifyContent: "space-between" }}>
          <div
            style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 14 }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 56,
                height: 56,
                borderRadius: 14,
                boxShadow: "inset 0 0 0 3px var(--bad)",
                display: "grid",
                placeItems: "center",
                fontSize: 34,
                fontWeight: 800,
                color: "var(--bad)",
              }}
            >
              !
            </span>
            <h1 className="d-title" style={{ lineHeight: 1.08 }}>
              Couldn't read your swings
            </h1>
            <p className="d-body">
              Keep your whole body and the club in frame, from before you set up until after your finish.
            </p>
          </div>
          <div className="d-section" style={{ gap: 4 }}>
            <button className="d-btn" onClick={onAgain}>
              Film again
            </button>
            <button className="d-btn ghost" onClick={onEarlier}>
              Use earlier swings
            </button>
          </div>
        </div>
        {tabBar}
      </>
    );
  }
  const total = s.total || 0,
    done = Math.min(s.done || 0, total);
  const left = Math.max(10, (total ? total - done : 1) * 30 - k * 1);
  return (
    <>
      <div className="d-scroll">
        <div className="d-section" style={{ gap: 6 }}>
          {total > 0 && (
            <span className="d-sub">
              Swing {Math.min(done + 1, total)} of {total}
            </span>
          )}
          <h1 className="d-title">Reading your swings</h1>
        </div>
        <div
          style={{
            position: "relative",
            height: 240,
            borderRadius: 24,
            overflow: "hidden",
            background: "#000",
            flex: "none",
          }}
        >
          {local && (
            <video
              src={local}
              muted
              playsInline
              autoPlay
              loop
              aria-label="Your swing being read"
              style={{ display: "block", width: "100%", height: "100%", objectFit: "contain", opacity: 0.6 }}
            />
          )}
          <i
            className="an-scan"
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: "40%",
              height: 2,
              background: "#fff",
              boxShadow: "0 0 12px 2px #fff",
            }}
          />
        </div>
        <ol className="d-steps" aria-live="polite">
          {STEPS.slice(0, k + 1).map((l, i) => (
            <li
              key={l}
              className="st-in"
              style={{ fontWeight: i === k ? 800 : 500, color: i < k ? "var(--mute)" : "var(--ink)" }}
            >
              <span className="mk">
                {i < k ? (
                  <span className="ok st-pop">
                    <svg viewBox="0 0 24 24">
                      <path className="st-draw" d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                ) : (
                  <i className="spin an-spin" />
                )}
              </span>
              {l}
            </li>
          ))}
        </ol>
        <div style={{ flex: 1 }} />
        <section
          className="d-card d-section"
          style={{ padding: "16px 18px", borderRadius: 22, flex: "none" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <b style={{ fontSize: 17, fontWeight: 800 }}>Get ready</b>
            <span className="d-sub">About {left} s left</span>
          </div>
          <Gear gear={["club", "balls", "bag"]} label={null} />
        </section>
      </div>
      {tabBar}
    </>
  );
}

// ---------------------------------------------------------------- Session plan
function Plan({ s, current, tabBar, onStart, onEnd }) {
  const { plan, progress } = s;
  const f = plan.focus;
  const total = plan.blocks.reduce((a, b) => a + (b.balls || 0), 0);
  const gear = [
    ...new Set(
      ["club", "balls", ...plan.blocks.flatMap((b) => b.steps?.flatMap((d) => d.gear || []) || [])].filter(
        (g) => g !== "ball" && g !== "phone",
      ),
    ),
  ];
  const groups = [];
  plan.blocks.forEach((b, i) => {
    const g = KIND_GROUP[b.kind] || "PLAY";
    if (!groups.length || groups[groups.length - 1].g !== g) groups.push({ g, rows: [] });
    groups[groups.length - 1].rows.push([b, i]);
  });
  const row = (b, i) => {
    const d = b.steps?.[0];
    const isDone = progress[i]?.done;
    const icon =
      b.kind === "warmup"
        ? "tee"
        : b.kind === "check"
          ? "camera"
          : !d?.diagram
            ? b.kind === "game"
              ? "flag"
              : "target"
            : null;
    const title =
      b.kind === "check" ? "One swing, filmed" : b.title.replace(/, (Hold|Slow|70%|Full)( swings)?$/i, "");
    const sub =
      b.kind === "check"
        ? s.check
          ? s.check.passed
            ? "Passed"
            : "Not yet"
          : "Decides what comes next"
        : b.kind === "warmup"
          ? `${plural(b.balls, "ball")} · easy swings`
          : `${b.level ? `${b.level} · ` : ""}${dose(b, d)}`;
    return (
      <li key={b.id || i} className={`d-drow ${isDone ? "done" : ""}`}>
        <Thumb d={d} icon={icon} />
        <span className="txt">
          <b>{title}</b>
          <span>{sub}</span>
        </span>
        {i === current && <span className="d-pill">Up next</span>}
        {isDone && (
          <span aria-label="Done" style={{ marginLeft: "auto", color: "var(--good)" }}>
            {ICONS.check && (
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
            )}
          </span>
        )}
      </li>
    );
  };
  return (
    <>
      <Screen
        style={{ gap: 26 }}
        pinned={
          <button className="d-btn" onClick={onStart}>
            {current > 0 && current >= 0
              ? "Continue session"
              : current < 0
                ? "Finish session"
                : "Start session"}
          </button>
        }
      >
        <div className="d-section" style={{ gap: 6 }}>
          <h1 className="d-title">{f ? f.goal_short || f.pro_line || f.label : "Hit your targets"}</h1>
          {f?.warning && <p className="d-sub">{f.warning}</p>}
          {f ? (
            <div style={{ marginTop: 4 }}>
              <Tags label="Fixes" items={f.causes} />
            </div>
          ) : (
            <p className="d-body">Nothing to fix today. This bucket is targets with a full routine.</p>
          )}
        </div>
        <Stats
          items={[
            [minutes(total), "minutes"],
            [total, "balls"],
            [plan.blocks.length, "blocks"],
          ]}
        />
        <Gear gear={gear} />
        {groups.map(({ g, rows }) => (
          <section key={g + rows[0][1]} className="d-section g2">
            <h3 className="d-eyebrow" style={{ margin: "0 0 2px" }}>
              {g}
            </h3>
            <ol className="d-drows" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {rows.map(([b, i]) => row(b, i))}
            </ol>
          </section>
        ))}
        <button className="d-link" style={{ color: "var(--mute)" }} onClick={onEnd}>
          End session
        </button>
      </Screen>
      {tabBar}
    </>
  );
}

// ---------------------------------------------------------------- Learn (D)
function Learn({ d, focus, name, block, onSkip }) {
  const pages = [];
  if (focus) pages.push("Why");
  if (d.diagram) pages.push("What it looks like");
  pages.push("Do it");
  const pg = usePager(pages.length);
  const last = pg.page === pages.length - 1;
  const steps = d.short_steps || d.steps || [];
  return (
    <div className="d-paged" style={{ gap: 22 }} {...pg.handlers}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 48 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <b style={{ fontSize: 17, fontWeight: 800 }}>{d.name}</b>
          {block.level && (
            <span
              style={{
                padding: "3px 10px",
                borderRadius: 999,
                boxShadow: "inset 0 0 0 2px var(--ink)",
                fontSize: 13,
                fontWeight: 800,
                flex: "none",
              }}
            >
              {block.level}
            </span>
          )}
        </span>
        <button
          className="d-link"
          style={{ fontSize: 17, color: "var(--mute)", minHeight: 48 }}
          onClick={onSkip}
        >
          Skip
        </button>
      </div>
      <PagerTrack pager={pg}>
        {pages.map((p) => (
          <section key={p} className="d-page" style={{ gap: 22 }}>
            {p === "Why" && (
              <>
                <div className="d-section g8" style={{ marginBottom: -6 }}>
                  <h1 className="d-title">{focus.coach || focus.headline}</h1>
                  <Tags items={focus.causes} big />
                </div>
                <Photo
                  session={name}
                  metric={focus.metric}
                  toggles={false}
                  legend
                  maxH={Math.min(380, Math.round(window.innerHeight * 0.45))}
                />
              </>
            )}
            {p === "What it looks like" && (
              <>
                <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>
                  What it looks like
                </span>
                <Pair
                  d={d}
                  even
                  height="min(380px, 45dvh)"
                  img={[150, 340]}
                  img2={[150, 340]}
                  capClass="big"
                />
              </>
            )}
            {p === "Do it" && (
              <>
                <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>Do it</span>
                <Gear gear={d.gear?.filter((g) => g !== "phone")} label={null} big />
                <ol className="d-section" style={{ listStyle: "none", margin: 0, padding: 0 }}>
                  {steps.map((t, i) => (
                    <li
                      key={i}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 16,
                        minHeight: 76,
                        padding: "0 18px",
                        borderRadius: 22,
                        background: "var(--card)",
                      }}
                    >
                      <span
                        style={{
                          flex: "none",
                          width: 40,
                          height: 40,
                          borderRadius: 999,
                          background: "var(--ink)",
                          color: "var(--bg)",
                          display: "grid",
                          placeItems: "center",
                          fontSize: 24,
                          fontWeight: 800,
                        }}
                      >
                        {i + 1}
                      </span>
                      <b
                        style={{
                          fontSize: d.short_steps ? 24 : 17,
                          fontWeight: d.short_steps ? 800 : 500,
                          lineHeight: 1.2,
                        }}
                      >
                        {t}
                      </b>
                    </li>
                  ))}
                </ol>
                {d.cue && (
                  <div
                    className="d-section"
                    style={{
                      gap: 4,
                      padding: "16px 18px",
                      borderRadius: 22,
                      boxShadow: "inset 0 0 0 2px var(--ink)",
                    }}
                  >
                    <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>
                      Your swing thought
                    </span>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 34,
                        fontWeight: 800,
                        letterSpacing: "-0.025em",
                        lineHeight: 1.08,
                      }}
                    >
                      “{d.cue}”
                    </p>
                  </div>
                )}
              </>
            )}
          </section>
        ))}
      </PagerTrack>
      {pages.length > 1 && <Dots pager={pg} names={pages} />}
      {last ? (
        <button className="d-btn big" onClick={onSkip}>
          Start{dose(block, d) ? ` · ${dose(block, d)}` : ""}
        </button>
      ) : (
        <button className="d-btn big" onClick={() => pg.go(pg.page + 1)}>
          Next
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Do (range mode)
function useWakeLock() {
  useEffect(() => {
    let lock = null,
      alive = true;
    const get = () =>
      navigator.wakeLock
        ?.request("screen")
        .then((l) => {
          if (alive) lock = l;
          else l.release();
        })
        .catch(() => {});
    get();
    const vis = () => document.visibilityState === "visible" && get();
    document.addEventListener("visibilitychange", vis);
    return () => {
      alive = false;
      lock?.release?.();
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);
}

export function Do({ d, block, index, count, onClose, onDone, doneLabel = "Done, next block" }) {
  useWakeLock();
  const [theme, setTheme] = useState(rangeTheme);
  const [how, setHow] = useState(false);
  const lines = twoLines(d?.cue || block.goal || block.title);
  const [fitRef] = useFit([d?.cue, how, theme]);
  const night = theme === "night";
  const flip = () => {
    const t = night ? "day" : "night";
    setTheme(t);
    try {
      localStorage.setItem("rangeMode", t);
    } catch {
      /* fine */
    }
  };
  const pics = !!d?.diagram;
  const steps = d?.steps || [d?.setup, d?.move].filter(Boolean);
  return (
    <div className={`d-range ${night ? "night" : ""}`}>
      <div className="d-rhead">
        <div className="t">
          <span>
            {[index != null && `${index + 1} of ${count}`, block.level].filter(Boolean).join(" · ") ||
              "Drill"}
          </span>
          <b>{block.title}</b>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            className="d-round"
            onClick={flip}
            aria-label={night ? "Switch to light screen" : "Switch to dark screen"}
          >
            {night ? (
              <Icon name="sun" width="22" height="22" strokeWidth="2.2" />
            ) : (
              <Icon name="moon" width="22" height="22" strokeWidth="2.2" />
            )}
          </button>
          <button className="d-round" onClick={onClose} aria-label="Pause, back to the session">
            <Icon name="close" width="18" height="18" strokeWidth="2.6" />
          </button>
        </div>
      </div>
      {count > 1 && (
        <div
          className="d-segs"
          aria-hidden="true"
          style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: count }, (_, i) => (
            <i key={i} className={i <= index ? "on" : ""} />
          ))}
        </div>
      )}
      {pics && !how ? (
        <div style={{ marginTop: 20 }}>
          <Pair
            d={d}
            height="min(230px, 27dvh)"
            img={[160, 206]}
            img2={[140, 190]}
            wrongCap="Not this"
            capClass="big"
          />
        </div>
      ) : (
        steps.length > 0 && (
          <ol className="d-howsteps">
            {steps.map((t, i) => (
              <li key={i}>
                <b>{i + 1}</b>
                {t}
              </li>
            ))}
          </ol>
        )
      )}
      <div className="d-thought">
        <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>
          {d?.cue ? "Your swing thought" : "Goal"}
        </span>
        <p ref={fitRef}>
          {lines.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </p>
      </div>
      <div className="d-dose">
        <div style={pics ? undefined : { gridColumn: "1 / -1" }}>{dose(block, d) || "–"}</div>
        {pics && (
          <button onClick={() => setHow(!how)} aria-expanded={how}>
            {how ? "Hide steps" : "How to"}
          </button>
        )}
      </div>
      <button className="d-btn big" onClick={onDone}>
        {doneLabel}
      </button>
    </div>
  );
}

// A drill opened on its own from Drill detail (#/do/<id>): Done goes back.
export function StandaloneDo({ id }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api.drill(id).then(setD).catch(setError);
  }, [id]);
  if (error)
    return (
      <Screen rise={false}>
        <ErrorCard error={error} />
      </Screen>
    );
  if (!d)
    return (
      <Screen rise={false}>
        <SkeletonList />
      </Screen>
    );
  const back = () =>
    history.length > 1 ? history.back() : (window.location.hash = `/drill/${encodeURIComponent(id)}`);
  return (
    <Do
      d={d}
      block={{ title: d.name, level: d.used_in?.[0]?.level, goal: d.good }}
      onClose={back}
      onDone={back}
      doneLabel="Done"
    />
  );
}

// ---------------------------------------------------------------- Feel sheet (A)
const GRAD = {
  day: [
    [0.55, 0.21, 27],
    [0.6, 0.15, 62],
    [0.45, 0.14, 150],
  ],
  night: [
    [0.72, 0.17, 28],
    [0.83, 0.13, 80],
    [0.64, 0.16, 150],
  ],
};
function knobColor(frac, theme) {
  const S = GRAD[theme];
  const half = frac < 0.38,
    k = half ? frac / 0.38 : Math.min(1, (frac - 0.38) / 0.34),
    a = half ? S[0] : S[1],
    b = half ? S[1] : S[2];
  const m = (i) => (a[i] + (b[i] - a[i]) * k).toFixed(3);
  return `oklch(${m(0)} ${m(1)} ${m(2)})`;
}

function FeelSheet({ done, next, onClose, onNext }) {
  const theme = rangeTheme();
  const [v, setV] = useState(null);
  const [sliding, setSliding] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [busy, setBusy] = useState(false);
  const raf = useRef(0),
    startY = useRef(null),
    wheel = useRef(0),
    wt = useRef(0);
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      clearTimeout(wt.current);
    },
    [],
  );
  const close = () => {
    if (closing) return;
    startY.current = null;
    setClosing(true);
    setTimeout(onClose, 260);
  };
  const settle = () => {
    if (v == null) return;
    cancelAnimationFrame(raf.current);
    const from = v,
      to = Math.round(v),
      t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 160),
        e = 1 - Math.pow(1 - k, 3);
      setV(from + (to - from) * e);
      setSliding(k < 1);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const frac = v == null ? 0.5 : (v - 1) / 9;
  const shown = v == null ? null : Math.round(v);
  const fade = Math.max(0, 1 - dragY / 320);
  const night = theme === "night";
  return (
    <div
      className={`d-sheetwrap ${night ? "d-range night" : ""}`}
      style={night ? { padding: 0, background: "transparent" } : undefined}
    >
      <button
        className={`d-scrim no-press ${closing ? "ms-out" : "ms-in"}`}
        onClick={close}
        aria-label="Back to the drill"
        style={{
          background: night
            ? `rgba(255,255,255,${(0.35 * fade).toFixed(2)})`
            : `rgba(246,244,238,${(0.6 * fade).toFixed(2)})`,
          backdropFilter: `blur(${(14 * fade).toFixed(1)}px)`,
          WebkitBackdropFilter: `blur(${(14 * fade).toFixed(1)}px)`,
        }}
      />
      <div
        className={closing ? "ms-down" : "ms-up"}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        <div
          className="d-sheet"
          role="dialog"
          aria-labelledby="feel-q"
          style={{ transform: `translateY(${dragY}px)` }}
          onPointerDown={(e) => {
            if (["INPUT", "BUTTON", "LABEL"].includes(e.target.tagName) || e.target.closest("button")) return;
            startY.current = e.clientY;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (startY.current != null) setDragY(Math.max(0, e.clientY - startY.current));
          }}
          onPointerUp={() => {
            if (startY.current == null) return;
            if (dragY > 220) close();
            else {
              startY.current = null;
              setDragY(0);
            }
          }}
          onPointerCancel={() => {
            startY.current = null;
            setDragY(0);
          }}
          onWheel={(e) => {
            if (e.deltaY >= 0) return;
            wheel.current += -e.deltaY;
            setDragY(Math.min(320, wheel.current));
            clearTimeout(wt.current);
            if (wheel.current > 220) close();
            else
              wt.current = setTimeout(() => {
                wheel.current = 0;
                setDragY(0);
              }, 180);
          }}
        >
          <div className="d-grab" aria-hidden="true">
            <i />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <button className="back" onClick={close}>
              <Icon name="back" />
              Back to drill
            </button>
            <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>{done}</span>
          </div>
          <label
            id="feel-q"
            htmlFor="feel-slider"
            style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-0.02em" }}
          >
            How did that feel?
          </label>
          <div className="d-section" style={{ gap: 6, marginTop: -10 }}>
            <div style={{ position: "relative", height: 48 }} aria-hidden="true">
              <span
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: `calc(17px + (100% - 34px) * ${frac.toFixed(4)})`,
                  transform: `translateX(-50%) scale(${sliding ? 1.12 : 1})`,
                  transformOrigin: "50% 100%",
                  transition: "transform .12s ease-out",
                  fontSize: 44,
                  fontWeight: 800,
                  lineHeight: 1,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {shown ?? "–"}
              </span>
            </div>
            <input
              id="feel-slider"
              className="feel-range"
              type="range"
              min="1"
              max="10"
              step="0.01"
              value={v ?? 5.5}
              style={{
                "--grad": `linear-gradient(to right, var(--bad) 0%, var(--warn) 38%, oklch(${night ? "0.64 0.16" : "0.45 0.14"} 150) 72%)`,
                "--knob": v == null ? "var(--line)" : knobColor(frac, theme),
                "--pct": v == null ? "0%" : `${(((17 + 308 * frac) / 342) * 100).toFixed(2)}%`,
              }}
              onInput={(e) => {
                cancelAnimationFrame(raf.current);
                setV(Number(e.target.value));
                setSliding(true);
              }}
              onChange={(e) => {
                setV(Number(e.target.value));
              }}
              onPointerUp={settle}
              onKeyUp={settle}
              onTouchEnd={settle}
              aria-valuetext={shown == null ? "Not answered" : `${shown} out of 10`}
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "0 10px",
                fontSize: 17,
                fontWeight: 800,
                color: "var(--mute)",
              }}
            >
              <span>1</span>
              <span>10</span>
            </div>
          </div>
          <button
            className="d-btn"
            disabled={busy}
            style={{ height: 68, fontSize: 24 }}
            onClick={() => {
              setBusy(true);
              onNext(shown).catch(() => setBusy(false));
            }}
          >
            {v == null ? "Skip, next block" : "Next block"}
          </button>
          {next && (
            <span style={{ marginTop: -8, textAlign: "center", fontSize: 15, color: "var(--mute)" }}>
              Next:{" "}
              {next.kind === "check"
                ? "Swing check, one swing"
                : `${next.title}${next.balls ? `, ${plural(next.balls, "ball")}` : ""}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Swing check result (B)
// "…, but less than before." is only true when the score dropped.
const notYetLine = (line, c) =>
  c.urgency < c.start_urgency || !line ? line : line.replace(/,? but .*$/, ".");

function NowBadge({ from, to }) {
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

function Result({ s, res, index, onNext }) {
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

// The check swing's impact frame, whole (contain), 380 tall. Uses the check's own pose data when the
// engine sent it, else the plain photo.
function CheckFrame({ name, visual, img, metric }) {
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
        marginTop: 18,
        width: "100%",
        height: 380,
        objectFit: "contain",
        background: "#000",
        borderRadius: 24,
        flex: "none",
      }}
    />
  );
}

// ---------------------------------------------------------------- Summary
function Summary({ s }) {
  const { plan, check } = s;
  const f = plan.focus;
  const sum = s.summary || { blocks: [], balls_used: 0 };
  const played = sum.blocks.filter((b) => b.done);
  const date = shortDate(s.created || s.name);
  const title = !f ? "Session done." : !check ? "Session done." : check.passed ? "Goal reached." : "Not yet.";
  const sub = !f
    ? "Targets and a full routine."
    : !check
      ? "No swing check this time."
      : check.passed
        ? (f.check_lines || [""])[0]
        : notYetLine((f.check_lines || ["", ""])[1], check);
  const feelOf = (b) => (typeof b.feel === "number" ? b.feel : null);
  return (
    <Screen
      pinned={
        <div className="d-section" style={{ gap: 4 }}>
          <a className="d-btn" href="#/">
            Done
          </a>
          {f && (
            <a className="d-link" href={`#/drills/${f.family}?metric=${f.metric}`}>
              See this fault's drills
            </a>
          )}
        </div>
      }
    >
      <div className="d-section g8">
        <span className="d-sub">{date} · Range session</span>
        <h1 className="d-title44" style={{ lineHeight: 1 }}>
          {title}
        </h1>
        <p className="d-body" style={{ fontWeight: 500 }}>
          {sub}
        </p>
      </div>
      {f && check && (
        <section className="d-card" style={{ display: "flex", alignItems: "center", gap: 14, padding: 18 }}>
          <Badge
            n={check.start_urgency}
            size={52}
            ring={3}
            label={`Start: ${check.start_urgency}, ${bandWord(check.start_urgency).toLowerCase()}`}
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
            style={{ flex: "none" }}
          />
          <span className="sm-pop" style={{ display: "inline-grid" }}>
            <Badge
              n={check.urgency}
              size={52}
              ring={3}
              label={`Now: ${check.urgency}, ${bandWord(check.urgency).toLowerCase()}`}
            />
          </span>
          <span className="d-section" style={{ gap: 0, minWidth: 0 }}>
            <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>Swing check</span>
            <b style={{ fontSize: 17, fontWeight: 800 }}>
              {bandWord(check.start_urgency)} → {bandWord(check.urgency)}
            </b>
          </span>
        </section>
      )}
      <Stats
        items={[
          [realMinutes(s, sum.balls_used), "minutes"],
          [sum.balls_used, "balls"],
          [played.length, "blocks"],
        ]}
      />
      <section className="d-section" style={{ gap: 6 }}>
        <h3 className="d-eyebrow">BLOCKS</h3>
        <ol className="d-drows" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {played.length === 0 && (
            <li className="d-fine" style={{ padding: "10px 0" }}>
              No blocks played.
            </li>
          )}
          {played.map((b) => (
            <li key={b.id || b.title} className="d-drow" style={{ minHeight: 44, padding: 0, gap: 12 }}>
              <Icon
                name="check"
                width="20"
                height="20"
                fill="none"
                stroke="var(--good)"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                style={{ flex: "none" }}
              />
              <span style={{ flex: 1, fontSize: 17 }}>{b.kind === "check" ? "Swing check" : b.title}</span>
              {b.kind === "check" ? (
                <span
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    color: check ? (check.passed ? "var(--good)" : "var(--warn)") : "var(--mute)",
                  }}
                >
                  {check ? (check.passed ? "Passed" : "Not yet") : "Skipped"}
                </span>
              ) : (
                feelOf(b) != null && (
                  <span className="d-sub">
                    Felt it <b style={{ color: "var(--ink)", fontWeight: 800 }}>{feelOf(b)}</b>/10
                  </span>
                )
              )}
            </li>
          ))}
        </ol>
      </section>
      {f && sum.next_level && (
        <section
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "16px 18px",
            borderRadius: 22,
            boxShadow: "inset 0 0 0 1.5px var(--line)",
          }}
        >
          <span style={{ flex: 1, fontSize: 17 }}>Next time starts at</span>
          <span
            style={{
              padding: "4px 12px",
              borderRadius: 999,
              background: "var(--raise2)",
              fontSize: 15,
              fontWeight: 800,
            }}
          >
            {sum.next_level}
          </span>
        </section>
      )}
    </Screen>
  );
}
