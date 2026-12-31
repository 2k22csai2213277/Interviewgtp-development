import { useId, useMemo } from "react";
import { cn } from "../../lib/utils";
import "./voiceMark.css";

export type VoiceMarkState = "idle" | "listening" | "speaking";

interface VoiceMarkProps {
  size?: number;
  state?: VoiceMarkState;
  showWaves?: boolean;
  className?: string;
}

const ORB_PALETTE = ["#75CDFF", "#1F66FF", "#4740ED", "#AA6CFF", "#A5CEFF"];
const LEFT_WAVE_HEIGHTS = [10, 18, 28, 20, 36, 48, 30, 56, 40, 24];
const RIGHT_WAVE_HEIGHTS = [24, 40, 56, 30, 48, 36, 20, 28, 18, 10];

/** Signature Summit AI voice orb featuring 58 layered organic elliptical contours. */
export const VoiceMark = ({ size = 150, state = "idle", showWaves = true, className }: VoiceMarkProps) => {
  const gradId = useId();
  const coreId = useId();

  const contours = useMemo(() => {
    const groupA: Array<{
      rx: number;
      ry: number;
      rot: number;
      stroke: string;
      opacity: number;
      sw: number;
    }> = [];
    const groupB: Array<{
      rx: number;
      ry: number;
      rot: number;
      stroke: string;
      opacity: number;
      sw: number;
    }> = [];

    // 58 thin curved elliptical SVG paths forming the organic luminous sphere
    for (let i = 0; i < 58; i += 1) {
      const t = i / 57;
      const angle = i * 11.4 + Math.sin(i * 0.45) * 14;
      const rx = 56 + Math.sin(i * 0.72) * 18 + (i % 5) * 1.8;
      const ry = 28 + Math.cos(i * 0.58) * 18 + ((i + 2) % 4) * 2.1;
      const stroke = ORB_PALETTE[i % ORB_PALETTE.length];
      const opacity = 0.14 + Math.sin(t * Math.PI) * 0.24;
      const sw = i % 7 === 0 ? 1.05 : 0.72;
      const entry = { rx, ry, rot: angle, stroke, opacity, sw };
      if (i % 2 === 0) groupA.push(entry);
      else groupB.push(entry);
    }

    return { groupA, groupB };
  }, []);

  const waveScale = size / 150;
  const wrapWidth = showWaves ? Math.round(size * 2.18) : size;

  return (
    <div
      className={cn("voice-mark", className)}
      data-state={state}
      style={{ width: wrapWidth, height: size, maxWidth: "100%" }}
      aria-hidden="true"
    >
      {showWaves ? (
        <div className="voice-mark-waves">
          <div className="voice-wave-group">
            {LEFT_WAVE_HEIGHTS.map((h, i) => (
              <span
                key={`l-${i}`}
                className="voice-wave-bar"
                style={{
                  height: `${Math.max(6, Math.round(h * waveScale))}px`,
                  animationDelay: `${(i * 0.13).toFixed(2)}s`
                }}
              />
            ))}
          </div>
          <div className="voice-wave-group">
            {RIGHT_WAVE_HEIGHTS.map((h, i) => (
              <span
                key={`r-${i}`}
                className="voice-wave-bar"
                style={{
                  height: `${Math.max(6, Math.round(h * waveScale))}px`,
                  animationDelay: `${((9 - i) * 0.13 + 0.2).toFixed(2)}s`
                }}
              />
            ))}
          </div>
        </div>
      ) : null}

      <div className="voice-mark-orb" style={{ width: size, height: size }}>
        <svg viewBox="0 0 200 200" className="voice-orb-svg" fill="none">
          <defs>
            <radialGradient id={coreId} cx="46%" cy="42%" r="52%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
              <stop offset="52%" stopColor="#A5CEFF" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#4740ED" stopOpacity="0.06" />
            </radialGradient>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#75CDFF" />
              <stop offset="48%" stopColor="#1F66FF" />
              <stop offset="100%" stopColor="#AA6CFF" />
            </linearGradient>
          </defs>

          <circle cx="100" cy="100" r="82" fill={`url(#${coreId})`} />

          <g className="voice-orb-ring-a">
            {contours.groupA.map((c, idx) => (
              <ellipse
                key={`a-${idx}`}
                cx="100"
                cy="100"
                rx={c.rx}
                ry={c.ry}
                transform={`rotate(${c.rot.toFixed(1)} 100 100)`}
                stroke={idx % 6 === 0 ? `url(#${gradId})` : c.stroke}
                strokeOpacity={c.opacity.toFixed(2)}
                strokeWidth={c.sw}
              />
            ))}
          </g>

          <g className="voice-orb-ring-b">
            {contours.groupB.map((c, idx) => (
              <ellipse
                key={`b-${idx}`}
                cx="100"
                cy="100"
                rx={c.rx}
                ry={c.ry}
                transform={`rotate(${c.rot.toFixed(1)} 100 100)`}
                stroke={idx % 5 === 0 ? `url(#${gradId})` : c.stroke}
                strokeOpacity={c.opacity.toFixed(2)}
                strokeWidth={c.sw}
              />
            ))}
          </g>

          <circle cx="100" cy="100" r="30" fill="#FFFFFF" fillOpacity="0.58" />
        </svg>
      </div>
    </div>
  );
};
