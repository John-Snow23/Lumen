"use client";

import { useEffect, useRef, useState } from "react";

interface Props {
  ariaLabel: string;
  text: string;
}

const WIDTH = 288;
const MARGIN = 8;

export function InfoTooltip({ ariaLabel, text }: Props) {
  const [clicked, setClicked] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [box, setBox] = useState({ top: 0, left: 0, width: WIDTH });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isOpen = hovered || clicked;

  // Positioned against the window, because the panel around it clips its content.
  function place() {
    const button = buttonRef.current?.getBoundingClientRect();
    if (!button) return;
    const width = Math.min(WIDTH, window.innerWidth - 2 * MARGIN);
    const left = Math.min(button.left, window.innerWidth - width - MARGIN);
    setBox({ top: button.bottom + MARGIN, left: Math.max(MARGIN, left), width });
  }

  useEffect(() => {
    if (!isOpen) return;
    function close() {
      setClicked(false);
      setHovered(false);
    }
    function handleDown(e: MouseEvent) {
      if (!buttonRef.current?.contains(e.target as Node)) close();
    }
    document.addEventListener("mousedown", handleDown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", handleDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [isOpen]);

  return (
    <div className="inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        aria-label={ariaLabel}
        onMouseEnter={() => {
          place();
          setHovered(true);
        }}
        onMouseLeave={() => setHovered(false)}
        onClick={() => {
          place();
          setClicked((c) => !c);
        }}
        className="flex h-4 w-4 items-center justify-center text-zinc-600 transition-colors hover:text-accent"
      >
        <span className="select-none text-xs leading-none" aria-hidden>
          ⓘ
        </span>
      </button>
      {isOpen && (
        <div
          role="tooltip"
          style={box}
          className="fixed z-30 rounded-lg border border-zinc-700 bg-zinc-800 p-3 text-xs leading-relaxed text-zinc-300 shadow-xl"
        >
          {text}
        </div>
      )}
    </div>
  );
}
