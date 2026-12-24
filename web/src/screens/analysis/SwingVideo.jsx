// The swing video on the Analysis tab: plays the swing on a loop (not the wait before it) with your body
// drawn over it and four numbers that follow the swing, slows down to 1/8 speed, steps one frame at a time,
// and jumps to a moment when the screen asks.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api.js";
import { BONES, chest, headPt, hip } from "../../framing.js";
import { Shim } from "../../kit.jsx";
import { torso } from "../../livemetrics.js";
import { bodyAt, liveNumbers, signed } from "./live.js";
import { msAt, replayWindow, sAt, showValue } from "./moments.js";
import { SPEEDS, Transport } from "./Transport.jsx";

const NUDGE = 0.001; // s: a moment is a frame's start time, rounded; land inside that frame, not the one before
const FRAME_CLOCK = "requestVideoFrameCallback" in (globalThis.HTMLVideoElement?.prototype ?? {});

/**
 * swing: the swing's result. from: {session, clip}. target: {s, n}: go to swing clock s; a new n repeats it.
 * onMoment(s): the swing clock after every move, so the 3D view opens at the same place.
 */
export default function SwingVideo({ swing, from, target, onMoment }) {
  const ev = swing.event_ms;
  const video = useRef(null);
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  const [span, setSpan] = useState(null); // [start, end] seconds
  const [shape, setShape] = useState(null); // width / height, so the frame has no black bars
  const [t, setT] = useState(0);
  const [pictured, setPictured] = useState(null); // ms of the picture on screen, which can trail the clock
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2); // a swing is over in a second: start at 1/4
  const [track, setTrack] = useState(null); // your body in every frame; null = none saved
  const [on, setOn] = useState({ you: true, addr: false, plane: true });
  const moved = useRef(onMoment);
  moved.current = onMoment;

  useEffect(() => {
    let alive = true,
      url = null;
    api
      .videoUrl(from.session, from.clip)
      .then((u) => {
        url = u;
        if (alive) setSrc(u);
        else if (u.startsWith("blob:")) URL.revokeObjectURL(u);
      })
      .catch(() => alive && setFailed(true));
    api
      .lines(from.session, from.clip)
      .then((d) => alive && setTrack(d))
      .catch(() => {}); // the video plays without them
    return () => {
      alive = false;
      if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
    };
  }, [from.session, from.clip]);

  const show = (sec) => {
    setT(sec);
    moved.current(sAt(ev, sec * 1000));
  };
  const seek = (sec) => {
    const v = video.current;
    if (!v || !span) return;
    v.pause();
    const to = Math.max(span[0], Math.min(span[1], sec));
    v.currentTime = to;
    show(to);
  };

  useEffect(() => {
    if (span) seek(msAt(ev, target.s) / 1000 + NUDGE);
  }, [span, target]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = SPEEDS[speed][0];
  }, [speed, span, playing]);

  // The lines must sit on the picture being shown, so follow the frames the browser really puts on screen.
  useEffect(() => {
    const v = video.current;
    if (!FRAME_CLOCK || !v) return;
    let id;
    const next = (_, frame) => {
      setPictured(frame.mediaTime * 1000);
      id = v.requestVideoFrameCallback(next);
    };
    id = v.requestVideoFrameCallback(next);
    return () => v.cancelVideoFrameCallback(id);
  }, [src, failed]);

  // While it plays: move the slider every frame and go round again at the finish.
  useEffect(() => {
    if (!playing || !span) return;
    let raf;
    const tick = () => {
      const v = video.current;
      if (!v) return;
      if (v.currentTime >= span[1] - 0.01 || v.ended) {
        v.currentTime = span[0];
        v.play().catch(() => {});
      }
      show(v.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, span]);

  const toggle = () => {
    const v = video.current;
    if (!v || !span) return;
    if (!v.paused) return v.pause();
    if (v.currentTime >= span[1] - 0.02 || v.currentTime < span[0]) v.currentTime = span[0];
    v.play().catch(() => setFailed(true));
  };

  const start = useMemo(() => track && bodyAt(track, ev.address), [track, ev.address]);

  if (failed)
    return (
      <div className="an-empty" role="status">
        <b>This video won't play here</b>
        <span>Your numbers and the 3D view still work.</span>
      </div>
    );
  const frame = 1 / Math.min(240, Math.max(24, swing.fps || 60));
  const body = start && bodyAt(track, FRAME_CLOCK && pictured != null ? pictured : t * 1000);
  const layers = [["you", "You"], ["addr", "At setup"], ...(track?.plane ? [["plane", "Swing plane"]] : [])];
  return (
    <>
      <div
        className="an-video"
        style={
          shape
            ? { aspectRatio: shape, width: `min(100%, calc(min(47vh, 560px) * ${shape}))` }
            : { height: "44vh" }
        }
      >
        {!span && <Shim h="100%" r={0} />}
        {src && (
          <video
            ref={video}
            src={src}
            muted
            playsInline
            preload="auto"
            aria-label="Your swing"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setSpan(replayWindow(ev, v.duration));
              if (v.videoWidth) setShape(v.videoWidth / v.videoHeight);
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setFailed(true)}
            onClick={toggle}
          />
        )}
        {span && start && <Lines track={track} start={start} body={body} lefty={swing.lefty} on={on} />}
      </div>
      <Transport
        playing={playing}
        onToggle={toggle}
        value={t}
        min={span?.[0] ?? 0}
        max={span?.[1] ?? 1}
        step={0.001}
        onSeek={seek}
        onStep={(d) => seek((video.current?.currentTime ?? 0) + d * frame)}
        speed={speed}
        onSpeed={() => setSpeed((speed + 1) % SPEEDS.length)}
      />
      {start && (
        <>
          <Numbers list={liveNumbers(track, start, body || start, swing.lefty)} known={!!body} />
          <div className="d-layers" role="group" aria-label="Show lines">
            {layers.map(([k, label]) => (
              <button
                key={k}
                className="d-layer"
                aria-pressed={on[k]}
                onClick={() => setOn({ ...on, [k]: !on[k] })}
              >
                <i className={k} />
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Your body now (white, with the spine and trail leg the numbers are about in amber), at setup, and the plane. */
function Lines({ track, start, body, lefty, on }) {
  const [W, H] = track.size;
  const u = torso(start) / 190; // stroke unit: the same weight on you however far the phone stood
  const [th, tk, ta] = lefty ? [23, 25, 27] : [24, 26, 28]; // trail hip, knee, ankle
  const line = (a, b, key) => <line key={key} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
  const skeleton = (p) => (
    <>
      {BONES.map(([a, b]) => line(p[a], p[b], `${a}-${b}`))}
      <circle cx={headPt(p)[0]} cy={headPt(p)[1]} r={torso(p) * 0.15} />
    </>
  );
  const plane = track.plane?.map(([x, y]) => [x * W, y * H]);
  const past = (a, b, n) => [a[0] + (b[0] - a[0]) * n, a[1] + (b[1] - a[1]) * n];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {on.plane && plane && (
        <g stroke="#6cc5ff" strokeWidth={5 * u} opacity=".9">
          {line(past(plane[1], plane[0], 9), plane[1])}
        </g>
      )}
      {on.addr && (
        <g stroke="#fff" strokeWidth={4 * u} strokeDasharray={`${5 * u} ${9 * u}`} opacity=".8">
          {skeleton(start)}
        </g>
      )}
      {on.you && body && (
        <>
          <g stroke="#fff" strokeWidth={6 * u} opacity=".95">
            {skeleton(body)}
          </g>
          <g stroke="#f5b14a" strokeWidth={9 * u}>
            {line(hip(body), chest(body))}
            {line(body[th], body[tk])}
            {line(body[tk], body[ta])}
          </g>
        </>
      )}
    </svg>
  );
}

/** The numbers at this picture. known: false where the body wasn't read. */
function Numbers({ list, known }) {
  return (
    <dl className="an-live" aria-label="Live numbers">
      {list.map((n) => (
        <div key={n.key}>
          <dt>{n.label}</dt>
          <dd>{!known ? "–" : n.since == null ? signed(n.value, n.unit) : showValue(n.value, n.unit)}</dd>
          <dd className="since">
            {n.since == null ? "from setup" : `setup ${showValue(n.value - n.since, n.unit)}`}
          </dd>
        </div>
      ))}
    </dl>
  );
}
