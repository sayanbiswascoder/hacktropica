import { useMemo } from "react";

/**
 * Circular SVG gauge showing confidence percentage.
 * Color transitions: red → yellow → green based on value.
 */
export function ConfidenceGauge({
  value = 0,
  size = 80,
  strokeWidth = 6,
  label = "Confidence",
}) {
  const normalizedValue = Math.max(0, Math.min(1, value));
  const percentage = Math.round(normalizedValue * 100);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - normalizedValue * circumference;

  const color = useMemo(() => {
    if (normalizedValue >= 0.7)
      return {
        stroke: "#10b981",
        glow: "rgba(16, 185, 129, 0.4)",
        label: "HIGH",
      };
    if (normalizedValue >= 0.4)
      return {
        stroke: "#f59e0b",
        glow: "rgba(245, 158, 11, 0.4)",
        label: "MED",
      };
    return { stroke: "#ef4444", glow: "rgba(239, 68, 68, 0.4)", label: "LOW" };
  }, [normalizedValue]);

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="transform -rotate-90">
          {/* Background circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(0, 0, 0, 0.05)"
            strokeWidth={strokeWidth}
          />
          {/* Progress circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color.stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{
              transition:
                "stroke-dashoffset 1s cubic-bezier(0.4, 0, 0.2, 1), stroke 0.5s ease",
              filter: `drop-shadow(0 0 6px ${color.glow})`,
            }}
          />
        </svg>
        {/* Center text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="text-lg font-bold stat-number"
            style={{ color: color.stroke }}
          >
            {percentage}%
          </span>
        </div>
      </div>
      <span
        className="text-[10px] font-semibold tracking-wider uppercase"
        style={{ color: color.stroke }}
      >
        {color.label}
      </span>
      <span className="text-[10px] text-slate-500">{label}</span>
    </div>
  );
}
