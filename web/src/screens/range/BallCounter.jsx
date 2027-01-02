// The ball counter on the Do screen: big -1 and +1 buttons that always work, and "count by sound".
import { Icon } from "../../icons.jsx";

const LEVELS = [
  ["near", "Near only"],
  ["normal", "Normal"],
  ["far", "Sensitive"],
];

/** The ball count with +1 and -1, and the hands-free switch. hf: from useHandsFree. */
export function BallCounter({ hf, balls }) {
  return (
    <div className="d-count">
      <div className="row">
        <button onClick={() => hf.add(-1)} disabled={!hf.count} aria-label="One ball fewer">
          <Icon name="minus" width="24" height="24" strokeWidth="2.8" />
        </button>
        <span role="status" aria-live="polite" aria-label={`${hf.count} of ${balls} balls`}>
          <b>{hf.count}</b> of {balls}
        </span>
        <button onClick={() => hf.add(1)} aria-label="One more ball">
          <Icon name="plus" width="24" height="24" strokeWidth="2.8" />
        </button>
      </div>
      <div className="listen">
        <button aria-pressed={hf.on} onClick={hf.toggle}>
          {hf.on ? "Listening. Stop" : "Count by sound"}
        </button>
        {hf.on && (
          <select aria-label="How sensitive" value={hf.level} onChange={(e) => hf.setLevel(e.target.value)}>
            {LEVELS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        )}
      </div>
      {(hf.on || hf.error) && (
        <p role={hf.error ? "alert" : undefined}>
          {hf.error || "Fix the count if it misses one. Not recorded."}
        </p>
      )}
    </div>
  );
}
