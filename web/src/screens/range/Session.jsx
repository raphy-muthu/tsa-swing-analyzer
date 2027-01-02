// The session state machine: decides which step to show (Reading, Plan, Learn, Do, Feel, check swing,
// Result, Summary) from the session state the server keeps, so a session survives the phone locking.
import { useEffect, useState } from "react";
import { api } from "../../api.js";
import { ErrorCard, Screen, SkeletonList } from "../../kit.jsx";
import SwingCam from "../SwingCam.jsx";
import { Do } from "./Do.jsx";
import { FeelSheet } from "./FeelSheet.jsx";
import { Learn } from "./Learn.jsx";
import { Plan } from "./Plan.jsx";
import { Reading } from "./Reading.jsx";
import { Result } from "./Result.jsx";
import { Start } from "./Start.jsx";
import { Summary } from "./Summary.jsx";
import { dose } from "./shared.js";
import { readProblem } from "../../readError.js";

/** A running session: shows the step it has reached. local: URL of the clip just filmed, if any. */
export function Session({ name, local, tabBar, onNew }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState("plan"); // plan | learn | do | cam | result | restart
  const [feel, setFeel] = useState(false); // the feel question: false | "asked" | "auto"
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
  if (s.finished) return <Summary s={s} name={name} />;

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
        if (d.failed) {
          const { title, text } = readProblem(d.error);
          throw new Error(`${title || "We couldn't read that swing"}. ${text}`);
        }
        if (Date.now() - t0 > 180000) throw new Error("This is taking too long. Try the swing check again.");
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
          onDone={(auto) => setFeel(auto === true ? "auto" : "asked")}
        />
        {feel && (
          <FeelSheet
            done={dose(block, drill) ? `${dose(block, drill)} done` : "Done"}
            next={plan.blocks[current + 1]}
            auto={feel === "auto"}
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
