import { useQueryClient } from "@tanstack/react-query";
import {
  getGetSessionQueryKey,
  getListCandidatesQueryKey,
  getGetSessionStatsQueryKey,
  customFetch,
} from "@workspace/api-client-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
type RecordNode = {
  id: number;
  sessionId: number;
  title: string;
  nodeType: string;
  summary: string;
  sourceFragment: string;
  status: string;
};
type Suggestion = {
  id: number;
  fromCandidateId: number;
  toCandidateId: number;
  status: string;
  relationshipType: string;
  summary: string;
  reviewNote: string;
};
type Data = {
  suggestions: Suggestion[];
  records: RecordNode[];
  sessions: { id: number; title: string }[];
};
async function request(url: string, method = "GET", body?: unknown) {
  return customFetch<any>(`/api${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
function Match({
  match,
  data,
  reload,
}: {
  match: Suggestion;
  data: Data;
  reload: () => Promise<void>;
}) {
  const [target, setTarget] = useState(match.toCandidateId),
    [note, setNote] = useState(match.reviewNote || ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const a = data.records.find((r) => r.id === match.fromCandidateId),
    b = data.records.find((r) => r.id === target);
  async function decide(decision: string) {
    setBusy(true);
    setError("");
    try {
      await request(`/identity-suggestions/${match.id}`, "PATCH", {
        decision,
        targetId: target,
        note,
      });
      await reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="border rounded p-3 my-3">
      <strong>
        {a?.title || "Source record unavailable"} — {match.status}
        {match.status === "accepted" ? ` (${match.relationshipType})` : ""}
      </strong>
      <p>{match.summary}</p>
      <div className="grid md:grid-cols-2 gap-4 my-2">
        {[a, b].map((r, i) => (
          <section key={i}>
            <b>
              {i === 0 ? "New record" : "Existing record"}: {r?.title}
            </b>
            <p>
              {data.sessions.find((s) => s.id === r?.sessionId)?.title} ·{" "}
              {r?.nodeType} · {r?.status}
            </p>
            <blockquote className="whitespace-pre-wrap">
              {r?.sourceFragment || "No source excerpt recorded"}
            </blockquote>
            <p>{r?.summary}</p>
            {r && (
              <a className="underline" href={`/sessions/${r.sessionId}`}>
                Review source records
              </a>
            )}
          </section>
        ))}
      </div>
      <label>
        Link to{" "}
        <select
          className="bg-background border p-1 max-w-full"
          value={target}
          onChange={(e) => setTarget(Number(e.target.value))}
        >
          {data.records
            .filter(
              (r) =>
                r.sessionId !== a?.sessionId &&
                r.nodeType === a?.nodeType &&
                r.status === "accepted",
            )
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} —{" "}
                {data.sessions.find((s) => s.id === r.sessionId)?.title}
              </option>
            ))}
        </select>
      </label>
      <label className="block my-2">
        Your reasoning / correction
        <textarea
          className="block w-full bg-background border p-2"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => decide("same_entity")}>
          Confirm same identity
        </Button>
        <Button
          disabled={busy}
          variant="outline"
          onClick={() => decide("possible_match")}
        >
          Keep as uncertain link
        </Button>
        <Button
          disabled={busy}
          variant="outline"
          onClick={() => decide("rejected")}
        >
          Dismiss
        </Button>
        <Button
          disabled={busy}
          variant="outline"
          onClick={() => decide("pending")}
        >
          Undo review
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
export function IdentityReview({
  sessionId,
  revision,
}: {
  sessionId: number;
  revision: string;
}) {
  const queryClient = useQueryClient();
  const [data, setData] = useState<Data>({
      suggestions: [],
      records: [],
      sessions: [],
    }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reviewed, setReviewed] = useState(false);
  async function reload() {
    setData(await request(`/sessions/${sessionId}/identity-suggestions`));
    await Promise.all(
      [
        getGetSessionQueryKey(sessionId),
        getListCandidatesQueryKey(sessionId),
        getGetSessionStatsQueryKey(sessionId),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  }
  useEffect(() => {
    let cancelled = false;
    request(`/sessions/${sessionId}/identity-suggestions`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, revision]);
  async function scan() {
    setBusy(true);
    setError("");
    try {
      await request(`/sessions/${sessionId}/identity-suggestions`, "POST");
      await reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="border rounded p-3 my-3"
      open={data.suggestions.some((s) => s.status === "pending")}
    >
      <summary>
        Connections to existing records (
        {data.suggestions.filter((s) => s.status === "pending").length} to
        review)
      </summary>
      <p>
        Compare with accepted records in your other Augment imports. Suggestions
        never merge records. Accept both records first, then review each link.
        Uncertain links remain uncertain.
      </p>
      <Button variant="outline" disabled={busy} onClick={scan}>
        {busy ? "Checking…" : "Check existing records again"}
      </Button>
      <label className="ml-3">
        <input
          type="checkbox"
          checked={reviewed}
          onChange={(e) => setReviewed(e.target.checked)}
        />{" "}
        Show reviewed matches
      </label>
      {error && <p role="alert">{error}</p>}
      {data.suggestions
        .filter((s) => reviewed || s.status === "pending")
        .map((m) => (
          <Match
            key={m.id + ":" + m.status}
            match={m}
            data={data}
            reload={reload}
          />
        ))}
      {!data.suggestions.length && (
        <p>
          No matches found. New imports are checked automatically; check again
          after accepting records in other imports.
        </p>
      )}
    </details>
  );
}
