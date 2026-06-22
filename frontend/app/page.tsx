"use client";

import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";

const API = "http://localhost:8000";

interface Chunk {
  score: number;
  page: number;
  text: string;
  source: string;
}

interface AskResponse {
  answer: string;
  sources: number[];
  chunks: Chunk[];
}

interface UploadResult {
  filename: string;
  chunks_stored: number;
}

function scoreClass(score: number): string {
  if (score < 0.45) return "text-green-600";
  if (score <= 0.65) return "text-amber-500";
  return "text-red-500";
}

export default function Home() {
  const [uploadStatus, setUploadStatus] = useState<"idle" | "uploading" | "success" | "error">("idle");
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [askResult, setAskResult] = useState<AskResponse | null>(null);
  const [askError, setAskError] = useState("");
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  async function uploadFile(file: File) {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadStatus("error");
      setUploadError("Nur PDF-Dateien werden akzeptiert.");
      return;
    }
    setUploadStatus("uploading");
    setUploadError("");
    setUploadResult(null);

    const form = new FormData();
    form.append("file", file);

    try {
      const res = await fetch(`${API}/upload`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail ?? `HTTP ${res.status}`);
      setUploadResult(data as UploadResult);
      setUploadStatus("success");
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload fehlgeschlagen.");
      setUploadStatus("error");
    }
  }

  async function handleAsk() {
    const q = query.trim();
    if (!q || loading) return;
    setLoading(true);
    setAskError("");
    setAskResult(null);
    setInspectorOpen(false);

    try {
      const res = await fetch(`${API}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, top_k: 5, threshold: 0.5 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail ?? `HTTP ${res.status}`);
      setAskResult(data as AskResponse);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : "Anfrage fehlgeschlagen.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white px-6 py-4">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Lumen</h1>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-10 space-y-8">
        {/* PDF drop zone */}
        <section>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files[0];
              if (file) uploadFile(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer select-none rounded-xl border-2 border-dashed px-8 py-12 text-center transition-colors ${
              isDragging
                ? "border-blue-400 bg-blue-50"
                : "border-zinc-300 bg-white hover:border-zinc-400 hover:bg-zinc-50"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadFile(file);
                e.target.value = "";
              }}
            />
            <svg
              className="mx-auto mb-3 h-8 w-8 text-zinc-300"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"
              />
            </svg>
            <p className="text-sm font-medium text-zinc-600">
              {uploadStatus === "uploading" ? "Wird hochgeladen…" : "PDF hier ablegen"}
            </p>
            <p className="mt-1 text-xs text-zinc-400">oder klicken zum Auswählen</p>
          </div>

          {uploadStatus === "success" && uploadResult && (
            <p className="mt-2 text-sm text-green-700">
              ✓ {uploadResult.filename}: {uploadResult.chunks_stored} chunks gespeichert
            </p>
          )}
          {uploadStatus === "error" && (
            <p className="mt-2 text-sm text-red-600">{uploadError}</p>
          )}
        </section>

        {/* Question input */}
        <section className="flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAsk();
            }}
            placeholder="Frage stellen…"
            className="flex-1 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAsk}
            disabled={loading || !query.trim()}
            className="rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {loading ? "…" : "Fragen"}
          </button>
        </section>

        {askError && <p className="text-sm text-red-600">{askError}</p>}

        {/* Answer + Inspector */}
        {askResult && (
          <section className="space-y-3">
            {/* Answer rendered as Markdown */}
            <div className="rounded-xl border border-zinc-200 bg-white px-6 py-5 text-sm leading-relaxed text-zinc-800">
              <ReactMarkdown
                components={{
                  p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
                  h1: ({ children }) => <h1 className="mb-2 text-base font-bold text-zinc-900">{children}</h1>,
                  h2: ({ children }) => <h2 className="mb-2 text-sm font-semibold text-zinc-900">{children}</h2>,
                  h3: ({ children }) => <h3 className="mb-2 text-sm font-medium text-zinc-900">{children}</h3>,
                  ul: ({ children }) => <ul className="mb-3 list-disc pl-5">{children}</ul>,
                  ol: ({ children }) => <ol className="mb-3 list-decimal pl-5">{children}</ol>,
                  li: ({ children }) => <li className="mb-1">{children}</li>,
                  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
                  em: ({ children }) => <em className="italic">{children}</em>,
                  code: ({ children }) => (
                    <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">{children}</code>
                  ),
                }}
              >
                {askResult.answer}
              </ReactMarkdown>
            </div>

            {/* Sources */}
            {askResult.sources.length > 0 && (
              <p className="text-xs text-zinc-500">
                Quellen: {askResult.sources.map((p) => `S. ${p}`).join(" · ")}
              </p>
            )}

            {/* Retrieval Inspector */}
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
              <button
                type="button"
                onClick={() => setInspectorOpen((o) => !o)}
                className="flex w-full items-center justify-between px-5 py-3 text-left hover:bg-zinc-50"
              >
                <span className="text-sm font-medium text-zinc-700">Retrieval-Inspector</span>
                <span className="text-xs text-zinc-400">
                  {askResult.chunks.length} Chunks {inspectorOpen ? "▲" : "▼"}
                </span>
              </button>

              {inspectorOpen && (
                <ul className="divide-y divide-zinc-100 border-t border-zinc-100">
                  {askResult.chunks.map((chunk, i) => {
                    const words = chunk.text.trim().split(/\s+/);
                    const preview = words.slice(0, 30).join(" ");
                    return (
                      <li key={i} className="px-5 py-3">
                        <div className="mb-1 flex items-center gap-3">
                          <span className={`font-mono text-xs font-semibold ${scoreClass(chunk.score)}`}>
                            {chunk.score.toFixed(4)}
                          </span>
                          <span className="text-xs text-zinc-400">S. {chunk.page}</span>
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-500">
                          {preview}
                          {words.length > 30 ? " …" : ""}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
