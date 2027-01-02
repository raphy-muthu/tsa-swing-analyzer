// Screens that are only downloaded when they are opened, so the first visit stays small on a phone.
// App.jsx uses it for most screens, and Analysis.jsx for the 3D view (three.js is the biggest part of the app).
import { Component, lazy, Suspense } from "react";
import { ErrorCard, Screen, SkeletonList } from "./kit.jsx";

/** Shows a card with a Reload button when a screen could not be downloaded or stopped working. */
class Catch extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return this.props.failed(whyItFailed(this.state.error));
  }
}

/** A download that failed (each browser words it differently) needs other advice than a mistake in the app. */
const whyItFailed = (error) =>
  /dynamically imported module|module script|Failed to fetch|Load failed/i.test(error?.message || "")
    ? "This part of the app didn't open. Check your internet connection, then try again."
    : "This part of the app stopped working. Your swings are still saved.";
// A failed download is remembered by the browser, so trying again means loading the page again.
const reload = () => window.location.reload();

const failedPart = (why) => <ErrorCard error={why} onRetry={reload} />;
const failedScreen = (why) => (
  <Screen className="narrow" rise={false}>
    {failedPart(why)}
  </Screen>
);
const waitingScreen = (
  <Screen className="narrow" rise={false}>
    <SkeletonList />
  </Screen>
);

/**
 * A component that is downloaded the first time it is shown.
 * @param {() => Promise<object>} load the import() of its file
 * @param {string} [name] which export to show
 * @param {{waiting?: object, wholeScreen?: boolean}} [how] what to show while it loads; wholeScreen: false for
 *   a part inside another screen
 * @returns {Function & {preload: () => Promise<void>}} the component; preload() downloads it early
 */
export function later(load, name = "default", { waiting = waitingScreen, wholeScreen = true } = {}) {
  const Part = lazy(() => load().then((m) => ({ default: m[name] })));
  const Later = (props) => (
    <Catch failed={wholeScreen ? failedScreen : failedPart}>
      <Suspense fallback={waiting}>
        <Part {...props} />
      </Suspense>
    </Catch>
  );
  // No message if this fails: the screen says so if it is opened.
  Later.preload = () =>
    load().then(
      () => {},
      () => {},
    );
  return Later;
}
