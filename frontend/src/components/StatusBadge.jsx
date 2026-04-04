import { AlertTriangle, Trash2, HelpCircle } from "lucide-react";

export function StatusBadge({ type, confidence = 0 }) {
  const normalized = (type || "").toLowerCase();

  const configs = {
    violence: {
      bg: "bg-red-50",
      text: "text-red-700",
      border: "border-red-200",
      glow: "shadow-red-500/10",
      icon: <AlertTriangle size={14} />,
      label: "VIOLENCE",
    },
    littering: {
      bg: "bg-amber-50",
      text: "text-amber-700",
      border: "border-amber-200",
      glow: "shadow-amber-500/10",
      icon: <Trash2 size={14} />,
      label: "LITTERING",
    },
  };

  const config = configs[normalized] || {
    bg: "bg-slate-50",
    text: "text-slate-700",
    border: "border-slate-200",
    glow: "",
    icon: <HelpCircle size={14} />,
    label: (type || "UNKNOWN").toUpperCase(),
  };

  // Confidence level label
  const confLevel =
    confidence >= 0.7 ? "HIGH" : confidence >= 0.4 ? "MED" : "LOW";
  const confColor =
    confidence >= 0.7
      ? "text-emerald-600"
      : confidence >= 0.4
        ? "text-amber-600"
        : "text-red-600";

  return (
    <div className="flex items-center gap-2">
      <span
        className={`badge-shine text-[11px] font-stone px-3 py-1.5 rounded-lg tracking-wider
          border ${config.bg} ${config.text} ${config.border} shadow-sm ${config.glow}
          flex items-center gap-1.5`}
      >
        <span>{config.icon}</span>
        {config.label}
      </span>
      {confidence > 0 && (
        <span
          className={`text-[11px] font-stone ${confColor} uppercase tracking-wider`}
        >
          {confLevel}
        </span>
      )}
    </div>
  );
}
