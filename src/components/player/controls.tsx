"use client";
import type { CSSProperties } from "react";
import { Icon, cn } from "@/components/ui";
import { ghostOf } from "./lcd";

/**
 * Hardware-style controls for the E (player) directions. Every control is a native
 * <input type="range"> underneath: keyboard (arrows, Page Up/Down, Home/End), screen readers
 * and touch work as usual. The knob face is decoration driven by the value.
 */
export function Knob({
  label,
  ariaLabel,
  value,
  min,
  max,
  step = 1,
  suffix,
  size = "md",
  className,
  readoutIcon,
  onChange,
}: {
  label: string;
  /** Full name for assistive tech when the printed label is short. */
  ariaLabel?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix: string;
  size?: "md" | "lg";
  className?: string;
  /** Small glyph inside the LCD readout (e.g. a speaker on the master volume). */
  readoutIcon?: "speakerSolid";
  onChange: (v: number) => void;
}) {
  const turn = (value - min) / (max - min || 1);
  return (
    <label className={cn("knob", size === "lg" && "knob--lg", className)} style={{ "--turn": turn } as CSSProperties}>
      <span className="knob-label">{label}</span>
      <span className="knob-body">
        <span aria-hidden className="knob-ticks" />
        <span aria-hidden className="knob-end knob-end--min">{min}</span>
        <span aria-hidden className="knob-end knob-end--max">{max}</span>
        <span aria-hidden className="knob-face">
          <span className="knob-pointer" />
        </span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={ariaLabel}
          aria-valuetext={`${value}${suffix}`}
          onChange={(e) => onChange(Number(e.target.value))}
          className="knob-input"
        />
      </span>
      <span className="knob-readout lcd-readout">
        {readoutIcon && <Icon name={readoutIcon} size={14} className="knob-readout-icon" />}
        <span className="lcd-num tabular-nums" data-ghost={ghostOf(`${value}${suffix}`)}>
          {value}
          {suffix}
        </span>
      </span>
    </label>
  );
}

/** Analogue VU meter. Reads the CSS variable --level (0…1) set on an ancestor by the audio loop. */
export function VuMeter({ label, icon, low, high }: { label: string; icon: "micSolid" | "noteSolid"; low: string; high: string }) {
  return (
    <figure className="vu">
      <svg viewBox="0 0 120 64" aria-hidden className="vu-face">
        <path className="vu-band" d="M17.6 37.5 A49 49 0 0 1 88.8 22.4" />
        <path className="vu-band-hot" d="M88.8 22.4 A49 49 0 0 1 102.4 37.5" />
        <path className="vu-scale" d="M14 54 A50 50 0 0 1 86 18" />
        <path className="vu-scale-hot" d="M86 18 A50 50 0 0 1 106 54" />
        {Array.from({ length: 11 }, (_, i) => {
          const a = (-60 + i * 12) * (Math.PI / 180);
          const r1 = 46;
          const r2 = i % 5 === 0 ? 38 : 41;
          return (
            <line
              key={i}
              className={i >= 8 ? "vu-tick vu-tick-hot" : "vu-tick"}
              x1={60 + r1 * Math.sin(a)}
              y1={62 - r1 * Math.cos(a)}
              x2={60 + r2 * Math.sin(a)}
              y2={62 - r2 * Math.cos(a)}
            />
          );
        })}
        <g className="vu-needle">
          <line x1="60" y1="62" x2="60" y2="14" />
        </g>
        <text className="vu-num" x="33" y="49" textAnchor="middle">−20</text>
        <text className="vu-num" x="77" y="39" textAnchor="middle">0</text>
        <text className="vu-num vu-num-hot" x="88" y="49" textAnchor="middle">+3</text>
        <text className="vu-word" x="5" y="59">{low}</text>
        <text className="vu-word vu-word-hot" x="115" y="59" textAnchor="end">{high}</text>
        <g className="vu-icon" transform="translate(53 22) scale(0.58)">
          <IconPaths name={icon} />
        </g>
        <circle className="vu-pivot" cx="60" cy="62" r="4" />
      </svg>
      <figcaption className="vu-label">{label}</figcaption>
    </figure>
  );
}

/** Plain level bar for the other directions; also reads --level. */
export function LevelBar({ label }: { label: string }) {
  return (
    <div>
      <p className="mb-1 text-sm text-muted">{label}</p>
      <div className="meter-track h-2 overflow-hidden rounded-full bg-border">
        <div className="meter-fill h-full bg-success" style={{ width: "calc(var(--level, 0) * 100%)" }} />
      </div>
    </div>
  );
}

/** The same glyphs as <Icon>, as bare SVG children for use inside another SVG. */
function IconPaths({ name }: { name: "micSolid" | "noteSolid" }) {
  return name === "micSolid" ? (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor" stroke="none" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3.5" />
    </g>
  ) : (
    <path fill="currentColor" d="M9 4.5l11-2.2v13.2a3.2 3.2 0 1 1-2.2-3V6.9L11.2 8.2v9.3a3.2 3.2 0 1 1-2.2-3z" />
  );
}
