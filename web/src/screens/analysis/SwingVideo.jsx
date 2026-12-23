// The swing video on the Analysis tab: plays the swing on a loop (not the wait before it), slows down to
// 1/8 speed, steps one frame at a time, and jumps to a moment when the screen asks.
import { useEffect, useRef, useState } from "react";
import { api } from "../../api.js";
import { Shim } from "../../kit.jsx";
import { msAt, replayWindow, sAt } from "./moments.js";
import { SPEEDS, Transport } from "./Transport.jsx";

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
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2); // a swing is over in a second: start at 1/4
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
    if (span) seek(msAt(ev, target.s) / 1000);
  }, [span, target]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = SPEEDS[speed][0];
  }, [speed, span, playing]);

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

  if (failed)
    return (
      <div className="an-empty" role="status">
        <b>This video won't play here</b>
        <span>Your numbers and the 3D view still work.</span>
      </div>
    );
  const frame = 1 / Math.min(240, Math.max(24, swing.fps || 60));
  return (
    <>
      <div
        className="an-video"
        style={
          shape
            ? { aspectRatio: shape, width: `min(100%, calc(min(52vh, 560px) * ${shape}))` }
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
    </>
  );
}
