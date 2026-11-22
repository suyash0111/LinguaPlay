import { useCallback, useEffect, useRef, useState } from "react";

import type { BackendClient } from "../api/BackendClient";
import type { SavedVocabulary, VocabularyItem } from "../shared/vocabulary";

export function VocabularyPanel({ backend, revision = 0 }: { backend: BackendClient; revision?: number }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<VocabularyItem[] | null>(null);
  const [beforeId, setBeforeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latestRequest = useRef(0);

  const load = useCallback(async (cursor?: number) => {
    const request = ++latestRequest.current;
    setLoading(true);
    setError(null);
    try {
      const page = await backend.listVocabulary(cursor);
      if (request !== latestRequest.current) return;
      setEntries((previous) => cursor ? [...(previous ?? []), ...page.entries] : page.entries);
      setBeforeId(page.next_before_id);
    } catch (failure) {
      if (request === latestRequest.current) setError(message(failure));
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [backend]);

  useEffect(() => {
    if (!open) return;
    void load();
    const refresh = (event: { type?: string }) => {
      if (event.type === "LINGUAPLAY_VOCABULARY_SAVED") void load();
    };
    const messages = globalThis.chrome?.runtime?.onMessage;
    messages?.addListener(refresh);
    return () => messages?.removeListener(refresh);
  }, [open, load, revision]);

  return (
    <details className="card vocabulary" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Vocabulary</summary>
      {error && <p className="notice" role="status">{error}</p>}
      {error && <button className="vocabulary-button" onClick={() => void load()}>Reload vocabulary</button>}
      {loading && <p className="notice" role="status">Loading vocabulary…</p>}
      {entries?.length === 0 && <p className="notice">Save a word from its subtitle lookup to see it here.</p>}
      {entries?.length ? (
        <ul className="vocabulary-list">
          {entries.map((item) => <VocabularyCard key={item.id} item={item} backend={backend} />)}
        </ul>
      ) : null}
      {beforeId !== null && (
        <button className="vocabulary-button" disabled={loading} onClick={() => void load(beforeId)}>
          Load more words
        </button>
      )}
    </details>
  );
}

function VocabularyCard({ item, backend }: { item: VocabularyItem; backend: BackendClient }) {
  const [older, setOlder] = useState<SavedVocabulary[]>([]);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOlder = async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await backend.listVocabularyContexts(item.id, older.at(-1)?.id ?? item.id);
      setOlder((current) => [...current, ...next]);
      setMore(older.length + next.length < item.seen_count - 1 && next.length > 0);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setLoading(false);
    }
  };

  return (
    <li className="vocabulary-card">
      <div className="section-heading">
        <h3>{item.lemma ?? item.surface}</h3>
        <span className="vocabulary-count">Seen {item.seen_count}×</span>
      </div>
      <VocabularyContext entry={item} />
      {item.seen_count > 1 && (
        <details className="vocabulary-history" onToggle={(event) => {
          if (event.currentTarget.open && !older.length && !loading && !error) void loadOlder();
        }}>
          <summary>Earlier contexts</summary>
          {older.map((entry) => <VocabularyContext key={entry.id} entry={entry} />)}
          {error && <p className="notice" role="status">{error}</p>}
          {more && (
            <button className="vocabulary-button" disabled={loading} onClick={() => void loadOlder()}>
              {loading ? "Loading…" : error ? "Try again" : "Load earlier contexts"}
            </button>
          )}
        </details>
      )}
    </li>
  );
}

function VocabularyContext({ entry }: { entry: SavedVocabulary }) {
  return (
    <div className="vocabulary-context">
      <p className="vocabulary-gloss">
        <strong>{entry.surface}</strong>{entry.meanings.length ? ` · ${entry.meanings.join(" · ")}` : ""}
        {entry.meaning_source === "machine" && <span className="vocabulary-meta"> · Machine translation</span>}
      </p>
      <p lang="de">{entry.sentence}</p>
      {entry.translation && <p className="vocabulary-translation" lang="en">{entry.translation}</p>}
      <p className="vocabulary-meta">
        {entry.video_url
          ? <a href={entry.video_url} target="_blank" rel="noreferrer">{entry.video_title || entry.platform}</a>
          : <span>{entry.video_title || entry.platform}</span>}
        {` · ${entry.platform} · ${formatTimestamp(entry.timestamp_ms)} · `}
        <time dateTime={entry.saved_at}>{new Date(entry.saved_at).toLocaleDateString()}</time>
      </p>
    </div>
  );
}

function formatTimestamp(milliseconds: number): string {
  const minutes = Math.floor(milliseconds / 60_000);
  const seconds = Math.floor(milliseconds / 1000) % 60;
  const fraction = milliseconds % 1000;
  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(fraction).padStart(3, "0")}`;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Local vocabulary is unavailable. Try again.";
}
