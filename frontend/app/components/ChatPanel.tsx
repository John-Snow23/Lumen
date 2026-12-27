"use client";

import ReactMarkdown from "react-markdown";
import { AugmentView } from "./AugmentView";
import type { AskResponse } from "../lib/types";

interface Props {
  query: string;
  askedQuery: string;
  onQueryChange: (q: string) => void;
  onAsk: () => void;
  loading: boolean;
  askResult: AskResponse | null;
  askError: string;
}

export function ChatPanel({
  query,
  askedQuery,
  onQueryChange,
  onAsk,
  loading,
  askResult,
  askError,
}: Props) {
  return (
    <main className="flex flex-1 flex-col overflow-hidden bg-zinc-950 min-w-0">
      {/* Scrollable answer area */}
      <div className="flex-1 overflow-y-auto px-6 py-8">
        {!askResult && !askError && !loading && (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-zinc-600">
              Stell eine Frage zu deinen Dokumenten.
            </p>
          </div>
        )}

        {loading && (
          <div className="flex h-full items-center justify-center">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-800 border-t-amber-500" />
          </div>
        )}

        {askError && !loading && (
          <div className="mx-auto max-w-2xl rounded-lg border border-red-800/50 bg-red-900/20 px-4 py-3 text-sm text-red-400">
            {askError}
          </div>
        )}

        {askResult && !loading && (
          <div className="mx-auto max-w-2xl space-y-4">
            <p className="ml-auto w-fit max-w-[85%] break-words rounded-lg bg-zinc-800 px-4 py-2.5 text-sm text-zinc-100">
              {askedQuery}
            </p>

            {/* Answer */}
            <div className="text-sm leading-relaxed text-zinc-200">
              <ReactMarkdown
                components={{
                  p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
                  h1: ({ children }) => <h1 className="mb-2 text-base font-bold text-zinc-100">{children}</h1>,
                  h2: ({ children }) => <h2 className="mb-2 text-sm font-semibold text-zinc-100">{children}</h2>,
                  h3: ({ children }) => <h3 className="mb-1.5 text-sm font-medium text-zinc-100">{children}</h3>,
                  ul: ({ children }) => <ul className="mb-3 list-disc pl-5">{children}</ul>,
                  ol: ({ children }) => <ol className="mb-3 list-decimal pl-5">{children}</ol>,
                  li: ({ children }) => <li className="mb-1">{children}</li>,
                  strong: ({ children }) => <strong className="font-semibold text-zinc-100">{children}</strong>,
                  em: ({ children }) => <em className="italic">{children}</em>,
                  code: ({ children }) => (
                    <code className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-xs text-zinc-300">
                      {children}
                    </code>
                  ),
                }}
              >
                {askResult.answer ??
                  "**Keine Antwort: `ANTHROPIC_API_KEY` fehlt.** Trage den Schlüssel in `.env` ein und starte Lumen neu. Suche und Prompt siehst du auch ohne Schlüssel."}
              </ReactMarkdown>
            </div>

            {/* Everything that was in the prompt, not only what the answer cites */}
            {askResult.sources.length > 0 && (
              <p className="text-xs text-zinc-600">
                Kontext aus:{" "}
                {askResult.sources.map((s) => `${s.source} S. ${s.page}`).join(" · ")}
              </p>
            )}

            <AugmentView result={askResult} />
          </div>
        )}
      </div>

      {/* Fixed input bar */}
      <div className="flex-none border-t border-zinc-800 px-4 py-4">
        <div className="mx-auto flex max-w-2xl gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onAsk();
            }}
            placeholder="Frage stellen…"
            className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-800/80 px-4 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500/20"
          />
          <button
            type="button"
            onClick={onAsk}
            disabled={loading || !query.trim()}
            className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400 active:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {loading ? "…" : "Fragen"}
          </button>
        </div>
      </div>
    </main>
  );
}
