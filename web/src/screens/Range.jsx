// Range tab: Start -> Reading your swings -> Session plan -> per block: Learn (first time) -> Do ->
// Feel sheet -> next block. The swing check block opens the camera, then the result. State lives on
// the server, so a session survives the phone locking.
//
// Each step is its own file in screens/range/. This file only decides between Start and a running Session.
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { ErrorCard, Screen, SkeletonList } from "../kit.jsx";
import { Session } from "./range/Session.jsx";
import { Start } from "./range/Start.jsx";

/** The Range tab: the running session, or the start screen when there is none. */
export default function Range({ tabBar }) {
  const [cur, setCur] = useState(undefined);
  const [error, setError] = useState(null);
  const [local, setLocal] = useState(null); // object URL of the clip just filmed (Reading screen)
  const load = () => {
    setError(null);
    api
      .rangeCurrent()
      .then((r) => setCur(r.current && !r.finished ? r.current : null))
      .catch(setError);
  };
  useEffect(load, []);
  if (error)
    return (
      <>
        <Screen rise={false}>
          <h1 className="d-title">Range</h1>
          <ErrorCard error={error} onRetry={load} />
        </Screen>
        {tabBar}
      </>
    );
  if (cur === undefined)
    return (
      <>
        <Screen rise={false}>
          <SkeletonList />
        </Screen>
        {tabBar}
      </>
    );
  if (!cur)
    return (
      <Start
        tabBar={tabBar}
        onStarted={(name, url) => {
          setLocal(url);
          setCur(name);
        }}
      />
    );
  return (
    <Session
      name={cur}
      local={local}
      tabBar={tabBar}
      onNew={() => {
        setLocal(null);
        setCur(null);
      }}
    />
  );
}

// The Do screen also opens on its own from the Drills tab (route #/do/<drill id>).
export { StandaloneDo } from "./range/Do.jsx";
