import fs from "node:fs/promises";
import path from "node:path";

export interface StoredSession {
  id: number;
  title: string;
  sourceType: "text" | "url" | "pdf" | "github";
  sourceText: string | null;
  sourceUrl: string | null;
  status: "pending" | "extracting" | "ready" | "failed";
  candidateCount: number;
  acceptedCount: number;
  rejectedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredCandidate {
  id: number;
  sessionId: number;
  kind: "node" | "relationship";
  nodeType: string | null;
  relationshipType: string | null;
  title: string;
  summary: string | null;
  sourceFragment: string | null;
  confidence: number;
  status: "pending" | "accepted" | "rejected";
  reviewNote: string | null;
  fromCandidateId: number | null;
  toCandidateId: number | null;
  createdAt: string;
}

interface StoreShape {
  sessions: StoredSession[];
  candidates: StoredCandidate[];
  nextSessionId: number;
  nextCandidateId: number;
}

const storePath = path.resolve(process.cwd(), ".local", "augment-store.json");
const emptyStore: StoreShape = {
  sessions: [],
  candidates: [],
  nextSessionId: 1,
  nextCandidateId: 1,
};

let queue = Promise.resolve();

function runExclusive<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.then(() => undefined, () => undefined);
  return next;
}

async function ensureStoreFile() {
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  try {
    await fs.access(storePath);
  } catch {
    await fs.writeFile(storePath, JSON.stringify(emptyStore, null, 2), "utf8");
  }
}

async function readStore(): Promise<StoreShape> {
  await ensureStoreFile();
  const raw = await fs.readFile(storePath, "utf8");
  const parsed = JSON.parse(raw) as Partial<StoreShape>;
  return {
    sessions: parsed.sessions ?? [],
    candidates: parsed.candidates ?? [],
    nextSessionId: parsed.nextSessionId ?? 1,
    nextCandidateId: parsed.nextCandidateId ?? 1,
  };
}

async function writeStore(store: StoreShape) {
  await ensureStoreFile();
  await fs.writeFile(storePath, JSON.stringify(store, null, 2), "utf8");
}

export async function listSessions(): Promise<StoredSession[]> {
  return runExclusive(async () => {
    const store = await readStore();
    return [...store.sessions].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  });
}

export async function listAllCandidates(): Promise<StoredCandidate[]> {
  return runExclusive(async () => {
    const store = await readStore();
    return [...store.candidates];
  });
}

export async function getSession(id: number): Promise<StoredSession | null> {
  return runExclusive(async () => {
    const store = await readStore();
    return store.sessions.find((session) => session.id === id) ?? null;
  });
}

export async function createSession(input: {
  title: string;
  sourceType: StoredSession["sourceType"];
  sourceText: string | null;
  sourceUrl: string | null;
}): Promise<StoredSession> {
  return runExclusive(async () => {
    const store = await readStore();
    const now = new Date().toISOString();
    const session: StoredSession = {
      id: store.nextSessionId++,
      title: input.title,
      sourceType: input.sourceType,
      sourceText: input.sourceText,
      sourceUrl: input.sourceUrl,
      status: "pending",
      candidateCount: 0,
      acceptedCount: 0,
      rejectedCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.sessions.push(session);
    await writeStore(store);
    return session;
  });
}

export async function updateSession(id: number, patch: Partial<Omit<StoredSession, "id" | "createdAt">>): Promise<StoredSession | null> {
  return runExclusive(async () => {
    const store = await readStore();
    const session = store.sessions.find((entry) => entry.id === id);
    if (!session) return null;
    Object.assign(session, patch, { updatedAt: new Date().toISOString() });
    await writeStore(store);
    return session;
  });
}

export async function deleteSession(id: number): Promise<StoredSession | null> {
  return runExclusive(async () => {
    const store = await readStore();
    const index = store.sessions.findIndex((session) => session.id === id);
    if (index === -1) return null;
    const [removed] = store.sessions.splice(index, 1);
    store.candidates = store.candidates.filter((candidate) => candidate.sessionId !== id);
    await writeStore(store);
    return removed;
  });
}

export async function listSessionCandidates(sessionId: number): Promise<StoredCandidate[]> {
  return runExclusive(async () => {
    const store = await readStore();
    return store.candidates
      .filter((candidate) => candidate.sessionId === sessionId)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  });
}

export async function getCandidate(id: number): Promise<StoredCandidate | null> {
  return runExclusive(async () => {
    const store = await readStore();
    return store.candidates.find((candidate) => candidate.id === id) ?? null;
  });
}

export async function createCandidates(
  items: Array<Omit<StoredCandidate, "id" | "createdAt">>,
): Promise<StoredCandidate[]> {
  return runExclusive(async () => {
    const store = await readStore();
    const createdAt = new Date().toISOString();
    const inserted = items.map((item) => ({
      ...item,
      id: store.nextCandidateId++,
      createdAt,
    }));
    store.candidates.push(...inserted);
    await writeStore(store);
    return inserted;
  });
}

export async function updateCandidate(
  id: number,
  patch: Partial<Omit<StoredCandidate, "id" | "sessionId" | "createdAt">>,
): Promise<StoredCandidate | null> {
  return runExclusive(async () => {
    const store = await readStore();
    const candidate = store.candidates.find((entry) => entry.id === id);
    if (!candidate) return null;
    Object.assign(candidate, patch);
    await writeStore(store);
    return candidate;
  });
}

export async function deleteCandidate(id: number): Promise<StoredCandidate | null> {
  return runExclusive(async () => {
    const store = await readStore();
    const index = store.candidates.findIndex((candidate) => candidate.id === id);
    if (index === -1) return null;
    const [removed] = store.candidates.splice(index, 1);
    await writeStore(store);
    return removed;
  });
}