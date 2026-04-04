import { useMemo } from "react";

/**
 * Donut chart + confidence distribution visualization.
 */
export function StatsChart({ alerts = [] }) {
  const stats = useMemo(() => {
    const violence = alerts.filter((a) => a.event_type === "violence");
    const littering = alerts.filter((a) => a.event_type === "littering");

    // Confidence distribution
    const confidenceBuckets = { high: 0, medium: 0, low: 0 };
    alerts.forEach((a) => {
      const conf = a.confidence_score || 0;
      if (conf >= 0.7) confidenceBuckets.high++;
      else if (conf >= 0.4) confidenceBuckets.medium++;
      else confidenceBuckets.low++;
    });

    // Average confidence
    const avgConf =
      alerts.length > 0
        ? alerts.reduce((sum, a) => sum + (a.confidence_score || 0), 0) /
          alerts.length
        : 0;

    return {
      violenceCount: violence.length,
      litteringCount: littering.length,
      total: alerts.length,
      confidenceBuckets,
      avgConf,
    };
  }, [alerts]);

  const total = stats.total || 1; // avoid division by zero

  // Donut chart SVG math
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const violencePct = stats.violenceCount / total;
  const litteringPct = stats.litteringCount / total;

  const violenceArc = violencePct * circumference;
  const litteringArc = litteringPct * circumference;
  const emptyArc = circumference - violenceArc - litteringArc;

  return (
    <div className="p-5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-4">
        Alert Analytics
      </h3>

      <div className="grid grid-cols-2 gap-6">
        {/* Donut Chart */}
        <div className="flex flex-col items-center">
          <div className="relative" style={{ width: 130, height: 130 }}>
            <svg
              width={130}
              height={130}
              viewBox="0 0 130 130"
              className="transform -rotate-90"
            >
              {/* Background */}
              <circle
                cx="65"
                cy="65"
                r={radius}
                fill="none"
                stroke="rgba(107, 114, 128, 0.15)"
                strokeWidth="14"
              />

              {/* Violence segment */}
              <circle
                cx="65"
                cy="65"
                r={radius}
                fill="none"
                stroke="#ef4444"
                strokeWidth="14"
                strokeDasharray={`${violenceArc} ${circumference - violenceArc}`}
                strokeDashoffset="0"
                strokeLinecap="round"
                style={{
                  transition: "stroke-dasharray 1s ease",
                  filter: "drop-shadow(0 0 4px rgba(239, 68, 68, 0.4))",
                }}
              />

              {/* Littering segment */}
              <circle
                cx="65"
                cy="65"
                r={radius}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="14"
                strokeDasharray={`${litteringArc} ${circumference - litteringArc}`}
                strokeDashoffset={`${-violenceArc}`}
                strokeLinecap="round"
                style={{
                  transition: "stroke-dasharray 1s ease",
                  filter: "drop-shadow(0 0 4px rgba(245, 158, 11, 0.4))",
                }}
              />
            </svg>

            {/* Center */}
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold stat-number text-slate-800">
                {stats.total}
              </span>
              <span className="text-[10px] text-slate-500 uppercase">
                Total
              </span>
            </div>
          </div>

          {/* Legend */}
          <div className="flex gap-4 mt-3">
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full bg-red-500" />
              <span className="text-[11px] text-slate-600">
                Violence ({stats.violenceCount})
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              <span className="text-[11px] text-slate-600">
                Littering ({stats.litteringCount})
              </span>
            </div>
          </div>
        </div>

        {/* Confidence Distribution */}
        <div>
          <h4 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-3">
            Confidence Distribution
          </h4>

          <div className="space-y-3">
            {[
              {
                label: "High (≥70%)",
                count: stats.confidenceBuckets.high,
                color: "bg-emerald-500",
                glow: "shadow-emerald-500/20",
              },
              {
                label: "Medium (40-69%)",
                count: stats.confidenceBuckets.medium,
                color: "bg-amber-500",
                glow: "shadow-amber-500/20",
              },
              {
                label: "Low (<40%)",
                count: stats.confidenceBuckets.low,
                color: "bg-red-500",
                glow: "shadow-red-500/20",
              },
            ].map(({ label, count, color, glow }) => (
              <div key={label}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] text-slate-500">{label}</span>
                  <span className="text-[11px] font-mono font-semibold text-slate-700">
                    {count}
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden shadow-inner">
                  <div
                    className={`h-full rounded-full ${color} shadow-md ${glow} transition-all duration-1000`}
                    style={{
                      width: `${stats.total > 0 ? (count / stats.total) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Avg. Confidence
              </span>
              <span
                className={`text-sm font-bold ${
                  stats.avgConf >= 0.7
                    ? "text-emerald-500"
                    : stats.avgConf >= 0.4
                      ? "text-amber-500"
                      : "text-red-500"
                }`}
              >
                {(stats.avgConf * 100).toFixed(1)}%
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
