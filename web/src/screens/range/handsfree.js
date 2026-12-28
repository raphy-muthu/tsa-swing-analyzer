// Hands-free mode on the Do screen: the phone counts your balls by sound and says your swing thought, so
// it can stay on the bag. The sound is only listened to: nothing is recorded, saved or sent.
import { useEffect, useRef, useState } from "react";
import { saysThoughtBefore, StrikeDetector } from "../../engine/strikes.js";

const KEY = "swing.handsfree.level";
let wanted = false; // stays on from one block to the next, until it is turned off

function savedLevel() {
  try {
    return localStorage.getItem(KEY) || "near";
  } catch {
    return "near";
  }
}

const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/**
 * @param {{id: string, balls: number, thought: string, onFull: (bySound: boolean) => void}} o the block: how many balls, the
 *   words to say, and what to do when the last ball is hit
 */
export function useHandsFree({ id, balls, thought, onFull }) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState(null);
  const [count, setCount] = useState(0);
  const [level, setLevelState] = useState(savedLevel);
  const run = useRef(null); // {stream, ctx, detector} while listening
  const now = useRef({});
  now.current = { count, balls, thought, onFull, level };

  const say = (text) => {
    if (!canSpeak() || !text) return;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    run.current?.detector.ignore(6000); // don't count its own voice, even when "end" never comes
    u.onend = () => run.current?.detector.hearAgain(400);
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  };

  const add = (by) => {
    const { count: was, balls: max, thought: words, onFull: full } = now.current;
    const n = Math.min(max, Math.max(0, was + by));
    if (n === was) return;
    now.current.count = n;
    setCount(n);
    if (by < 0) return;
    if (n >= max) {
      if (run.current) say("That's the last ball.");
      full(!!run.current);
    } else if (run.current && saysThoughtBefore(n)) say(words);
  };

  const stop = () => {
    run.current?.stream.getTracks().forEach((t) => t.stop());
    run.current?.ctx.close().catch(() => {});
    run.current = null;
    if (canSpeak()) speechSynthesis.cancel();
    setOn(false);
  };

  const alive = useRef(true);
  const start = async () => {
    setError(null);
    let stream, ctx;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!navigator.mediaDevices?.getUserMedia || !Ctx) throw new Error("no microphone");
      ctx = new Ctx();
      ctx.resume?.();
      // phones clean up speech by default, which removes exactly the click we want
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      await ctx.audioWorklet.addModule("/audio/listen.js");
      if (!alive.current) throw new Error("closed");
      const detector = new StrikeDetector(ctx.sampleRate, now.current.level);
      const node = new AudioWorkletNode(ctx, "listen");
      node.port.onmessage = (e) => {
        if (run.current && detector.push(e.data)) add(1);
      };
      ctx.createMediaStreamSource(stream).connect(node);
      run.current = { stream, ctx, detector };
      wanted = true;
      setOn(true);
      say(now.current.thought);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
      wanted = false;
      if (alive.current)
        setError(
          e?.name === "NotAllowedError"
            ? "The microphone is blocked. Tap +1 after each ball, or allow the microphone in Settings."
            : "The microphone can't be used here. Tap +1 after each ball.",
        );
    }
  };

  useEffect(() => {
    alive.current = true;
    if (wanted && balls > 0) start();
    return () => {
      alive.current = false;
      stop();
    };
  }, []);
  // a new block: count from zero, and say its swing thought
  const block = useRef(id);
  useEffect(() => {
    if (block.current === id) return;
    block.current = id;
    now.current.count = 0;
    setCount(0);
    if (run.current) say(thought);
  }, [id]);

  return {
    on,
    error,
    count,
    level,
    add,
    toggle: () => {
      if (!on) return start();
      wanted = false;
      stop();
    },
    setLevel: (l) => {
      setLevelState(l);
      run.current?.detector.setLevel(l);
      try {
        localStorage.setItem(KEY, l);
      } catch {
        /* private mode */
      }
    },
  };
}
