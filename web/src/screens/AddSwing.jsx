// Add a swing (#/add): film or choose up to 3 swings and see them on the Analysis tab, with no range session.
// #/add/<session> shows the reading, so it survives a refresh.
import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { Back, Chev, ErrorCard, Screen, plural } from "../kit.jsx";
import { Icon } from "../icons.jsx";
import { demoFile, demoSwings, useDemos } from "../demo.js";
import { ClubPicker } from "../ClubPicker.jsx";
import { readProblem } from "../readError.js";
import SwingCam from "./SwingCam.jsx";
import { Reading } from "./range/Reading.jsx";

const MAX = 3;
const POLL_MS = 1500;
const goTo = (hash) => window.location.replace(hash); // replace: Back skips the finished steps

/** Add a swing (#/add). session: shows the progress of swings being read; demo: reads the demo swing. */
export default function AddSwing({ session, demo = false }) {
  const [local, setLocal] = useState(null); // object URL of the first video, shown while it is read
  useEffect(() => () => local && URL.revokeObjectURL(local), [local]);
  if (session) return <Progress key={session} name={session} local={local} />;
  return (
    <Choose
      startDemo={demo}
      onStarted={(name, file) => {
        setLocal(URL.createObjectURL(file));
        goTo(`#/add/${encodeURIComponent(name)}`);
      }}
    />
  );
}

function Choose({ onStarted, startDemo }) {
  const [camera, setCamera] = useState(false);
  const [pct, setPct] = useState(null); // upload progress 0..1, null = not uploading
  const [error, setError] = useState(null);
  const [club, setClub] = useState("driver"); // the pros all hit driver, so setup scores need to know
  const pick = useRef(null);
  const sending = pct != null;

  const demos = useDemos();

  const upload = async (files, demo = false) => {
    if (!files.length) return;
    if (files.length > MAX) return setError(new Error(`Pick up to ${MAX} videos at a time.`));
    setError(null);
    setPct(0);
    const f = new FormData();
    files.forEach((c) => f.append("clips", c, c.name || "swing.mp4"));
    if (demo) f.append("demo", "1");
    else f.append("club", club);
    try {
      const r = await api.upload(f, setPct, "/api/swings");
      onStarted(r.name, files[0]);
    } catch (e) {
      setError(e);
      setPct(null);
    }
  };

  const tryDemo = async (d) => {
    setError(null);
    setPct(0);
    try {
      await upload([await demoFile(d)], true);
    } catch (e) {
      setError(e);
      setPct(null);
    }
  };
  // #/demo ("Try a demo swing" on another screen) starts the first one straight away.
  useEffect(() => {
    if (startDemo) demoSwings().then(([d]) => d && tryDemo(d));
  }, [startDemo]);

  if (camera)
    return (
      <SwingCam
        label="Your swing"
        state={sending ? "saved" : null}
        error={error?.message}
        hint={sending ? `Uploading ${Math.round(pct * 100)}%` : ""}
        onClip={(clip) => upload([clip])}
        onClose={() => setCamera(false)}
      />
    );
  return (
    <Screen className="narrow top56" style={{ gap: 28 }}>
      <div className="d-head">
        <Back href="#/analysis" label="Analysis" />
        <h1 className="d-title">Add a swing</h1>
        <span className="d-sub">See the analysis without a range session</span>
      </div>
      <ClubPicker club={club} onChange={setClub} disabled={sending} />
      <section className="d-section">
        <input
          ref={pick}
          type="file"
          accept="video/*"
          multiple
          hidden
          onChange={(e) => {
            upload([...e.target.files]);
            e.target.value = ""; // so the same video can be picked again after an error
          }}
        />
        <Row
          icon="camera"
          title="Choose or film a video"
          sub={`Up to ${MAX} swings, down the line`}
          disabled={sending}
          onClick={() => pick.current.click()}
        />
        <Row
          icon="live"
          title="Swing at the camera"
          sub="Records when you swing"
          disabled={sending}
          onClick={() => {
            setError(null);
            setCamera(true);
          }}
        />
        {demos.map((d) => (
          <Row
            key={d.file}
            icon="play"
            title={`Demo: ${d.title}`}
            sub={d.note || "See how it works, no filming"}
            disabled={sending}
            onClick={() => tryDemo(d)}
          />
        ))}
        {sending && (
          <p className="d-body" role="status" style={{ margin: "4px 4px 0" }}>
            Uploading {Math.round(pct * 100)}%
          </p>
        )}
      </section>
      {error && <ErrorCard error={error} />}
    </Screen>
  );
}

function Row({ icon, title, sub, ...button }) {
  return (
    <button className="d-steprow act" {...button}>
      <span className="d-ico" aria-hidden="true">
        <Icon name={icon} />
      </span>
      <span className="d-section g2" style={{ flex: 1 }}>
        <b>{title}</b>
        <span className="d-sub">{sub}</span>
      </span>
      <Chev />
    </button>
  );
}

/** The reading of added swings: asks how far it is until it is done, then opens the analysis. */
function Progress({ name, local }) {
  const [s, setS] = useState({});
  const [error, setError] = useState(null);
  const [tries, setTries] = useState(0);
  const result = `#/analysis/${encodeURIComponent(name)}`;
  useEffect(() => {
    let timer,
      alive = true;
    const ask = async () => {
      try {
        const now = await api.addStatus(name);
        if (!alive) return;
        setS(now);
        if (now.finished && !now.skipped) return goTo(result);
        if (!now.finished && !now.failed) timer = setTimeout(ask, POLL_MS);
      } catch (e) {
        if (alive) setError(e);
      }
    };
    ask();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [name, tries]);
  if (error)
    return (
      <Screen className="narrow" rise={false}>
        <h1 className="d-title">Add a swing</h1>
        <ErrorCard
          error={error}
          onRetry={() => {
            setError(null);
            setTries(tries + 1);
          }}
        />
      </Screen>
    );
  if (s.finished && s.skipped)
    return (
      <Screen className="narrow">
        <h1 className="d-title">{plural(s.skipped, "swing")} couldn't be read</h1>
        <p className="d-body">{readProblem(s.why).text} The rest is ready.</p>
        <a className="d-btn" href={result}>
          See the analysis
        </a>
      </Screen>
    );
  return (
    <Reading s={s} local={local} gear={false} againLabel="Try another video" onAgain={() => goTo("#/add")} />
  );
}
