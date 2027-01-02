// Do: the glance screen used while hitting balls (range mode), plus the same screen opened from the Drills tab.
import { useEffect, useRef, useState } from "react";
import { api } from "../../api.js";
import { ErrorCard, Pair, Screen, SkeletonList, twoLines, useFit } from "../../kit.jsx";
import { Icon } from "../../icons.jsx";
import { playTempo, savedTempo } from "../../tones.js";
import { BallCounter } from "./BallCounter.jsx";
import { useHandsFree } from "./handsfree.js";
import { dose, rangeTheme } from "./shared.js";

/** Keeps the phone's screen on while the component is shown. */
export function useWakeLock() {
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

/** The tempo tones as a button, at the ratio chosen on the Tempo screen. Null when they aren't offered. */
function useTones(offered) {
  const [on, setOn] = useState(false);
  const stop = useRef(null);
  const quiet = () => {
    stop.current?.();
    stop.current = null;
    setOn(false);
  };
  useEffect(() => {
    if (!offered) quiet();
    return () => stop.current?.();
  }, [offered]);
  if (!offered) return null;
  return {
    "aria-pressed": on,
    onClick: () => {
      if (on) return quiet();
      stop.current = playTempo(savedTempo());
      setOn(true);
    },
  };
}

/**
 * The drill screen for hitting balls: pictures or steps, the swing thought and the ball count.
 * d: the drill; block: its place in the session; index, count: for "2 of 6"; onDone(true) when hands-free ended it.
 */
export function Do({ d, block, index, count, onClose, onDone, doneLabel = "Done, next block" }) {
  useWakeLock();
  const [theme, setTheme] = useState(rangeTheme);
  const [how, setHow] = useState(false);
  const lines = twoLines(d?.cue || block.goal || block.title);
  const hf = useHandsFree({
    id: block.id,
    balls: block.balls || 0,
    thought: d?.cue || block.goal || "",
    onFull: onDone,
  });
  const [fitRef] = useFit([d?.cue, how, theme, hf.on, hf.error]);
  // the tones are for grooving a feel, and would drown out the sound of the ball
  const tones = useTones(block.kind === "feel" && !hf.on);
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
          <h1>{block.title}</h1>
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
      {block.balls > 0 && <BallCounter hf={hf} balls={block.balls} />}
      <div className="d-dose">
        {tones && <button {...tones}>{tones["aria-pressed"] ? "Stop tones" : "Tempo tones"}</button>}
        {!block.balls && (
          <div style={pics ? undefined : { gridColumn: "1 / -1" }}>{dose(block, d) || "–"}</div>
        )}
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

/** A drill opened on its own from Drill detail (#/do/<id>): Done goes back. */
export function StandaloneDo({ id }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api.drill(id).then(setD).catch(setError);
  }, [id]);
  // This screen has no tab bar, so the error needs its own way out.
  if (error)
    return (
      <Screen rise={false}>
        <ErrorCard error={error} />
        <a className="d-btn h52" href="#/drills">
          See all drills
        </a>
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
