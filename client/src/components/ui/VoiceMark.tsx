import { useId } from "react";
import { cn } from "../../lib/utils";
import { VOICE_MARK_PATHS } from "./voiceMarkPaths";
import "./voiceMark.css";

export type VoiceMarkState = "idle" | "listening" | "speaking";

interface VoiceMarkProps {
  size?: number;
  state?: VoiceMarkState;
  showWaves?: boolean;
  className?: string;
}

const SOUND_BAR_HEIGHTS = [
  3.0, 4.8, 3.7, 4.1, 7.5, 6.0, 16.2, 15.1, 12.3, 12.1, 13.1, 35.9, 18.7, 16.0, 10.4, 4.1, 28.5, 30.7, 7.7,
  25.1, 12.2, 16.3, 46.5, 20.1, 31.3, 14.2, 20.7, 31.0, 13.8, 29.1, 15.2, 5.9, 20.8, 11.5, 48.0, 18.0, 22.1,
  25.1, 3.5, 45.4, 15.2, 12.1, 4.0, 3.2, 25.4, 36.2, 19.6, 25.6, 18.7, 28.3, 37.8, 29.4, 22.2, 6.4, 19.9,
  22.1, 10.2, 36.7, 13.1, 13.7, 28.5, 5.1, 52.6, 4.6, 15.0, 22.2, 12.6, 32.6, 14.2, 11.2, 9.0, 7.0, 18.3,
  17.8, 15.2, 7.5, 6.4, 9.6, 5.7, 4.7, 3.0
];

/** Signature Summit sculpted AI voice orb (exact 58 mathematical contour paths). */
export const VoiceMark = ({ size = 150, state = "idle", showWaves = false, className }: VoiceMarkProps) => {
  const uid = useId().replace(/:/g, "");
  const inkId = `${uid}ink`;
  const lightId = `${uid}light`;
  const curvesId = `${uid}curves`;

  const orb = (
    <svg
      viewBox="0 0 180 180"
      aria-hidden="true"
      className={cn("voice-mark", !showWaves && className)}
      data-state={state}
      style={{ width: size, height: size }}
    >
      <defs>
        <linearGradient id={inkId} x1="0" y1=".1" x2="1" y2=".8">
          <stop stopColor="#75cdff" />
          <stop offset=".35" stopColor="#1f66ff" />
          <stop offset=".62" stopColor="#4740ed" />
          <stop offset="1" stopColor="#aa6cff" />
        </linearGradient>
        <radialGradient id={lightId} cx=".38" cy=".36" r=".65">
          <stop stopColor="#fff" stopOpacity=".94" />
          <stop offset=".46" stopColor="#a5ceff" stopOpacity=".57" />
          <stop offset=".79" stopColor="#5067ff" stopOpacity=".56" />
          <stop offset="1" stopColor="#936aff" stopOpacity=".03" />
        </radialGradient>
        <g id={curvesId} stroke={`url(#${inkId})`} strokeWidth=".78" strokeOpacity=".57" fill="none">
          {VOICE_MARK_PATHS.map((p, idx) => (
            <path key={idx} d={p.d} />
          ))}
        </g>
      </defs>
      <circle cx="90" cy="90" r="76" fill={`url(#${lightId})`} />
      <g className="contour-a">
        <use href={`#${curvesId}`} />
      </g>
      <g className="contour-b">
        <use href={`#${curvesId}`} />
      </g>
    </svg>
  );

  if (!showWaves) return orb;

  const scale = size / 150;
  return (
    <div
      className={cn("soundscape", className)}
      data-state={state}
      style={{ minHeight: Math.max(96, Math.round(size * 1.03)) }}
      aria-hidden="true"
    >
      <div className="sound-bars">
        {SOUND_BAR_HEIGHTS.map((h, idx) => (
          <i
            key={idx}
            style={{
              height: `${Math.max(2.5, h * scale).toFixed(1)}px`,
              animationDelay: `${((idx % 9) * 0.14).toFixed(2)}s`
            }}
          />
        ))}
      </div>
      {orb}
    </div>
  );
};
