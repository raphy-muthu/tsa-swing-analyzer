// Opens every screen of the real app in a pretend browser (jsdom), with the browser engine and one real
// swing, and checks that each shows its content and passes the axe accessibility rules. Only the video
// reader is replaced, by the saved swing. Colour contrast needs real drawing, so axe can't check it here.
// Run: cd web && npm run test:screens
import { Blob as NodeBlob } from "node:buffer";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import App from "../App.jsx";
import { api } from "../api.js";
import { encodeAssignment, encodeSwing } from "../coachlink.js";
import { analyzePose } from "../engine/analyze.js";
import SWING from "../engine/__fixtures__/swing_img1384.json";
import * as P from "../engine/practice.js";
import { later } from "../Later.jsx";
import * as tour from "../tour.js";

vi.mock("../local/video.js", () => ({ analyzeVideo: (file) => readSavedSwing(file), modelUrl: (f) => f }));

/** Stands in for local/video.js: the saved real swing, or the error of a video with nobody in it. */
async function readSavedSwing(file) {
  if (file.name === "empty.mov") return { error: "no golfer found in most frames" };
  const px = SWING.px.map((f) => f.map((q) => (q[0] == null ? [NaN, NaN] : q)));
  const spot = (i) => [0.3 + (i % 5) * 0.08, 0.15 + Math.floor(i / 5) * 0.1];
  const phases = ["setup", "top", "impact"];
  const each = (f) => Object.fromEntries(phases.map((p) => [p, f(p)]));
  return {
    ...analyzePose({ px, ts: SWING.ts, W: SWING.W, ranges: P.RANGES }),
    fps: 60,
    lines: { size: [10, 10], ms: [0], points: [[]], plane: null },
    images: each((p) => new Blob([p])),
    keypoints: each(() => Array.from({ length: 33 }, (_, i) => spot(i))),
    crops: each(() => [0, 0, 10, 10]),
  };
}

const open = (hash) =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

const film = (name, path = "/api/swings") => {
  const form = new FormData();
  form.append("clips", new File(["video"], name, { type: "video/mp4" }));
  return api.upload(form, () => {}, path);
};

/** Accessibility mistakes on the page, one line each. */
async function mistakes() {
  const { violations } = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`));
}

beforeAll(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch"))); // no Mac server
  window.scrollTo = () => {};
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  Element.prototype.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  // jsdom can't draw: every canvas call does nothing, and text has no width
  const pen = new Proxy({}, { get: () => () => ({ width: 0, addColorStop() {} }), set: () => true });
  HTMLCanvasElement.prototype.getContext = () => pen;
  HTMLCanvasElement.prototype.toBlob = (done) => done(new NodeBlob(["card"]));
  vi.stubGlobal("Blob", NodeBlob); // jsdom's can't be read as a stream, which the coach links need
  URL.createObjectURL = () => "blob:test";
  URL.revokeObjectURL = () => {};
  tour.markFirstRun();
});
afterEach(() => {
  tour.finish();
  cleanup();
});

test("with no swings, the first screen says how to start", async () => {
  window.location.hash = "#/";
  render(<App />);
  expect(await screen.findByText("No swings yet")).toBeTruthy();
  expect(screen.getByText("Film my first swing").getAttribute("href")).toBe("#/range");
  expect(await mistakes()).toEqual([]);
});

test("the tour opens, goes forward, and Escape closes it", async () => {
  window.location.hash = "#/";
  render(<App />);
  fireEvent.click(await screen.findByText("Replay tour"));
  expect(await screen.findByText("Hi, I'm Dimple!")).toBeTruthy();
  expect(await mistakes()).toEqual([]);
  act(() => tour.next());
  expect(await screen.findByText("Film from behind")).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  await waitFor(() => expect(screen.queryByTestId("tour")).toBeNull());
});

test("a video with nobody in it says so", async () => {
  const { name } = await film("empty.mov");
  window.location.hash = `#/add/${name}`;
  render(<App />);
  expect(await screen.findByText("No golfer found")).toBeTruthy();
  expect(await mistakes()).toEqual([]);
});

/** Opens one address after another and collects the accessibility mistakes of each. */
async function visit(screens) {
  const problems = {};
  window.location.hash = "#/";
  render(<App />);
  for (const [hash, text] of Object.entries(screens)) {
    await open(hash);
    await waitFor(() => expect(document.querySelector('[aria-label="Loading"]'), hash).toBeNull());
    await waitFor(() => expect(document.body.textContent, hash).toMatch(text));
    expect(document.body.textContent, hash).not.toMatch(/stopped working|didn't open|went wrong/);
    const found = await mistakes();
    if (found.length) problems[hash] = found;
  }
  return problems;
}

const click = async (name) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => fireEvent.click(button));
};

test("every screen opens with a swing in the app, and is accessible", async () => {
  const { name } = await film("IMG_1384.mov");
  await waitFor(async () => expect((await api.addStatus(name)).analyzing).toBeFalsy());
  const { clip } = (await api.swings()).swings[0];
  const family = (await api.drills()).families[0];
  const session = await api.session(name);
  const metric = session.score.fix_first.key;
  const toCoach = await encodeSwing(session);
  const drill = P.ladder(P.FAMILY_OF[metric], metric, session.score.fix_first.side)[1][0].id;
  const fromCoach = await encodeAssignment({ metric, drill, rung: 1, note: "Slow.", date: "2027-01-01" });
  const problems = await visit({
    "#/": "Swing positions",
    "#/history": "Swing history",
    [`#/s/${name}`]: "AT SETUP",
    [`#/analysis/${name}/${clip}`]: "WHY IT MATTERS",
    [`#/analysis/${name}/${clip}?view=video`]: "WHY IT MATTERS",
    "#/range": "Build my session",
    "#/drills": "Drills",
    [`#/drills/${family.key}`]: "MEASURED",
    [`#/drill/${drill}`]: "DO IT",
    [`#/do/${drill}`]: "swing thought",
    "#/add": "Add a swing",
    "#/tempo": "Tempo tones",
    [`#/share/${name}`]: "Ask a coach",
    "#/about": "one thing to fix",
    [`#/coach?d=${toCoach}`]: "What should they work on?",
    "#/coach?d=broken": "This link doesn't work",
    [`#/assign?d=${fromCoach}`]: "Slow.",
  });
  expect(problems).toEqual({});
});

test("a screen that can't be downloaded says so, and a broken one says something else", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {}); // React logs the errors made here on purpose
  const Offline = later(() => Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
  const first = render(<Offline />);
  expect(await screen.findByText(/Check your internet connection/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  first.unmount();
  const Broken = later(() => Promise.resolve({ default: () => null.nothing }));
  render(<Broken />);
  expect(await screen.findByText(/stopped working/)).toBeTruthy();
  vi.mocked(console.error).mockRestore();
});

test("a drill that doesn't exist has a way back", async () => {
  window.location.hash = "#/do/no-such-drill";
  render(<App />);
  expect((await screen.findByText("See all drills")).getAttribute("href")).toBe("#/drills");
  await open("#/do/setup-reps"); // and the error doesn't stay when the next drill opens
  expect(await screen.findByText("Setup reps")).toBeTruthy();
});

test("the arrow keys move between choices, and the tab is named after the screen", async () => {
  window.location.hash = "#/range";
  render(<App />);
  const medium = await screen.findByRole("radio", { name: /Medium/ });
  medium.focus();
  fireEvent.keyDown(medium, { key: "ArrowRight" });
  const large = screen.getByRole("radio", { name: /Large/ });
  expect(large.getAttribute("aria-checked")).toBe("true");
  expect(document.activeElement).toBe(large);
  expect(document.title).toBe("Range · Swing Analyzer");
});

test("a whole range session, from the plan to the summary, with a filmed swing check", async () => {
  const { name } = await film("IMG_1384.mov", "/api/range");
  await waitFor(async () => expect((await api.range(name)).analyzing).toBe(false));
  const { plan } = await api.range(name);
  const problems = {};
  const look = async (step) => {
    const found = await mistakes();
    if (found.length) problems[step] = found;
  };
  window.location.hash = "#/range";
  render(<App />);
  await screen.findByRole("button", { name: "Start session" });
  await look("plan");
  await click("Start session");
  let checked = false;
  for (let turns = 0; turns < 30 && !screen.queryByText("BLOCKS"); turns++) {
    const on = (re) => screen.queryByRole("button", { name: re });
    if (on(/Choose a video/)) {
      await look("camera");
      const file = new File(["video"], "check.mov", { type: "video/quicktime" });
      await act(async () =>
        fireEvent.change(document.querySelector(".d-cam input"), { target: { files: [file] } }),
      );
      await screen.findByRole("button", { name: /Keep going|Back to feel work/ }, { timeout: 5000 });
      await look("result");
      checked = true;
      await click(/Keep going|Back to feel work/);
    } else if (on("Skip")) {
      await look("learn");
      await click("Skip");
    } else if (on("Skip, next block")) {
      await look("feel");
      await click("Skip, next block");
    } else {
      await screen.findByRole("button", { name: "Done, next block" });
      await look("do");
      await click("Done, next block");
    }
  }
  expect(screen.getByText("BLOCKS")).toBeTruthy();
  await look("summary");
  expect(checked).toBe(true);
  expect((await api.range(name)).progress.every((p) => p.done)).toBe(true);
  expect(plan.blocks.length).toBeGreaterThan(3);
  expect(problems).toEqual({});
});
