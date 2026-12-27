// The demo swings: videos in public/demo/ that let someone try the app without filming. The list is
// public/demo/demo.json: [{"file": "driver.mp4", "title": "Driver swing", "note": "Filmed at the range"}].
// While the list is empty, the app shows no demo buttons. CONTRIBUTING.md says how to add a video.
import { useEffect, useState } from "react";

let list = null; // the promise, so the file is read once

/** The demo swings, or [] when there are none. */
export function demoSwings() {
  list ??= fetch("/demo/demo.json")
    .then((r) => r.json())
    .then((d) => (Array.isArray(d) ? d.filter((x) => x?.file && x.title) : []))
    .catch(() => []);
  return list;
}

/** The demo swings for a screen: [] until they are known. */
export function useDemos() {
  const [demos, setDemos] = useState([]);
  useEffect(() => {
    let alive = true;
    demoSwings().then((d) => alive && setDemos(d));
    return () => {
      alive = false;
    };
  }, []);
  return demos;
}

/** One demo swing's video as a File, ready to upload like a filmed one. */
export async function demoFile({ file }) {
  const r = await fetch(`/demo/${encodeURIComponent(file)}`);
  const type = r.headers.get("content-type") || "";
  if (!r.ok || type.includes("html")) throw new Error("The demo swing couldn't be loaded. Try again.");
  return new File([await r.blob()], file, { type: type || "video/mp4" });
}
