"use client";

import { useState } from "react";
import { InfoTooltip } from "./InfoTooltip";
import { scoreClass } from "../lib/score";
import type { AskResponse } from "../lib/types";

const TOOLTIP_TOP_K =
  "Anzahl der Textstellen, die als Kontext an die KI gehen. Niedrig (1–3): präzise, fokussierte Antworten, aber Risiko, relevante Stellen zu verpassen. Hoch (8+): mehr Kontext, aber mehr Rauschen und höhere Kosten pro Frage.";

const TOOLTIP_THRESHOLD =
  "Maximale Distanz, ab der eine Textstelle noch als relevant gilt (kleiner = ähnlicher). Liegt die beste Stelle darüber, antwortet Lumen 'nichts gefunden', statt zu raten. Niedrig (~0.4): streng, nur sehr passende Treffer — verhindert Halluzination, kann aber gute Antworten abwürgen. Hoch (~0.7): nachsichtig, lässt mehr durch, riskiert aber irrelevante Antworten. In der Auswertung lagen beantwortbare Fragen bei 0.30–0.45 und themenfremde ab 0.67. Fragen zum gleichen Thema ohne Antwort überlappen (0.42–0.54).";

interface Props {
  open: boolean;
  onToggle: () => void;
  topK: number;
  onTopKChange: (v: number) => void;
  threshold: number;
  onThresholdChange: (v: number) => void;
  isDefault: boolean;
  onReset: () => void;
  askResult: AskResponse | null;
}

export function ControlsPanel({
  open,
  onToggle,
  topK,
  onTopKChange,
  threshold,
  onThresholdChange,
  isDefault,
  onReset,
  askResult,
}: Props) {
  const [inspectorOpen, setInspectorOpen] = useState(false);

  return (
    <aside
      className={`flex flex-none flex-col overflow-hidden border-l border-zinc-800 bg-zinc-900 transition-all duration-300 ease-in-out ${
        open ? "w-64" : "w-12"
      }`}
    >
      {/* Header */}
      <div className="flex flex-none items-center border-b border-zinc-800 px-2 py-3">
        <button
          type="button"
          onClick={onToggle}
          aria-label={open ? "Einstellungen-Panel schließen" : "Einstellungen-Panel öffnen"}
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
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
        {open && (
          <span className="ml-2 text-xs font-semibold uppercase tracking-widest text-zinc-500">
            Einstellungen
          </span>
        )}
      </div>

      {/* Body */}
      {open && (
        <div className="flex flex-1 flex-col overflow-y-auto">
          {/* Parameter sliders */}
          <div className="space-y-5 border-b border-zinc-800 p-4">
            {/* top_k */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-zinc-300">top_k</span>
                  <InfoTooltip ariaLabel="Erklärung top_k" text={TOOLTIP_TOP_K} />
                </div>
                <span className="font-mono text-xs font-semibold text-accent">{topK}</span>
              </div>
              <input
                type="range"
                min={1}
                max={15}
                step={1}
                value={topK}
                onChange={(e) => onTopKChange(Number(e.target.value))}
                className="w-full cursor-pointer"
              />
              <div className="mt-1 flex justify-between text-[10px] text-zinc-700">
                <span>1</span>
                <span>15</span>
              </div>
            </div>

            {/* threshold */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-zinc-300">threshold</span>
                  <InfoTooltip ariaLabel="Erklärung threshold" text={TOOLTIP_THRESHOLD} />
                </div>
                <span className="font-mono text-xs font-semibold text-accent">
                  {threshold.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={threshold}
                onChange={(e) => onThresholdChange(Number(e.target.value))}
                className="w-full cursor-pointer"
              />
              <div className="mt-1 flex justify-between text-[10px] text-zinc-700">
                <span>0.10</span>
                <span>1.00</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onReset}
              disabled={isDefault}
              className="w-full text-center text-xs text-zinc-600 transition-colors hover:text-zinc-300 disabled:cursor-default disabled:opacity-30"
            >
              Auf Standard zurücksetzen
            </button>
          </div>

          {/* Retrieval Inspector */}
          <div className="flex flex-col">
            <button
              type="button"
              onClick={() => setInspectorOpen((o) => !o)}
              className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-zinc-800/50"
            >
              <span className="text-xs font-semibold uppercase tracking-widest text-zinc-500">
                Inspector
              </span>
              <span className="text-xs text-zinc-600">
                {askResult ? askResult.chunks.length : "—"}{" "}
                {inspectorOpen ? "▲" : "▼"}
              </span>
            </button>

            {inspectorOpen && !askResult && (
              <p className="px-4 pb-3 text-xs text-zinc-600">
                Noch keine Anfrage gestellt.
              </p>
            )}

            {inspectorOpen && askResult && (
              <ul className="divide-y divide-zinc-800/60 border-t border-zinc-800">
                {askResult.chunks.map((chunk, i) => {
                  const words = chunk.text.trim().split(/\s+/);
                  const preview = words.slice(0, 30).join(" ");
                  return (
                    <li key={i} className="px-4 py-3">
                      <div className="mb-1 flex items-center gap-2">
                        <span className={`font-mono text-xs font-semibold ${scoreClass(chunk.score)}`}>
                          {chunk.score.toFixed(4)}
                        </span>
                        <span className="min-w-0 truncate text-xs text-zinc-600" title={chunk.source}>
                          S. {chunk.page} · {chunk.source}
                        </span>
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
        </div>
      )}
    </aside>
  );
}
