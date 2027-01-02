// Shared pieces of the Daylight screens (docs/design/prototype).
// Icons live in icons.jsx; ICONS is re-exported here so existing imports keep working.
import { useEffect, useRef, useState } from "react";
import { Icon, ICONS } from "./icons.jsx";
import { Mascot } from "./Mascot.jsx";

export { ICONS };

export const band = (n) => (n <= 3 ? "good" : n <= 6 ? "warn" : "bad");
export const bandWord = (n) => (n <= 3 ? "Pro range" : n <= 6 ? "Unusual" : "Far off");
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
export const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
export const shortDate = (name) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(name || "");
  return m
    ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : name;
};
export const monthOf = (name) => {
  const m = /^(\d{4})-(\d{2})/.exec(name || "");
  return m ? new Date(+m[1], +m[2] - 1, 1).toLocaleDateString("en-US", { month: "long" }).toUpperCase() : "";
};
const GEAR = {
  club: "Club",
  ball: "Ball",
  balls: "Balls",
  tee: "Tee",
  bag: "Golf bag",
  headcover: "Headcover",
  phone: "Phone",
};
export const gearLabel = (g) => GEAR[g] || cap(g);

/** Score badge: circle (1-3), square (4-6), double square (7-10). Lower is better. */
export function Badge({ n, size = 36, ring = 2.5, label }) {
  if (n == null)
    return (
      <span className="d-badge" style={{ width: size, height: size, color: "var(--faint)", fontSize: 17 }}>
        –
      </span>
    );
  const b = band(n);
  const fs = size >= 44 ? 24 : size >= 34 ? 17 : size >= 30 ? 15 : 13;
  const r = b === "good" ? "999px" : `${Math.round(size * 0.25)}px`;
  return (
    <span
      className={`d-badge ${b}`}
      role="img"
      aria-label={label || `${n}, ${bandWord(n).toLowerCase()}`}
      style={{
        width: size,
        height: size,
        borderRadius: r,
        boxShadow: `inset 0 0 0 ${ring}px currentColor`,
        fontSize: fs,
      }}
    >
      <span aria-hidden="true">{n}</span>
      {b === "bad" && (
        <i
          style={{
            inset: Math.round(size * 0.13),
            borderRadius: Math.round(size * 0.15),
            boxShadow: "inset 0 0 0 2px currentColor",
          }}
        />
      )}
    </span>
  );
}

/** The way back at the top of a screen: a link with href, else a button (the browser's Back by default). */
export function Back({ href, label, onClick }) {
  const inner = (
    <>
      <Icon name="chevronBack" viewBox="0 0 12 20" aria-hidden="true" />
      {label}
    </>
  );
  return href ? (
    <a className="d-back" href={href}>
      {inner}
    </a>
  ) : (
    <button className="d-back" onClick={onClick || (() => history.back())}>
      {inner}
    </button>
  );
}

export const Chev = () => <Icon name="chevron" className="d-chev" viewBox="0 0 10 16" aria-hidden="true" />;

/** A row of small labels, such as the bad shots a fault causes. Shows nothing without items. */
export function Tags({ label = "Causes", items, big }) {
  if (!items?.length) return null;
  return (
    <div className={`d-tags ${big ? "big" : ""}`}>
      <span>{label}</span>
      {items.map((t) => (
        <span key={t} className="d-tag">
          {t}
        </span>
      ))}
    </div>
  );
}

const TRUST = {
  high: ["High confidence", "good"],
  medium: ["Medium confidence", "warn"],
  low: ["Low confidence", "bad"],
};
/** How far to trust a result (engine/confidence.js), and what would make the next video better. */
export function Confidence({ c }) {
  if (!c) return null;
  const [title, tone] = TRUST[c.level];
  return (
    <section className={`d-card d-trust ${tone}`} aria-label="How sure the app is">
      <h2>
        <i aria-hidden="true" />
        {title}
      </h2>
      {c.reasons.length ? (
        <ul>
          {c.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : (
        <p>Clear video, filmed from the right place.</p>
      )}
    </section>
  );
}

/** What a drill needs, as chips. Shows nothing without gear. */
export function Gear({ gear, label = "You need", big }) {
  if (!gear?.length) return null;
  return (
    <div className={`d-chips ${big ? "big" : ""}`}>
      {label && <span className="lbl">{label}</span>}
      {gear.map((g) => (
        <span key={g} className="d-chip">
          {gearLabel(g)}
        </span>
      ))}
    </div>
  );
}

/** Big numbers side by side. items: [[number, label], ...]. */
export function Stats({ items, small }) {
  return (
    <div className={`d-stats ${small ? "small" : ""}`}>
      {items.flatMap(([n, l], i) => [
        i > 0 && <i key={`s${i}`} aria-hidden="true" />,
        <div key={l}>
          <b>{n}</b>
          <span>{l}</span>
        </div>,
      ])}
    </div>
  );
}

/** Right on the left (a little wider), wrong on the right with a red ring. Drawings keep fixed sizes. */
export function Pair({
  d,
  height = 230,
  img = [168, 206],
  img2 = [146, 196],
  wrongCap,
  capClass = "",
  even,
}) {
  const g = d?.diagram;
  if (!g) return null;
  return (
    <div className={`d-pair ${even ? "even" : ""}`}>
      <figure>
        <div className="d-panel" style={{ height }}>
          <img src={g.right} alt={`Right: ${g.right_caption}`} style={{ width: img[0], height: img[1] }} />
        </div>
        <figcaption className={`d-cap good ${capClass}`}>
          <span aria-hidden="true">✓</span>
          {g.right_caption}
        </figcaption>
      </figure>
      {g.wrong && (
        <figure>
          <div className="d-panel wrong" style={{ height }}>
            <img
              src={g.wrong}
              alt={`Wrong: ${g.wrong_caption}`}
              style={{ width: img2[0], height: img2[1] }}
            />
          </div>
          <figcaption className={`d-cap bad ${capClass}`}>
            <span aria-hidden="true">✕</span>
            {wrongCap || g.wrong_caption}
          </figcaption>
        </figure>
      )}
    </div>
  );
}

/** The small picture in a list row: a drill's drawing, or an icon by name. */
export function Thumb({ d, icon }) {
  if (icon)
    return (
      <span className={`d-ico lg ${icon === "camera" ? "flag" : ""}`} aria-hidden="true">
        {ICONS[icon]}
      </span>
    );
  return (
    <span className="d-thumb" aria-hidden="true">
      {d?.diagram && <img src={d.diagram.right} alt="" />}
    </span>
  );
}

/** A scrolling screen with an optional pinned bar. rise: the rise-in animation for its blocks. */
export function Screen({ children, pinned, rise = true, className = "", scrollRef, style }) {
  return (
    <div className="d-screen">
      <div ref={scrollRef} style={style} className={`d-scroll ${rise ? "d-rise" : ""} ${className}`}>
        {children}
      </div>
      {pinned && <div className="d-pinned">{pinned}</div>}
    </div>
  );
}

/** Fetch helper: {data, error, reload}. error.offline = the computer can't be reached. */
export function useLoad(fn, deps) {
  const [st, setSt] = useState({ data: null, error: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setSt({ data: null, error: null });
    fn()
      .then((data) => alive && setSt({ data, error: null }))
      .catch((e) => {
        if (!alive) return;
        e.offline = e instanceof TypeError || /Failed to fetch|NetworkError|Load failed/.test(e.message);
        setSt({ data: null, error: e });
      });
    return () => {
      alive = false;
    };
  }, [...deps, n]);
  return { ...st, reload: () => setN((x) => x + 1) };
}

/** The card for when the computer running the engine can't be reached. */
export function Offline({ onRetry }) {
  return (
    <section className="d-card" style={{ display: "flex", flexDirection: "column", gap: 14, padding: 24 }}>
      <Mascot pose="oops" size={84} style={{ alignSelf: "flex-start" }} />
      <h2 className="d-h24">Can't reach your computer</h2>
      <p className="d-body">Check it's on and Swing Analyzer is running.</p>
      <button className="d-btn h52" style={{ fontWeight: 800 }} onClick={onRetry}>
        Try again
      </button>
    </section>
  );
}

/** What went wrong, with "Try again" when onRetry is given. */
export function ErrorCard({ error, onRetry }) {
  if (error?.offline) return <Offline onRetry={onRetry} />;
  return (
    <section className="d-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Mascot pose="think" size={84} style={{ alignSelf: "flex-start" }} />
      <h2 className="d-h24">Something went wrong</h2>
      <p className="d-body">{String(error?.message || error)}</p>
      {onRetry && (
        <button className="d-btn h52" onClick={onRetry}>
          Try again
        </button>
      )}
    </section>
  );
}

export const Shim = ({ w = "100%", h = 12, r = 8 }) => (
  <i className="d-shim" style={{ width: w, height: h, borderRadius: r }} />
);
/** Grey shapes in place of a screen that is still loading. */
export function SkeletonList() {
  return (
    <>
      <Shim w="60%" h={34} r={10} />
      <section
        className="d-card"
        aria-label="Loading"
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
      >
        <Shim w={90} />
        <Shim w="85%" h={30} />
        <Shim w="60%" h={30} />
        <Shim h={52} r={999} />
      </section>
      <div className="d-tiles3">
        <Shim h={112} r={20} />
        <Shim h={112} r={20} />
        <Shim h={112} r={20} />
      </div>
    </>
  );
}

/**
 * Horizontal pages (First run, Learn): one track, a drag follows the finger past 8 px, rubber band
 * at the ends, 50 px changes page.
 */
export function usePager(count) {
  const [page, setPage] = useState(0);
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const x0 = useRef(null),
    dragging = useRef(false);
  const go = (n) => {
    setPage(Math.max(0, Math.min(count - 1, n)));
    setDx(0);
    setDrag(false);
    dragging.current = false;
  };
  let d = dx;
  if ((page === 0 && d > 0) || (page === count - 1 && d < 0)) d /= 3;
  const handlers = {
    onPointerDown: (e) => {
      if (e.target.closest("button, a, input")) return;
      x0.current = e.clientX;
    },
    onPointerMove: (e) => {
      if (x0.current === null) return;
      const v = e.clientX - x0.current;
      if (dragging.current || Math.abs(v) > 8) {
        dragging.current = true;
        setDrag(true);
        setDx(v);
      }
    },
    onPointerUp: (e) => {
      if (x0.current === null) return;
      const v = e.clientX - x0.current;
      x0.current = null;
      if (!dragging.current) return;
      if (v < -50) go(page + 1);
      else if (v > 50) go(page - 1);
      else go(page);
    },
  };
  handlers.onPointerCancel = handlers.onPointerUp;
  return { page, go, handlers, drag, dx: d };
}

/** The sliding strip of pages. pager: from usePager; children: one element per page. */
export function PagerTrack({ pager, children }) {
  const ref = useRef(null);
  const [step, setStep] = useState(390);
  useEffect(() => {
    const f = () => {
      const p = ref.current?.firstChild;
      if (p) setStep(p.getBoundingClientRect().width + 48);
    };
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  return (
    <div className="d-pager">
      <div
        ref={ref}
        className={`d-track ${pager.drag ? "drag" : ""}`}
        style={{ transform: `translateX(${-pager.page * step + pager.dx}px)` }}
      >
        {children}
      </div>
    </div>
  );
}

/** One dot per page, and the way to jump to it. names: what a screen reader calls each page. */
export function Dots({ pager, names }) {
  return (
    <div className="d-dots" role="tablist" aria-label="Pages">
      {names.map((n, i) => (
        <button
          key={n}
          role="tab"
          aria-selected={i === pager.page}
          aria-label={n}
          onClick={() => pager.go(i)}
        >
          <i />
        </button>
      ))}
    </div>
  );
}

/** Fits two non-wrapping lines to the full width (28-80 px). */
export function useFit(deps) {
  const ref = useRef(null);
  const [size, setSize] = useState(44);
  useEffect(() => {
    let cur = 44;
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      el.style.fontSize = "44px";
      const lines = el.querySelectorAll("span");
      let widest = 0;
      lines.forEach((l) => {
        widest = Math.max(widest, l.offsetWidth);
      });
      const room = el.clientWidth;
      if (!widest || !room) return;
      // and the height the box has left (short phone screens), when the parent is a flex area
      const box = el.parentElement,
        cs = box && getComputedStyle(box);
      const above = el.previousElementSibling
        ? el.previousElementSibling.offsetHeight + (parseFloat(cs.rowGap) || 0)
        : 0;
      const tall = box
        ? box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - above
        : 0;
      const byH = tall > 0 ? Math.floor(tall / (lines.length * 1.04)) : 80;
      cur = Math.max(24, Math.min(80, Math.floor((44 * room) / widest), byH));
      el.style.fontSize = `${cur}px`;
      setSize(cur);
    };
    fit();
    const t = setTimeout(fit, 300);
    window.addEventListener("resize", fit);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", fit);
    };
  }, deps);
  return [ref, size];
}

/** "Lead pocket into the bag." -> ["“Lead pocket", "into the bag.”"]: two lines, balanced by length. */
export function twoLines(cue) {
  const w = (cue || "").split(" ");
  if (w.length < 2) return [`“${cue}”`];
  let best = 1,
    diff = Infinity;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(" ").length,
      b = w.slice(i).join(" ").length;
    if (Math.abs(a - b) < diff) {
      diff = Math.abs(a - b);
      best = i;
    }
  }
  return [`“${w.slice(0, best).join(" ")}`, `${w.slice(best).join(" ")}”`];
}
