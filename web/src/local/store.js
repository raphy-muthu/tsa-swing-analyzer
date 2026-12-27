// Where the browser engine keeps its data: IndexedDB in the browser, a plain Map in tests.
// Both give the same small async API, so local/server.js runs the same way in both.
//
// Tables (one IndexedDB object store each):
//   sessions  session name -> session doc (what analyze.py writes as session.json)
//   results   "<session>/<clip>" -> one swing's result (results/<clip>.json)
//   ranges    session name -> range session state (range.json)
//   images    "<session>/<file>" -> phase photo (JPEG Blob)
//   videos    "<session>/<clip>" -> {blob, lines, at}: the swing's video and body lines, for the replay (newest ones only)
//   bodies    "<session>/<clip>" -> the swing's 3D body (engine/world.js build3d)
//   kv        "history" -> [history rows], "practice" -> {seen_drills, range_ladders}

export const TABLES = ["sessions", "results", "ranges", "images", "videos", "bodies", "kv"];

/**
 * @typedef {object} Store
 * @property {(table: string, key: string) => Promise<any>} get   the value, or undefined
 * @property {(table: string, key: string, value: any) => Promise<void>} put
 * @property {(table: string, key: string) => Promise<void>} del
 * @property {(table: string) => Promise<string[]>} keys          every key in the table
 */

/** A store kept in memory (tests, and browsers that refuse IndexedDB). Values are copied in and out. */
export function memoryStore() {
  const t = Object.fromEntries(TABLES.map((n) => [n, new Map()]));
  const copy = (v) => (v === undefined || v instanceof Blob || v?.blob ? v : structuredClone(v));
  return {
    kind: "memory",
    get: async (table, key) => copy(t[table].get(key)),
    put: async (table, key, value) => void t[table].set(key, copy(value)),
    del: async (table, key) => void t[table].delete(key),
    keys: async (table) => [...t[table].keys()],
  };
}

/** A store in the browser's IndexedDB (kept between visits). */
export function idbStore(name = "swing-analyzer") {
  const opened = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 3); // 2 added "videos", 3 added "bodies"
    req.onupgradeneeded = () =>
      TABLES.filter((n) => !req.result.objectStoreNames.contains(n)).forEach((n) =>
        req.result.createObjectStore(n),
      );
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close(); // let a newer page upgrade the tables
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
  const run = (table, mode, fn) =>
    opened.then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(table, mode);
          const req = fn(tx.objectStore(table));
          tx.oncomplete = () => resolve(req?.result);
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error("Storage write was cancelled"));
        }),
    );
  return {
    kind: "indexeddb",
    get: (table, key) => run(table, "readonly", (s) => s.get(key)),
    put: (table, key, value) => run(table, "readwrite", (s) => s.put(value, key)).then(() => {}),
    del: (table, key) => run(table, "readwrite", (s) => s.delete(key)).then(() => {}),
    keys: (table) => run(table, "readonly", (s) => s.getAllKeys()).then((k) => k.map(String)),
  };
}
