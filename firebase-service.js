import { databasePaths, fieldPaths, firebaseConfig } from "./firebase-config.js";

let firebaseApp;
let database;
let currentReference;
let historyReference;
let currentUnsubscribe;
let historyUnsubscribe;
let firebaseApi;

function hasValue(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function isFirebaseConfigured() {
  const configReady = Object.values(firebaseConfig).every(hasValue);
  const pathsReady = hasValue(databasePaths.current) && hasValue(databasePaths.history);
  const fieldsReady = hasValue(fieldPaths.timestamp)
    && hasValue(fieldPaths.master)
    && fieldPaths.branches.length === 4
    && fieldPaths.branches.every(hasValue)
    && hasValue(fieldPaths.threshold)
    && hasValue(fieldPaths.status);

  return configReady && pathsReady && fieldsReady;
}

function readPath(source, path) {
  return path.split(".").reduce((value, part) => value?.[part], source);
}

function numericValue(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeRecord(raw, key) {
  if (!raw || typeof raw !== "object") return null;

  const branches = fieldPaths.branches.map((path) => numericValue(readPath(raw, path)));
  const master = numericValue(readPath(raw, fieldPaths.master));
  const threshold = numericValue(readPath(raw, fieldPaths.threshold));
  const timestamp = readPath(raw, fieldPaths.timestamp);
  const status = readPath(raw, fieldPaths.status);

  if (master === null || threshold === null || branches.some((value) => value === null)) return null;

  const parsedTimestamp = typeof timestamp === "number" ? timestamp : Date.parse(timestamp);
  return {
    id: key ?? String(timestamp ?? ""),
    timestamp: Number.isFinite(parsedTimestamp) ? parsedTimestamp : null,
    master,
    branches,
    totalBranches: branches.reduce((total, value) => total + value, 0),
    delta: Math.abs(master - branches.reduce((total, value) => total + value, 0)),
    threshold,
    status: status === null || status === undefined ? "" : String(status),
  };
}

function normalizeHistory(value) {
  if (Array.isArray(value)) {
    return value.map((record, index) => normalizeRecord(record, String(index))).filter(Boolean);
  }
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).map(([key, record]) => normalizeRecord(record, key)).filter(Boolean);
}

async function initializeFirebase() {
  if (firebaseDatabase) return firebaseDatabase;
  const { initializeApp, getApps } = await import("https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js");
  const { getDatabase, ref, onValue, get } = await import("https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js");
  firebaseApi = { ref, onValue, get };
  firebaseApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  firebaseDatabase = getDatabase(firebaseApp);
  currentReference = ref(firebaseDatabase, databasePaths.current);
  historyReference = ref(firebaseDatabase, databasePaths.history);
  return firebaseDatabase;
}

let firebaseDatabase;

export async function connectFirebase({ onCurrent, onHistory, onConnection }) {
  if (!isFirebaseConfigured()) {
    onConnection({ state: "waiting", configured: false, message: "Firebase belum dikonfigurasi. Menunggu data dari ESP32." });
    return () => {};
  }

  try {
    await initializeFirebase();
    currentUnsubscribe = firebaseApi.onValue(currentReference, (snapshot) => {
      const measurement = normalizeRecord(snapshot.val(), snapshot.key);
      onCurrent(measurement);
      onConnection({ state: "connected", configured: true });
    }, (error) => onConnection({ state: "error", configured: true, message: error.message }));

    historyUnsubscribe = firebaseApi.onValue(historyReference, (snapshot) => {
      onHistory(normalizeHistory(snapshot.val()));
    }, (error) => onConnection({ state: "error", configured: true, message: error.message }));
  } catch (error) {
    onConnection({ state: "error", configured: true, message: error.message });
  }

  return disconnectFirebase;
}

export async function refreshFirebase() {
  if (!isFirebaseConfigured()) return false;
  try {
    await initializeFirebase();
    const [currentSnapshot, historySnapshot] = await Promise.all([
      firebaseApi.get(currentReference),
      firebaseApi.get(historyReference),
    ]);
    return {
      current: normalizeRecord(currentSnapshot.val(), currentSnapshot.key),
      history: normalizeHistory(historySnapshot.val()),
    };
  } catch (error) {
    throw new Error(`Gagal memperbarui data Firebase: ${error.message}`);
  }
}

export function disconnectFirebase() {
  currentUnsubscribe?.();
  historyUnsubscribe?.();
  currentUnsubscribe = undefined;
  historyUnsubscribe = undefined;
}