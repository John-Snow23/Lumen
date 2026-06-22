"use client";

import { useEffect, useRef, useState } from "react";

interface Props {
  ariaLabel: string;
  text: string;
}

export function InfoTooltip({ ariaLabel, text }: Props) {
  const [clicked, setClicked] = useState(false);
  const [hovered, setHovered] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const isOpen = hovered || clicked;

  useEffect(() => {
    if (!clicked) return;
    function handleDown(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setClicked(false);
      }
    }
    document.addEventListener("mousedown", handleDown);
    return () => document.removeEventListener("mousedown", handleDown);
  }, [clicked]);

  return (
    <div ref={wrapperRef} className="relative inline-flex items-center">
      <button
        type="button"
        aria-label={ariaLabel}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={() => setClicked((c) => !c)}
        className="flex h-4 w-4 items-center justify-center text-zinc-600 transition-colors hover:text-accent"
      >
        <span className="select-none text-xs leading-none" aria-hidden>
          ⓘ
        </span>
      </button>
      {isOpen && (
        <div
          role="tooltip"
          className="absolute left-5 top-0 z-30 w-72 max-w-[min(18rem,calc(100vw-2rem))] rounded-lg border border-zinc-700 bg-zinc-800 p-3 text-xs leading-relaxed text-zinc-300 shadow-xl"
        >
          {text}
        </div>
      )}
    </div>
  );
}
