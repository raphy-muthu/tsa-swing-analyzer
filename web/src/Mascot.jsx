// Dimple, the app's golf ball mascot. One component for every place Dimple appears: the tour,
// empty screens, errors and passed swing checks. The poses are SVG files in public/mascot/.
//
//   <Mascot pose="think" />                      the picture only
//   <Mascot pose="wave" say="Hi!" />            with a speech bubble that screen readers announce

/** Every pose file in public/mascot/ (without ".svg"). */
export const POSES = [
  "wave",
  "point",
  "celebrate",
  "think",
  "film",
  "thumbs-up",
  "swing",
  "putt",
  "sleep",
  "oops",
  "coach",
  "trophy",
  "stopwatch",
  "flag",
  "learn",
];

/**
 * @param {object} props
 * @param {string} props.pose one of POSES
 * @param {string} [props.say] speech bubble text (read out by screen readers: aria-live="polite")
 * @param {number} [props.size] picture width in px; the height follows the 240 x 260 drawing
 * @param {boolean} [props.bounce] a small bounce when it appears (skipped with "reduce motion")
 */
export function Mascot({ pose, say, size = 120, bounce = false, className = "", style }) {
  const name = POSES.includes(pose) ? pose : "wave";
  return (
    <div className={`d-mascot ${className}`} style={style}>
      <img
        key={name} // a new pose restarts the bounce
        className={bounce ? "bounce" : ""}
        src={`/mascot/${name}.svg`}
        alt=""
        aria-hidden="true"
        width={size}
        height={Math.round((size * 260) / 240)}
        draggable="false"
      />
      {say != null && (
        <p className="d-bubble" aria-live="polite">
          {say}
        </p>
      )}
    </div>
  );
}
