import {
  Maximize2,
  Hand,
  Zap,
  UserMinus,
  Trash2,
  Activity,
} from "lucide-react";

/**
 * Visual breakdown of the 5 heuristic signals as animated bars.
 */

const SIGNALS = [
  {
    key: "separation",
    label: "Person-Object Separation",
    icon: <Maximize2 size={14} />,
  },
  {
    key: "wrist_trajectory",
    label: "Wrist Trajectory",
    icon: <Hand size={14} />,
  },
  { key: "sudden_appear", label: "Sudden Appearance", icon: <Zap size={14} /> },
  { key: "walkaway", label: "Person Walkaway", icon: <UserMinus size={14} /> },
  { key: "no_dustbin", label: "No Dustbin Nearby", icon: <Trash2 size={14} /> },
];

function getBarColor(value) {
  if (value >= 0.7)
    return { bg: "bg-emerald-500", glow: "shadow-emerald-500/30" };
  if (value >= 0.4) return { bg: "bg-amber-500", glow: "shadow-amber-500/30" };
  if (value > 0) return { bg: "bg-red-500", glow: "shadow-red-500/30" };
  return { bg: "bg-slate-200", glow: "" };
}

export function HeuristicBreakdown({ scores = {} }) {
  if (!scores || Object.keys(scores).length === 0) {
    return (
      <div className="text-xs text-slate-500 font-stone tracking-widest italic py-3 flex items-center gap-2">
        <Activity size={14} /> No heuristic data available
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between mb-1">
        <h4 className="text-[12px] font-stone uppercase tracking-widest text-slate-500">
          Heuristic Signals
        </h4>
        <span className="text-[12px] font-stone text-indigo-600 tracking-widest">
          Combined: {((scores.combined || 0) * 100).toFixed(0)}%
        </span>
      </div>

      {SIGNALS.map(({ key, label, icon }) => {
        const value = scores[key] || 0;
        const pct = Math.round(value * 100);
        const { bg, glow } = getBarColor(value);

        return (
          <div key={key} className="group">
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-[11px] font-stone tracking-wider text-slate-500 flex items-center gap-1.5 group-hover:text-slate-800 transition-colors">
                <span className="text-sm opacity-60 group-hover:opacity-100">
                  {icon}
                </span>
                {label}
              </span>
              <span
                className={`text-[12px] font-stone tracking-widest ${
                  value >= 0.7
                    ? "text-emerald-500"
                    : value >= 0.4
                      ? "text-amber-500"
                      : "text-slate-400"
                }`}
              >
                {pct}%
              </span>
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden shadow-inner">
              <div
                className={`h-full rounded-full ${bg} shadow-sm ${glow} transition-all duration-1000 ease-out`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
