import { useState } from "react";
import { StatusBadge } from "./StatusBadge";
import { VideoPlayer } from "./VideoPlayer";
import { ConfidenceGauge } from "./ConfidenceGauge";
import { HeuristicBreakdown } from "./HeuristicBreakdown";

export function AlertCard({ alert, index = 0 }) {
  const [expanded, setExpanded] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const formattedTime = new Date(alert.timestamp).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const confidence = alert.confidence_score || 0;
  const isViolence = alert.event_type === "violence";

  return (
    <div
      className={`glass-card-light bg-white p-5 mb-4 transition-all duration-500 alert-card-enter ${
        isViolence ? "hover:border-red-300" : "hover:border-amber-300"
      }`}
      style={{ animationDelay: `${index * 80}ms` }}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <StatusBadge type={alert.event_type} confidence={confidence} />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-medium text-slate-800 leading-snug">
                {alert.summary}
              </p>
              {alert.source === "public_report" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-violet-50 text-violet-600 border border-violet-100">
                  📤 Public Report
                </span>
              )}
              {alert.analysis_status &&
                alert.analysis_status !== "completed" && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider
                  ${alert.analysis_status === "analyzing" ? "bg-indigo-50 text-indigo-600 border border-indigo-100 animate-pulse" : ""}
                  ${alert.analysis_status === "pending" ? "bg-amber-50 text-amber-600 border border-amber-100" : ""}
                  ${alert.analysis_status === "failed" ? "bg-red-50 text-red-600 border border-red-100" : ""}
                `}
                  >
                    {alert.analysis_status === "analyzing"
                      ? "🧠 Analyzing..."
                      : alert.analysis_status === "pending"
                        ? "⏳ Pending"
                        : "⚠️ Failed"}
                  </span>
                )}
            </div>
            <div className="flex items-center gap-3 mt-1">
              <span className="text-[11px] text-slate-500">
                {formattedTime}
              </span>
              {alert.camera_id && (
                <span className="text-[11px] text-slate-500 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                  {alert.camera_id === "PUBLIC_UPLOAD"
                    ? "User Upload"
                    : alert.camera_id}
                </span>
              )}
              {alert.reporter_name && alert.reporter_name !== "" && (
                <span className="text-[11px] text-slate-500 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                  By: {alert.reporter_name}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Confidence gauge (right side) */}
        <ConfidenceGauge
          value={confidence}
          size={64}
          strokeWidth={5}
          label=""
        />
      </div>

      {/* Reasoning text */}
      {alert.reasoning && (
        <div className="mt-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100">
          <p className="text-[11px] text-slate-600 leading-relaxed">
            <span className="text-indigo-600 font-semibold">AI Reasoning:</span>{" "}
            {alert.reasoning}
          </p>
        </div>
      )}

      {/* Thumbnail preview */}
      {alert.thumbnail_url && (
        <div className="mt-3 rounded-lg overflow-hidden border border-slate-200">
          <img
            src={alert.thumbnail_url}
            alt="Detection snapshot"
            className="w-full max-h-48 object-contain bg-black"
            loading="lazy"
          />
        </div>
      )}

      {/* Action buttons */}
      <div className="flex items-center gap-3 mt-3">
        <button
          onClick={() => setExpanded((prev) => !prev)}
          className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-all duration-300 ${
            expanded
              ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
              : "bg-indigo-50 text-indigo-600 hover:bg-indigo-100 hover:text-indigo-700"
          }`}
        >
          {expanded ? "✕ Hide Video" : "▶ View Footage"}
        </button>

        {alert.heuristic_scores &&
          Object.keys(alert.heuristic_scores).length > 0 && (
            <button
              onClick={() => setShowDetails((prev) => !prev)}
              className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-all duration-300 ${
                showDetails
                  ? "bg-violet-600 text-white shadow-lg shadow-violet-500/20"
                  : "bg-violet-50 text-violet-600 hover:bg-violet-100 hover:text-violet-700"
              }`}
            >
              {showDetails ? "✕ Hide Analysis" : "📊 Detection Analysis"}
            </button>
          )}
      </div>

      {/* Expandable video */}
      {expanded && (
        <div className="animate-scale-in mt-3">
          <VideoPlayer url={alert.video_url} />
        </div>
      )}

      {/* Expandable heuristic details */}
      {showDetails && (
        <div className="animate-scale-in mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
          <HeuristicBreakdown scores={alert.heuristic_scores} />
        </div>
      )}
    </div>
  );
}
