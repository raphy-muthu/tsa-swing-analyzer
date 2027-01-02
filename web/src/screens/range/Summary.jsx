// Summary: what the session did and what changed.
import { Badge, Screen, Stats, bandWord, shortDate } from "../../kit.jsx";
import { Icon } from "../../icons.jsx";
import { notYetLine } from "./Result.jsx";
import { realMinutes } from "./shared.js";

/** The end of a session. s: the finished session; name: its name, for the share link. */
export function Summary({ s, name }) {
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
          <a className="d-link" href={`#/share/${encodeURIComponent(name)}`}>
            Share, or ask a coach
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
        <h2 className="d-eyebrow">BLOCKS</h2>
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
