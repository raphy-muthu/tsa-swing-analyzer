// Share (#/share/<session>): a picture of the fix (card.js), and a link for a coach (coachlink.js).
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { drawCard } from "../card.js";
import { encodeSwing, linkFor, onlyNearby } from "../coachlink.js";
import { Back, ErrorCard, Screen, SkeletonList, shortDate, useLoad } from "../kit.jsx";
import { Mascot } from "../Mascot.jsx";
import { PHASE_OF } from "../photo.jsx";

/** What goes on the card: the fault worked on, or the one to fix first. */
export function cardOf(s, r) {
  const focus = r?.plan?.focus;
  const check = focus && r.check;
  const by = (key) => s.score.metrics.find((m) => m.key === key);
  const m =
    (focus && by(focus.metric)) ||
    s.score.fix_first ||
    s.score.metrics.reduce((a, x) => (x.urgency > a.urgency ? x : a));
  const phase = ["setup", "top", "impact"].includes(PHASE_OF[m.key]) ? PHASE_OF[m.key] : "impact";
  const now = check ? check.start_urgency : (m.rank_urgency ?? m.urgency);
  const panel = (label, urgency, body) => ({
    label,
    urgency,
    body,
    photo: body.images?.[phase] ? api.image(s.name, body.images[phase]) : null,
  });
  const panels = [panel(check ? "Before" : "Now", now, s)];
  if (check?.visual?.keypoints?.[phase]) panels.push(panel("After", check.urgency, check.visual));
  const done = (r?.plan?.blocks || []).filter((b, i) => r.progress[i]?.done && b.kind === "drill");
  return {
    title: focus?.label || m.label,
    date: shortDate(s.name),
    phase,
    panels,
    drill: done[0]?.steps[0]?.name ?? null,
    result: !check
      ? `Working on it: ${now} today`
      : check.passed
        ? `Goal reached: ${now} → ${check.urgency}`
        : check.urgency < now
          ? `Getting closer: ${now} → ${check.urgency}`
          : `Still working on it: ${check.urgency}`,
  };
}

/** The share screen of one session: the picture, and the link for a coach. */
export default function Share({ name }) {
  const r = useLoad(() => Promise.all([api.session(name), api.range(name).catch(() => null)]), [name]);
  const head = (
    <div className="d-head">
      <Back label="Back" />
      <h1 className="d-title">Share</h1>
    </div>
  );
  if (r.error || !r.data)
    return (
      <Screen className="top56" rise={false}>
        {head}
        {r.error ? <ErrorCard error={r.error} onRetry={r.reload} /> : <SkeletonList />}
      </Screen>
    );
  const [s, range] = r.data;
  return (
    <Screen className="top56">
      {head}
      <Card s={s} range={range} />
      <CoachLink s={s} range={range} />
    </Screen>
  );
}

function Card({ s, range }) {
  const [photos, setPhotos] = useState(false);
  const [pic, setPic] = useState(null); // {blob, url, photos}
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true,
      url;
    setError(null);
    drawCard({ ...cardOf(s, range), photos })
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setPic({ blob, url, photos });
      })
      .catch((e) => alive && setError(e));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [s, range, photos]);
  const send = async () => {
    const file = new File([pic.blob], `swing-${s.name.slice(0, 10)}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => {}); // closing the share sheet isn't an error
      return;
    }
    const a = document.createElement("a");
    a.href = pic.url;
    a.download = file.name;
    a.click();
  };
  return (
    <section className="d-section">
      <h2 className="d-h24">Your card</h2>
      {error && <ErrorCard error={error} />}
      {pic && (
        <img
          src={pic.url}
          alt="Your share card"
          style={{
            width: "100%",
            maxWidth: 300,
            alignSelf: "center",
            borderRadius: 20,
            boxShadow: "0 0 0 1px var(--edge)",
          }}
        />
      )}
      <label style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 44 }}>
        <input
          type="checkbox"
          checked={photos}
          onChange={(e) => setPhotos(e.target.checked)}
          style={{ width: 22, height: 22 }}
        />
        <span>Show my photo instead of the stick figure</span>
      </label>
      <button className="d-btn" onClick={send} disabled={pic?.photos !== photos}>
        Share or save the card
      </button>
    </section>
  );
}

function CoachLink({ s, range }) {
  const made = useLoad(() => encodeSwing(s, range).then((d) => linkFor("coach", d)), [s, range]);
  return (
    <section className="d-card d-section g14">
      <Mascot pose="coach" size={84} />
      <h2 className="d-h24">Ask a coach</h2>
      <p className="d-body">
        Send this link to a coach, parent or teammate. They see your scores and stick figure, pick a drill,
        and send a link back. No account needed.
      </p>
      {made.error ? <ErrorCard error={made.error} /> : <SendLink url={made.data} label="Send to my coach" />}
      <p className="d-fine">
        No name, photo or video is in the link. Anyone who gets the link can open it and pass it on.
      </p>
    </section>
  );
}

/** Shares a link with the phone's share sheet, else copies it, else shows it to copy by hand. */
export function SendLink({ url, label }) {
  const [state, setState] = useState(null); // copied | manual
  const send = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Swing Analyzer", url });
        return;
      } catch (e) {
        if (e.name === "AbortError") return; // closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("manual");
    }
  };
  return (
    <div className="d-section g8">
      <button className="d-btn" onClick={send} disabled={!url}>
        {label}
      </button>
      <p className="d-fine" role="status">
        {state === "copied" && "Link copied. Paste it in a message."}
        {state === "manual" && "Copy this link and send it:"}
      </p>
      {state === "manual" && (
        <textarea className="d-note" readOnly rows="3" value={url} onFocus={(e) => e.target.select()} />
      )}
      {url && onlyNearby(window.location.hostname) && (
        <p className="d-fine">
          The app is running on your own computer, so this link only opens there or on the same Wi-Fi.
        </p>
      )}
    </div>
  );
}
