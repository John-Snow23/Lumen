"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { SourcesPanel } from "./components/SourcesPanel";
import { ChatPanel } from "./components/ChatPanel";
import { ControlsPanel } from "./components/ControlsPanel";
import type { AskResponse, DocumentItem, UploadResult } from "./lib/types";

const API = "http://localhost:8000";
const DEFAULT_TOP_K = 5;
const DEFAULT_THRESHOLD = 0.5;

async function loadDocuments(): Promise<DocumentItem[]> {
  const res = await fetch(`${API}/documents`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail ?? `HTTP ${res.status}`);
  return data as DocumentItem[];
}

function subscribeToResize(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

export default function Home() {
  // Panel visibility
  // null = not toggled yet: open on wide screens, collapsed on narrow ones
  const isWide = useSyncExternalStore(
    subscribeToResize,
    () => window.innerWidth >= 768,
    () => true
  );
  const [leftToggled, setLeftToggled] = useState<boolean | null>(null);
  const [rightToggled, setRightToggled] = useState<boolean | null>(null);
  const leftOpen = leftToggled ?? isWide;
  const rightOpen = rightToggled ?? isWide;

  // RAG parameters
  const [topK, setTopK] = useState(DEFAULT_TOP_K);
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);

  // Chat
  const [query, setQuery] = useState("");
  const [askedQuery, setAskedQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [askResult, setAskResult] = useState<AskResponse | null>(null);
  const [askError, setAskError] = useState("");

  // Documents
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState("");

  // Upload
  const [uploadStatus, setUploadStatus] = useState<"idle" | "uploading" | "success" | "error">(
    "idle"
  );
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [uploadError, setUploadError] = useState("");

  const fetchDocuments = useCallback(
    () =>
      loadDocuments()
        .then((docs) => {
          setDocuments(docs);
          setDocsError("");
        })
        .catch((err) =>
          setDocsError(err instanceof Error ? err.message : "Fehler beim Laden der Dokumente.")
        )
        .finally(() => setDocsLoading(false)),
    []
  );

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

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
      await fetchDocuments();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload fehlgeschlagen.");
      setUploadStatus("error");
    }
  }

  async function handleDeleteDocument(source: string) {
    const res = await fetch(`${API}/documents`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { detail?: string }).detail ?? `HTTP ${res.status}`);
    }
    await fetchDocuments();
  }

  async function handleAsk() {
    const q = query.trim();
    if (!q || loading) return;
    setAskedQuery(q);
    setQuery("");
    setLoading(true);
    setAskError("");
    setAskResult(null);

    try {
      const res = await fetch(`${API}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, top_k: topK, threshold }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail ?? `HTTP ${res.status}`);
      setAskResult(data as AskResponse);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : "Anfrage fehlgeschlagen.");
      // Give the question back for a retry, unless a new one was typed meanwhile.
      setQuery((current) => current || q);
    } finally {
      setLoading(false);
    }
  }

  const isDefault = topK === DEFAULT_TOP_K && threshold === DEFAULT_THRESHOLD;

  return (
    <div className="flex h-screen flex-col bg-zinc-950 text-zinc-100">
      {/* App header */}
      <header className="flex flex-none items-center gap-3 border-b border-zinc-800 px-5 py-3">
        <span className="text-sm font-bold tracking-[0.2em] text-zinc-100">LUMEN</span>
        <span className="h-3.5 w-px bg-zinc-700" />
        <span className="text-xs text-zinc-600">RAG Assistant</span>
      </header>

      {/* Three-column layout */}
      <div className="flex flex-1 overflow-hidden">
        <SourcesPanel
          open={leftOpen}
          onToggle={() => setLeftToggled(!leftOpen)}
          documents={documents}
          docsLoading={docsLoading}
          docsError={docsError}
          onDeleteDocument={handleDeleteDocument}
          uploadStatus={uploadStatus}
          uploadResult={uploadResult}
          uploadError={uploadError}
          onUpload={uploadFile}
        />

        <ChatPanel
          query={query}
          askedQuery={askedQuery}
          onQueryChange={setQuery}
          onAsk={handleAsk}
          loading={loading}
          askResult={askResult}
          askError={askError}
        />

        <ControlsPanel
          open={rightOpen}
          onToggle={() => setRightToggled(!rightOpen)}
          topK={topK}
          onTopKChange={setTopK}
          threshold={threshold}
          onThresholdChange={setThreshold}
          isDefault={isDefault}
          onReset={() => {
            setTopK(DEFAULT_TOP_K);
            setThreshold(DEFAULT_THRESHOLD);
          }}
          askResult={askResult}
        />
      </div>
    </div>
  );
}
