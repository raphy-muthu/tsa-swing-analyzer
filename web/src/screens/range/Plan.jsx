// Session plan: the focus, time and gear, and every block of the bucket in order.
import { Gear, ICONS, Screen, Stats, Tags, Thumb, plural } from "../../kit.jsx";
import { Icon } from "../../icons.jsx";
import { CoachNote } from "./CoachPick.jsx";
import { RetestResult } from "./Retest.jsx";
import { KIND_GROUP, dose, minutes } from "./shared.js";

/** The session plan. s: the session; current: the index of the next block, -1 when all are done. */
export function Plan({ s, current, tabBar, onStart, onEnd }) {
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
        {plan.reason === "coach" ? (
          <CoachNote a={s.coach} />
        ) : (
          <RetestResult r={s.retest} focus={plan.focus?.metric} />
        )}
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
            <h2 className="d-eyebrow" style={{ margin: "0 0 2px" }}>
              {g}
            </h2>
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
