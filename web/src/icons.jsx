// Every icon the app draws, in one place.
//
// <Icon name="check" /> draws one of SHAPES inside an <svg>. Any other prop (width, height, strokeWidth,
// className, style, aria-*) goes straight onto the <svg>, so a screen keeps control of size and colour.
// Stroke and fill come from daylight.css unless the caller sets them.
//
// ICONS holds the larger illustrated icons used in step lists and tiles (kit.jsx re-exports it).

/** The inside of each icon, drawn on a 24 x 24 grid unless the caller passes another viewBox. */
export const SHAPES = {
  check: (
    <>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </>
  ),
  checkBold: (
    <>
      <path d="M4 12.5l5 5L20 6.5" />
    </>
  ),
  camera: (
    <>
      <rect x="3" y="6" width="13" height="12" rx="2.5" />
      <path d="M16 10.5l5-3v9l-5-3z" />
    </>
  ),
  live: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none" />
    </>
  ),
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3 4v4h4" />
      <path d="M12 8v4l3 2" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  minus: (
    <>
      <path d="M5 12h14" />
    </>
  ),
  plus: (
    <>
      <path d="M5 12h14M12 5v14" />
    </>
  ),
  play: (
    <>
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
    </>
  ),
  moon: (
    <>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
    </>
  ),
  close: (
    <>
      <path d="M5 5l14 14M19 5L5 19" />
    </>
  ),
  back: (
    <>
      <path d="M15 5l-7 7 7 7" />
    </>
  ),
  arrow: (
    <>
      <path d="M4 12h15M13 6l6 6-6 6" />
    </>
  ),
  chevron: (
    <>
      <path d="M2 2l6 6-6 6" />
    </>
  ),
  chevronBack: (
    <>
      <path d="M10 2L2 10l8 8" />
    </>
  ),
  noScreen: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
      <path d="M4 3l16 16" stroke="var(--bad)" />
    </>
  ),
};

/**
 * One icon from SHAPES.
 * @param {{ name: keyof typeof SHAPES, viewBox?: string } & React.SVGProps<SVGSVGElement>} props
 * @returns {JSX.Element}
 */
export function Icon({ name, viewBox = "0 0 24 24", ...svgProps }) {
  return (
    <svg viewBox={viewBox} {...svgProps}>
      {SHAPES[name]}
    </svg>
  );
}

export const ICONS = {
  camera: (
    <svg viewBox="0 0 24 24">
      <rect x="3" y="6" width="13" height="12" rx="2.5" />
      <path d="M16 10.5l5-3v9l-5-3z" />
    </svg>
  ),
  tee: (
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="8" r="5" />
      <path d="M9.5 13.5h5l-1.5 2.5V21h-2v-5z" stroke="#c9a16a" fill="#c9a16a" />
    </svg>
  ),
  ball: (
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="8" r="5" />
      <path d="M10 6.5h.01M13.5 6h.01M12 9h.01M14.5 9.5h.01M9.5 10h.01" strokeWidth="2.4" />
      <path d="M9.5 13.5h5l-1.5 2.5V21h-2v-5z" stroke="#c9a16a" fill="#c9a16a" />
    </svg>
  ),
  flag: (
    <svg viewBox="0 0 24 24">
      <path d="M7 21V4" />
      <path d="M7 4l10 3.5L7 11" />
      <ellipse cx="9" cy="20.5" rx="5" ry="1.3" />
    </svg>
  ),
  clock: (
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  ),
  history: (
    <svg viewBox="0 0 24 24">
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3 4v4h4" />
      <path d="M12 8v4l3 2" />
    </svg>
  ),
  target: (
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 24 24">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  arrow: (
    <svg viewBox="0 0 24 24">
      <path d="M4 12h15M13 6l6 6-6 6" />
    </svg>
  ),
};
