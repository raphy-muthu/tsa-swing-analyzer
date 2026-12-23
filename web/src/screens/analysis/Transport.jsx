// Play, scrub, step and speed: the same controls under the swing video and the 3D figure.
import { Icon } from "../../icons.jsx";

export const SPEEDS = [
  [1, "1×"],
  [0.5, "½×"],
  [0.25, "¼×"],
  [0.125, "⅛×"],
];

/** speed: index into SPEEDS. onStep(-1 | 1): one frame back or forward (leave out for no step buttons). */
export function Transport({ playing, onToggle, value, min, max, step, onSeek, onStep, speed, onSpeed }) {
  return (
    <div className="d-transport">
      <button className="play" onClick={onToggle} aria-label={playing ? "Pause" : "Play"}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {playing ? (
            <>
              <rect x="6" y="4.5" width="4" height="15" rx="1" />
              <rect x="14" y="4.5" width="4" height="15" rx="1" />
            </>
          ) : (
            <path d="M7 4.5v15l12.5-7.5z" />
          )}
        </svg>
      </button>
      {onStep && (
        <button className="step" onClick={() => onStep(-1)} aria-label="Back one frame">
          <Icon name="chevronBack" viewBox="0 0 12 20" aria-hidden="true" />
        </button>
      )}
      <input
        className="s3-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onSeek(+e.target.value)}
        aria-label="Swing position"
      />
      {onStep && (
        <button className="step" onClick={() => onStep(1)} aria-label="Forward one frame">
          <Icon name="chevron" viewBox="0 0 10 16" aria-hidden="true" />
        </button>
      )}
      <button className="speed" onClick={onSpeed} aria-label={`Speed ${SPEEDS[speed][1]}, tap to change`}>
        {SPEEDS[speed][1]}
      </button>
    </div>
  );
}
