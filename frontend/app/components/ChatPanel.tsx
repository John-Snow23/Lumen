"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import type { AskResponse } from "../lib/types";

interface Props {
  query: string;
  onQueryChange: (q: string) => void;
  onAsk: () => void;
  loading: boolean;
  askResult: AskResponse | null;
  askError: string;
}

function PromptBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
        <span className="text-xs font-semibold text-zinc-400">{label}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="text-xs text-zinc-600 transition-colors hover:text-zinc-300"
        >
          {copied ? "✓ Kopiert" : "Kopieren"}
        </button>
      </div>
      <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap break-words p-3 font-mono text-xs leading-relaxed text-zinc-400">
        {text}
      </pre>
    </div>
  );
}

export function ChatPanel({ query, onQueryChange, onAsk, loading, askResult, askError }: Props) {
  const [promptOpen, setPromptOpen] = useState(false);

  return (
    <main className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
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
                {askResult.answer}
              </ReactMarkdown>
            </div>

            {/* Sources */}
            {askResult.sources.length > 0 && (
              <p className="text-xs text-zinc-600">
                Quellen: {askResult.sources.map((p) => `S. ${p}`).join(" · ")}
              </p>
            )}

            {/* Prompt transparency */}
            <div className="border-t border-zinc-800/60 pt-4">
              <button
                type="button"
                onClick={() => setPromptOpen((o) => !o)}
                className="flex items-center gap-2 text-xs text-zinc-600 transition-colors hover:text-zinc-400"
              >
                <svg
                  className={`h-3 w-3 transition-transform duration-200 ${promptOpen ? "rotate-90" : ""}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
                An Claude gesendet
              </button>

              {promptOpen && (
                <div className="mt-3 space-y-3">
                  {askResult.system_prompt === null ? (
                    <p className="text-xs italic text-zinc-600">
                      Kein Prompt — unter dem Schwellwert abgebrochen.
                    </p>
                  ) : (
                    <>
                      <PromptBlock label="System-Prompt" text={askResult.system_prompt} />
                      <PromptBlock label="Kontext + Frage" text={askResult.user_prompt!} />
                    </>
                  )}
                </div>
              )}
            </div>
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
            className="flex-1 rounded-lg border border-zinc-700 bg-zinc-800/80 px-4 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500/20"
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
