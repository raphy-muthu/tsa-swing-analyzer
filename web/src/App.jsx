// The app shell: reads the #/ route, picks the screen, draws the tab bar (Progress / Analysis /
// Range / Drills), and shows a "New version ready" bar when the server's API version doesn't match.
import { useEffect, useState } from "react";
import "./daylight.css";
import Progress from "./screens/Progress.jsx";
import Tour from "./screens/Tour.jsx";
import * as tour from "./tour.js";
import History from "./screens/History.jsx";
import Range, { StandaloneDo } from "./screens/Range.jsx";
import Session from "./screens/Session.jsx";
import LiveCheck from "./screens/LiveCheck.jsx";
import Drills, { DrillDetail } from "./screens/Drills.jsx";
import AddSwing from "./screens/AddSwing.jsx";
import Analysis from "./screens/Analysis.jsx";
import About from "./screens/About.jsx";
import { Assign, Coach } from "./screens/Coach.jsx";
import Share from "./screens/Share.jsx";
import Tempo from "./screens/Tempo.jsx";

// Hash routes: #/  #/about (landing page)  #/history  #/welcome (opens the tour)  #/range  #/drills[/<family>]  #/drill/<id>  #/do/<id>
// #/add[/<session>] (add a swing; with a session: its progress)  #/demo (reads the first demo swing)
// #/s/<session>  #/analysis[/<session>[/<clip>]]?metric=<key>&view=compare|video|3d  #/live?metric=<key>
// #/share/<session> (a picture, and a link for a coach)  #/coach?d=  #/assign?d= (the two coach links)  #/tempo
// (#/see3d/<session>, the old 3D screen, opens Analysis on its 3D view)
function parse() {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  return {
    parts: path.split("/").filter(Boolean).map(decodeURIComponent),
    query: new URLSearchParams(query),
  };
}
function useRoute() {
  const [r, setR] = useState(parse);
  useEffect(() => {
    const on = () => {
      setR(parse());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r;
}

export const href = (...parts) => "#/" + parts.map(encodeURIComponent).join("/");
export const go = (...parts) => {
  window.location.hash = href(...parts).slice(1);
};

const TABS = [
  { key: "", label: "Progress", icon: <path d="M4 20h16M7 17v-5M12 17V7M17 17v-8" /> },
  {
    key: "analysis",
    label: "Analysis",
    icon: (
      <>
        <rect x="3.5" y="5" width="17" height="14" rx="3" />
        <path d="M10 9v6l5-3z" />
      </>
    ),
  },
  {
    key: "range",
    label: "Range",
    icon: (
      <>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
  },
  { key: "drills", label: "Drills", icon: <path d="M5 7h14M5 12h14M5 17h9" /> },
];

// Must match API_VERSION in server.py. A mismatch means the server was started before an update.
const API_VERSION = 22;

function useServerCheck() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    fetch("/api/overview")
      .then((r) => r.json())
      .then((d) => setStale(d.api_version !== API_VERSION))
      .catch(() => {});
  }, []);
  return stale;
}

export function TabBar({ tab }) {
  return (
    <nav className="d-tabbar" aria-label="Main">
      {TABS.map((t) => (
        <a
          key={t.key}
          href={`#/${t.key}`}
          className={`no-press ${tab === t.key ? "on" : ""}`}
          aria-current={tab === t.key ? "page" : undefined}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {t.icon}
          </svg>
          {t.label}
        </a>
      ))}
    </nav>
  );
}

export default function App() {
  const {
    parts: [a, b, c],
    query,
  } = useRoute();
  const stale = useServerCheck();
  // #/welcome (old first-run link) opens the tour. A brand-new browser that opens the bare address sees the
  // landing page first, and the tour once it opens the app.
  useEffect(() => {
    if (a === "welcome") tour.start();
    else if (!window.location.hash && !tour.firstRunDone()) window.location.replace("#/about");
    else if (!["about", "coach", "assign"].includes(a)) tour.startIfNew(); // a coach came for one page
  }, [a]);

  if (a === "about") return <About />;

  // Daylight screens: fixed-height shell, the tab bar in flow (hidden on full-screen steps).
  let screen = null,
    tab = "",
    bar = true;
  if (a === "welcome" || !a) screen = <Progress />;
  else if (a === "history") screen = <History />;
  else if (a === "s" && b) screen = <Session name={b} phase={query.get("phase")} />;
  else if (a === "analysis" || a === "see3d") {
    const view = a === "see3d" ? "3d" : query.get("view");
    screen = <Analysis key={`${b}/${c}`} session={b} clip={c} metric={query.get("metric")} view={view} />;
    tab = "analysis";
  } else if (a === "add" || a === "demo") {
    screen = <AddSwing session={b} demo={a === "demo"} />;
    tab = "analysis";
  } else if (a === "range") {
    screen = <Range tabBar={<TabBar tab="range" />} />;
    bar = false;
  } // Range shows the bar itself
  else if (a === "do" && b) {
    screen = <StandaloneDo id={b} />;
    bar = false;
  } else if (a === "drills") {
    screen = <Drills family={b} metric={query.get("metric")} />;
    tab = "drills";
  } else if (a === "share" && b) screen = <Share name={b} />;
  else if (a === "coach") {
    screen = <Coach data={query.get("d")} />;
    bar = false;
  } else if (a === "assign") {
    screen = <Assign data={query.get("d")} />;
    tab = "range";
  } else if (a === "tempo") {
    screen = <Tempo />;
    tab = "drills";
  } else if (a === "drill" && b) {
    screen = <DrillDetail id={b} />;
    tab = "drills";
  } else if (a !== "live") screen = <Progress />;

  if (screen) {
    return (
      <div className="d-app">
        {stale && (
          <div className="d-update" role="status">
            <span>New version ready</span>
            <button onClick={() => window.location.reload()}>Reload</button>
          </div>
        )}
        {screen}
        {bar && <TabBar tab={tab} />}
        <Tour />
      </div>
    );
  }

  // The live camera check (opened from a drill) still uses the older shell.
  const old = <LiveCheck metric={query.get("metric") || "hip_bend"} onClose={() => history.back()} />,
    otab = "drills";
  return (
    <div className="app">
      {stale && (
        <p className="stale" role="alert">
          The app was updated but the old version is still running. Double-click <b>Restart Swing Analyzer</b>{" "}
          in your swing-analyzer folder, then refresh.
        </p>
      )}
      <main className="screen">{old}</main>
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => (
          <a key={t.key} href={`#/${t.key}`} className={otab === t.key ? "on" : ""}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {t.icon}
            </svg>
            <span>{t.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
