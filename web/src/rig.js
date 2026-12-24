import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

// Three.js stage, stick-figure rig and swing-clock helpers for the 3D view (screens/analysis/Swing3D.jsx).
// Swing data: the engine's 3D doc (swing/world.py) and the pro reference (build_pro3d.py).

export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32], [15, 19], [16, 20]];
export const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export const HEAD = 99;                         // pseudo joint id: head centre (ears)
export const EVENTS = ["address", "top", "impact", "finish"];

const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
const torsoLen = (p) => mid(p[11], p[12]).distanceTo(mid(p[23], p[24]));

// doc -> { n, fps, ev, pts[frame][joint] Vector3 (y up, metres, feet on y=0) }
export function prep(doc, refTorso) {
  const J = doc.joints, ev = doc.events || {};
  let pts = doc.frames.map((f) => {
    const a = [];
    for (let j = 0; j < J; j++) a.push(new THREE.Vector3(f[j * 3], -f[j * 3 + 1], -f[j * 3 + 2]));
    return a;
  });
  const addr = ev.address ?? 0;
  const torso = torsoLen(pts[addr]);
  const k = refTorso ? refTorso / torso : 1;          // scale to the reference body so overlays line up
  let floor = Infinity;
  for (const a of pts) for (const p of a) p.multiplyScalar(k);
  for (const a of pts) for (const j of [29, 30, 31, 32]) floor = Math.min(floor, a[j].y);
  for (const a of pts) { for (const p of a) p.y -= floor; a[HEAD] = mid(a[7], a[8]); }
  const evs = { address: addr, top: ev.top, impact: ev.impact, finish: Math.min(pts.length - 1, ev.finish ?? pts.length - 1) };
  const realFps = ev.real_fps || null;                 // known only for real-time clips (not TV slow motion)
  // club (viewer space already: y up): grip + head per frame, same scale and floor as the body
  const club = doc.club ? doc.club.map((c) => c && {
    g: new THREE.Vector3(c[0] * k, c[1] * k - floor, c[2] * k), h: new THREE.Vector3(c[3] * k, c[4] * k - floor, c[5] * k),
  }) : null;
  return { id: doc.id, player: doc.player, n: pts.length, fps: doc.fps, ev: evs, pts, torso: torso * k, club, height: doc.model_height || null, realFps };
}

// swing time s in [0,3]: 0 address, 1 top, 2 impact, 3 finish  <->  fractional frame
export function frameOf(sw, s) {
  const i = Math.max(0, Math.min(2, Math.floor(s))), u = Math.max(0, Math.min(1, s - i));
  const a = sw.ev[EVENTS[i]], b = sw.ev[EVENTS[i + 1]];
  return a + (b - a) * u;
}
export function timeOf(sw, f) {
  for (let i = 0; i < 3; i++) {
    const a = sw.ev[EVENTS[i]], b = sw.ev[EVENTS[i + 1]];
    if (f <= b || i === 2) return i + Math.max(0, Math.min(1, (f - a) / Math.max(1, b - a)));
  }
  return 3;
}
// pose at fractional frame (linear blend of neighbours)
export function poseAt(sw, f) {
  const a = Math.max(0, Math.min(sw.n - 1, Math.floor(f))), b = Math.min(sw.n - 1, a + 1), u = f - a;
  const pa = sw.pts[a], pb = sw.pts[b], out = [];
  for (const j in pa) out[j] = pa[j].clone().lerp(pb[j], u);
  if (sw.club) out.club = clubAt(sw.club[a], sw.club[b], u);
  return out;
}
// Both hands are on the club, but one camera can put them 40 cm apart in depth. Bring the palms onto the grip
// (lead hand on top); the wrists go with them and the elbows half as far. For drawing only.
export function holdClub(sw) {
  if (!sw.club) return sw;
  const pts = sw.pts.map((p, k) => {
    const c = sw.club[k];
    if (!c) return p;
    const o = p.slice(), d = c.h.clone().sub(c.g).normalize();
    for (const [elbow, wrist, palm, along] of [[13, 15, 19, -0.04], [14, 16, 20, 0.04]]) {
      const move = c.g.clone().addScaledVector(d, along).sub(p[palm]);
      o[palm] = p[palm].clone().add(move); o[wrist] = p[wrist].clone().add(move);
      o[elbow] = p[elbow].clone().addScaledVector(move, 0.5);
    }
    return o;
  });
  return { ...sw, pts, _pm: null };
}
// between two frames the club turns; it must not get shorter on the way
export function clubAt(a, b, u) {
  if (!a || !b) return a || b || null;
  const g = a.g.clone().lerp(b.g, u), da = a.h.clone().sub(a.g), db = b.h.clone().sub(b.g);
  const len = da.length() + (db.length() - da.length()) * u;
  return { g, h: g.clone().addScaledVector(da.normalize().lerp(db.normalize(), u).normalize(), len) };
}

// ---------------------------------------------------------------- stage + rigs
export const VIEWS = {
  behind: { label: "Behind", pos: [0.2, 1.1, 3.6] },
  face: { label: "Face-on", pos: [3.6, 1.1, 0] },
  above: { label: "Above", pos: [0.01, 4.4, 0.2] },
  target: { label: "Target", pos: [0.2, 1.1, -3.6] },
};

export function makeStage(el) {
  const W = el.clientWidth, H = el.clientHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.setSize(W, H);
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, W / H, 0.05, 60);
  const controls = new OrbitControls(cam, renderer.domElement);
  controls.target.set(0.1, 0.85, 0); controls.enableDamping = true;
  controls.minDistance = 0.8; controls.maxDistance = 14;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x223322, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.3); sun.position.set(2, 4, 3); scene.add(sun);
  scene.add(new THREE.GridHelper(8, 32, 0x3b5a4b, 0x1f3128));
  const setView = (k, target, zoom = 1) => {
    if (target) controls.target.set(...target);
    cam.position.set(...VIEWS[k].pos).sub(new THREE.Vector3(0.1, 0.85, 0)).multiplyScalar(zoom).add(controls.target);
    controls.update();
  };
  let raf, cb = null, last = performance.now();
  const loop = (t) => { const dt = (t - last) / 1000; last = t; cb?.(dt); controls.update(); renderer.render(scene, cam); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  const onResize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  window.addEventListener("resize", onResize);
  return {
    scene, setView, onFrame: (f) => { cb = f; },
    dispose: () => { cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); controls.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); },
  };
}

export const HEAT = { none: 0xd9e2dc, good: 0x6fd39b, warn: 0xf2c14e, bad: 0xf06a4f };

// a body: solid (heat-coloured per part) or ghost (one translucent colour)
export function makeRig(scene, { ghost = false, color = 0x8fb8ff, offset = [0, 0, 0] } = {}) {
  const group = new THREE.Group(); group.position.set(...offset); scene.add(group);
  const mat = () => ghost
    ? new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false, roughness: 0.7 })
    : new THREE.MeshStandardMaterial({ color: HEAT.none, roughness: 0.55 });
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 14), sph = new THREE.SphereGeometry(1, 18, 12);
  const bones = BONES.map(([i, j]) => { const m = new THREE.Mesh(cyl, mat()); m.userData = { i, j }; group.add(m); return m; });
  const joints = JOINTS.map((j) => { const m = new THREE.Mesh(sph, mat()); m.scale.setScalar(0.037); m.userData = { j }; group.add(m); return m; });
  const head = new THREE.Mesh(sph, mat()); head.scale.set(0.1, 0.12, 0.1); head.userData = { j: HEAD }; group.add(head);
  const neck = new THREE.Mesh(cyl, mat()); neck.userData = { i: HEAD, j: HEAD }; group.add(neck);
  // the club: grip end just above the hands, shaft, and a driver head
  const steel = (hex) => { const m = mat(); if (!ghost) { m.color.setHex(hex); m.roughness = 0.35; } else m.opacity = 0.5; return m; };
  const shaft = new THREE.Mesh(cyl, steel(0xaeb8c0)), clubhead = new THREE.Mesh(sph, steel(0x2f3a42));
  clubhead.scale.set(0.055, 0.032, 0.05); group.add(shaft, clubhead);
  const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3();
  const setBone = (m, a, b, r) => {
    tmp.subVectors(b, a); const len = tmp.length() || 1e-6;
    m.position.addVectors(a, b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(up, tmp.normalize()); m.scale.set(r, len, r);
  };
  return {
    group,
    pose(p) {
      for (const m of bones) setBone(m, p[m.userData.i], p[m.userData.j], 0.029);
      for (const m of joints) m.position.copy(p[m.userData.j]);
      head.position.copy(p[HEAD]);
      const sh = mid(p[11], p[12]); setBone(neck, sh, p[HEAD].clone().lerp(sh, 0.35), 0.035);
      shaft.visible = clubhead.visible = !!p.club;
      if (p.club) {
        const { g, h } = p.club;
        setBone(shaft, g.clone().lerp(h, -0.1), h, 0.009);
        clubhead.position.copy(h); clubhead.quaternion.copy(shaft.quaternion);
      }
    },
    // tone per joint id: {11:"bad", ...}; bones take the worse of their two ends
    heat(tones) {
      if (ghost) return;
      const rank = { none: 0, good: 1, warn: 2, bad: 3 };
      const worse = (a, b) => (rank[a] >= rank[b] ? a : b);
      const t = (j) => tones[j] || "none";
      for (const m of joints) m.material.color.setHex(HEAT[t(m.userData.j)]);
      head.material.color.setHex(HEAT[t(HEAD)]);
      neck.material.color.setHex(HEAT[t(HEAD)]);
      for (const m of bones) m.material.color.setHex(HEAT[worse(t(m.userData.i), t(m.userData.j))]);
    },
    visible(v) { group.visible = v; },
  };
}

export const jointTone = (d) => (d < 0.05 ? "good" : d < 0.12 ? "warn" : "bad");
// ---------------------------------------------------------------- the reference swing on YOUR skeleton
// People differ in size and proportions, so comparing raw joint positions mixes "different body" with
// "different swing". retarget() rebuilds the reference swing with your bone lengths and the reference's bone
// directions (same joint angles): what the perfect swing looks like in your body. Distances to it are pose only.
const dist = (p, a, b) => p[a].distanceTo(p[b]);
function bones(sw) {
  const fr = []; for (let i = 0; i < sw.n; i += Math.max(1, Math.floor(sw.n / 40))) fr.push(sw.pts[i]);
  const med = (f) => { const v = fr.map(f).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  const club = sw.club ? sw.club.filter(Boolean) : [];
  return {
    hipW: med((p) => dist(p, 23, 24)), shW: med((p) => dist(p, 11, 12)),
    torso: med((p) => mid(p[11], p[12]).distanceTo(mid(p[23], p[24]))), neck: med((p) => mid(p[11], p[12]).distanceTo(p[HEAD])),
    ua: [med((p) => dist(p, 11, 13)), med((p) => dist(p, 12, 14))], fa: [med((p) => dist(p, 13, 15)), med((p) => dist(p, 14, 16))],
    th: [med((p) => dist(p, 23, 25)), med((p) => dist(p, 24, 26))], sh: [med((p) => dist(p, 25, 27)), med((p) => dist(p, 26, 28))],
    ft: [med((p) => dist(p, 27, 31)), med((p) => dist(p, 28, 32))], hand: [med((p) => dist(p, 15, 19)), med((p) => dist(p, 16, 20))],
    club: club.length ? club.map((c) => c.g.distanceTo(c.h)).sort((a, b) => a - b)[Math.floor(club.length / 2)] : null,
  };
}
export function retarget(ref, you) {
  const B = bones(you), R = bones(ref);
  const leg = (B.th[0] + B.sh[0] + B.th[1] + B.sh[1]) / (R.th[0] + R.sh[0] + R.th[1] + R.sh[1]);
  const arm = (B.ua[0] + B.fa[0] + B.ua[1] + B.fa[1]) / (R.ua[0] + R.fa[0] + R.ua[1] + R.fa[1]);
  const dir = (a, b) => b.clone().sub(a).normalize();
  const step = (from, a, b, len) => from.clone().add(dir(a, b).multiplyScalar(len));
  const pts = ref.pts.map((p) => {
    const o = [], mh = mid(p[23], p[24]), ms = mid(p[11], p[12]);
    const root = mh.clone().multiplyScalar(leg);                      // pelvis height and travel scale with leg length
    const hd = dir(p[23], p[24]);
    o[23] = root.clone().addScaledVector(hd, -B.hipW / 2); o[24] = root.clone().addScaledVector(hd, B.hipW / 2);
    [[23, 25, 27, 31, 29, 0], [24, 26, 28, 32, 30, 1]].forEach(([h, k, a, t, he, i]) => {
      o[k] = step(o[h], p[h], p[k], B.th[i]); o[a] = step(o[k], p[k], p[a], B.sh[i]);
      o[t] = p[t].distanceTo(p[a]) > 1e-4 ? step(o[a], p[a], p[t], B.ft[i]) : o[a].clone();
      o[he] = o[a].clone();
    });
    const oms = step(root, mh, ms, B.torso), sd = dir(p[11], p[12]);
    o[11] = oms.clone().addScaledVector(sd, -B.shW / 2); o[12] = oms.clone().addScaledVector(sd, B.shW / 2);
    [[11, 13, 15, 19, 0], [12, 14, 16, 20, 1]].forEach(([s, e, w, hd_, i]) => {
      o[e] = step(o[s], p[s], p[e], B.ua[i]); o[w] = step(o[e], p[e], p[w], B.fa[i]);
      o[hd_] = p[hd_] && p[hd_].distanceTo(p[w]) > 1e-4 ? step(o[w], p[w], p[hd_], B.hand[i] || 0.08) : o[w].clone();
    });
    o[HEAD] = step(oms, ms, p[HEAD], B.neck); o[0] = o[HEAD].clone(); o[7] = o[HEAD].clone(); o[8] = o[HEAD].clone();
    return o;
  });
  let floor = Infinity;
  for (const o of pts) for (const j of [27, 28, 31, 32]) floor = Math.min(floor, o[j].y);
  for (const o of pts) for (const j in o) o[j].y -= floor;
  const L = B.club || (R.club ? R.club * arm : null);
  const club = ref.club && L ? ref.club.map((c, k) => {
    if (!c) return null;
    const p = ref.pts[k], o = pts[k];
    const g = mid(o[19], o[20]);                                       // the club is held: grip = the two palms
    return { g, h: g.clone().addScaledVector(dir(c.g, c.h), L) };
  }) : null;
  return { ...ref, pts, club, torso: B.torso, retargeted: true };
}

// ---------------------------------------------------------------- matching two swings by position, not by time
// A faster swing is not a wrong swing. Within each part (address-top, top-impact, impact-finish) progress is
// how far the hands have travelled along their own path (0..1). "You" at some moment is compared with the
// reference at the SAME progress, whatever the tempo of either swing.
function progMap(sw) {
  if (sw._pm) return sw._pm;
  const hand = (k) => {                                              // wrists midpoint, lightly smoothed
    const v = new THREE.Vector3(); let c = 0;
    for (let j = Math.max(0, k - 2); j <= Math.min(sw.n - 1, k + 2); j++) { v.add(sw.pts[j][15]).add(sw.pts[j][16]); c += 2; }
    return v.multiplyScalar(1 / c);
  };
  sw._pm = [0, 1, 2].map((i) => {
    const a = sw.ev[EVENTS[i]], b = sw.ev[EVENTS[i + 1]], cum = [0];
    let prev = hand(a);
    for (let k = a + 1; k <= b; k++) { const h = hand(k); cum.push(cum[cum.length - 1] + h.distanceTo(prev)); prev = h; }
    const tot = cum[cum.length - 1] || 1;
    return { a, b, cum: cum.map((c) => c / tot) };
  });
  return sw._pm;
}
export function progAt(sw, f) {                                      // frame -> swing progress 0..3
  const pm = progMap(sw);
  for (let i = 0; i < 3; i++) {
    const { a, b, cum } = pm[i];
    if (f <= b || i === 2) {
      const x = Math.max(0, Math.min(b - a, f - a)), k = Math.min(cum.length - 2, Math.floor(x));
      return i + cum[k] + (cum[k + 1] - cum[k]) * (x - k);
    }
  }
  return 3;
}
export function frameAtProg(sw, pr) {                                // swing progress 0..3 -> frame
  const pm = progMap(sw), i = Math.max(0, Math.min(2, Math.floor(pr))), u = Math.max(0, Math.min(1, pr - i));
  const { a, cum } = pm[i];
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= u) lo = m; else hi = m; }
  const span = cum[hi] - cum[lo];
  return a + lo + (span > 1e-9 ? (u - cum[lo]) / span : 0);
}
export const matchFrame = (you, ref, s) => frameAtProg(ref, progAt(you, frameOf(you, s)));

