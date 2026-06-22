"use client";

import { useRef, useState } from "react";
import type { DocumentItem, UploadResult } from "../lib/types";

interface Props {
  open: boolean;
  onToggle: () => void;
  documents: DocumentItem[];
  docsLoading: boolean;
  docsError: string;
  onDeleteDocument: (source: string) => Promise<void>;
  uploadStatus: "idle" | "uploading" | "success" | "error";
  uploadResult: UploadResult | null;
  uploadError: string;
  onUpload: (file: File) => Promise<void>;
}

export function SourcesPanel({
  open,
  onToggle,
  documents,
  docsLoading,
  docsError,
  onDeleteDocument,
  uploadStatus,
  uploadResult,
  uploadError,
  onUpload,
}: Props) {
  const [isDragging, setIsDragging] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deletingSource, setDeletingSource] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleDelete(source: string) {
    setDeletingSource(source);
    try {
      await onDeleteDocument(source);
    } catch {
      // error surfaces via docs list refresh; parent handles it
    } finally {
      setDeletingSource(null);
      setConfirmDelete(null);
    }
  }

  return (
    <aside
      className={`flex flex-none flex-col overflow-hidden border-r border-zinc-800 bg-zinc-900 transition-all duration-300 ease-in-out ${
        open ? "w-64" : "w-12"
      }`}
    >
      {/* Header */}
      <div className="flex flex-none items-center border-b border-zinc-800 px-2 py-3">
        <button
          type="button"
          onClick={onToggle}
          aria-label={open ? "Quellen-Panel schließen" : "Quellen-Panel öffnen"}
          className={`flex h-7 w-7 flex-none items-center justify-center rounded text-zinc-500 transition-colors hover:text-zinc-100 ${
            open ? "" : "mx-auto"
          }`}
        >
          <svg
            className={`h-4 w-4 transition-transform duration-300 ${open ? "" : "rotate-180"}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        {open && (
          <span className="ml-2 text-xs font-semibold uppercase tracking-widest text-zinc-500">
            Quellen
          </span>
        )}
      </div>

      {/* Body — only rendered when open to keep DOM clean */}
      {open && (
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-3">
          {/* Upload drop zone */}
          <div>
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
                if (file) onUpload(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer select-none rounded-lg border-2 border-dashed px-3 py-6 text-center transition-colors ${
                isDragging
                  ? "border-accent bg-accent/10"
                  : "border-zinc-700 hover:border-zinc-500"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUpload(file);
                  e.target.value = "";
                }}
              />
              <svg
                className="mx-auto mb-2 h-6 w-6 text-zinc-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m6.75 12H9m1.5-12H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"
                />
              </svg>
              <p className="text-xs font-medium text-zinc-400">
                {uploadStatus === "uploading" ? "Wird hochgeladen…" : "PDF ablegen"}
              </p>
              <p className="mt-0.5 text-xs text-zinc-600">oder klicken</p>
            </div>

            {uploadStatus === "success" && uploadResult && (
              <p className="mt-2 text-xs text-emerald-400">
                ✓ {uploadResult.filename}: {uploadResult.chunks_stored} Chunks
              </p>
            )}
            {uploadStatus === "error" && (
              <p className="mt-2 text-xs text-red-400">{uploadError}</p>
            )}
          </div>

          {/* Document list */}
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-zinc-600">
              Dokumente
            </p>

            {docsLoading && <p className="text-xs text-zinc-600">Laden…</p>}
            {docsError && <p className="text-xs text-red-400">{docsError}</p>}

            {!docsLoading && !docsError && documents.length === 0 && (
              <p className="text-xs leading-relaxed text-zinc-600">
                Noch keine Dokumente. Lade ein PDF hoch, um loszulegen.
              </p>
            )}

            <ul className="space-y-1.5">
              {documents.map((doc) => (
                <li
                  key={doc.source}
                  className="group rounded-lg bg-zinc-800/60 px-3 py-2 ring-1 ring-zinc-800"
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-zinc-200" title={doc.source}>
                        {doc.source}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {doc.chunks} Chunks · {doc.pages} Seiten
                      </p>
                    </div>

                    {confirmDelete === doc.source ? (
                      <div className="flex flex-none items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(doc.source)}
                          disabled={deletingSource === doc.source}
                          className="text-xs text-red-400 hover:text-red-300 disabled:opacity-50"
                        >
                          {deletingSource === doc.source ? "…" : "Ja"}
                        </button>
                        <span className="text-zinc-700">/</span>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(null)}
                          className="text-xs text-zinc-500 hover:text-zinc-300"
                        >
                          Nein
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(doc.source)}
                        aria-label={`${doc.source} löschen`}
                        className="flex-none pt-0.5 text-zinc-700 opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100"
                      >
                        <svg
                          className="h-3.5 w-3.5"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                          />
                        </svg>
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </aside>
  );
}
