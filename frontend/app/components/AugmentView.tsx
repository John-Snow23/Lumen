"use client";

import { useState } from "react";
import { scoreClass } from "../lib/score";
import type { AskResponse, Chunk, PromptPart } from "../lib/types";

const PREVIEW_CHARS = 260;

function Step({
  title,
  detail,
  state,
}: {
  title: string;
  detail: string;
  state: "done" | "stopped" | "skipped";
}) {
  const tone = {
    done: "border-emerald-500/40 text-zinc-200",
    stopped: "border-red-500/60 text-red-300",
    skipped: "border-zinc-800 text-zinc-600",
  }[state];
  return (
    <li className={`min-w-0 rounded-lg border bg-zinc-900 px-3 py-2 ${tone}`}>
      <p className="text-xs font-semibold">{title}</p>
      <p className="mt-0.5 break-words text-xs text-zinc-500">{detail}</p>
    </li>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard
          .writeText(text)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          })
          .catch(() => {});
      }}
      className="text-xs text-zinc-500 transition-colors hover:text-zinc-200"
    >
      {copied ? "✓ Kopiert" : "Kopieren"}
    </button>
  );
}

function ChunkPart({ text, chunk }: { text: string; chunk: Chunk }) {
  const [expanded, setExpanded] = useState(false);
  const content = text.trimEnd();
  const isLong = content.length > PREVIEW_CHARS;
  return (
    <div className="my-2 border-l-2 border-amber-500 bg-amber-500/5 px-3 py-2">
      <p className="mb-1 font-sans text-xs text-zinc-500">
        Distanz{" "}
        <span className={`font-mono font-semibold ${scoreClass(chunk.score)}`}>
          {chunk.score.toFixed(4)}
        </span>
      </p>
      {expanded || !isLong ? content : `${content.slice(0, PREVIEW_CHARS)} …`}
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="mt-1 block font-sans text-xs text-amber-500 hover:text-amber-400"
        >
          {expanded ? "Weniger" : `Ganze Stelle zeigen (${content.length} Zeichen)`}
        </button>
      )}
    </div>
  );
}

function UserMessage({ parts, chunks }: { parts: PromptPart[]; chunks: Chunk[] }) {
  return (
    <>
      {parts.map((part, i) => {
        if (part.type === "chunk")
          return <ChunkPart key={i} text={part.text} chunk={chunks[part.chunk]} />;
        if (part.type === "question")
          return (
            <span key={i} className="rounded bg-sky-500/15 px-1 py-0.5 text-sky-300">
              {part.text}
            </span>
          );
        return <span key={i}>{part.text}</span>;
      })}
    </>
  );
}

function PromptBox({
  label,
  copyText,
  children,
}: {
  label: string;
  copyText: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
        <h3 className="text-xs font-semibold text-zinc-400">{label}</h3>
        <CopyButton text={copyText} />
      </div>
      <div className="whitespace-pre-wrap break-words p-3 font-mono text-xs leading-relaxed text-zinc-400">
        {children}
      </div>
    </section>
  );
}

/** Shows how the answer came about: retrieval, threshold check, augmented prompt, model call. */
export function AugmentView({ result }: { result: AskResponse }) {
  const [open, setOpen] = useState(true);
  const { chunks, threshold, system_prompt, prompt_parts, model, usage, status } = result;
  const best = chunks[0]?.score;
  const passed = status !== "below_threshold";

  return (
    <div className="border-t border-zinc-800/60 pt-4">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-zinc-500">
        Augment-Einblick
      </h2>
      <ol className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Step
          title="1 Suchen"
          detail={
            chunks.length ? `${chunks.length} Stellen, beste ${best.toFixed(2)}` : "Keine Dokumente"
          }
          state={chunks.length ? "done" : "stopped"}
        />
        <Step
          title="2 Prüfen"
          detail={
            best === undefined
              ? "Nichts zu prüfen"
              : `${best.toFixed(2)} ${passed ? "≤" : ">"} Schwelle ${threshold.toFixed(2)}`
          }
          state={best === undefined ? "skipped" : passed ? "done" : "stopped"}
        />
        <Step
          title="3 Anreichern"
          detail={passed ? `${chunks.length} Stellen + Frage` : "Kein Prompt gebaut"}
          state={passed ? "done" : "skipped"}
        />
        <Step
          title="4 Antworten"
          detail={
            usage
              ? `${model}, ${usage.input_tokens} → ${usage.output_tokens} Tokens`
              : status === "no_api_key"
                ? "Kein API-Schlüssel"
                : "Modell nicht aufgerufen"
          }
          state={usage ? "done" : status === "no_api_key" ? "stopped" : "skipped"}
        />
      </ol>

      {!passed && chunks.length > 0 && (
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">
          Keine Stelle ist ähnlich genug. Lumen fragt das Modell gar nicht erst, statt es raten zu
          lassen.
        </p>
      )}

      {system_prompt && prompt_parts && (
        <>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="mt-3 text-xs text-zinc-400 transition-colors hover:text-zinc-100"
          >
            {open ? "▾" : "▸"}{" "}
            {status === "answered" ? "Genau das ging an Claude" : "Genau das ginge an Claude"}
          </button>
          {open && (
            <div className="mt-3 space-y-3">
              <PromptBox label="System-Prompt: die Regeln" copyText={system_prompt}>
                {system_prompt}
              </PromptBox>
              <PromptBox
                label="Nachricht: gefundene Stellen + Frage"
                copyText={prompt_parts.map((p) => p.text).join("")}
              >
                <UserMessage parts={prompt_parts} chunks={chunks} />
              </PromptBox>
            </div>
          )}
        </>
      )}
    </div>
  );
}
