/**
 * Interactive pipeline flow visualization showing the detection stages.
 */
export function PipelineVisualizer({ isConnected = false }) {
  const stages = [
    {
      label: 'YOLOv8m',
      sublabel: 'Medium',
      color: 'from-emerald-500 to-emerald-600',
      borderColor: 'border-emerald-500/30',
      dotColor: 'bg-emerald-400',
      icon: '🔍',
    },
    {
      label: 'ByteTrack',
      sublabel: 'Tracking',
      color: 'from-emerald-500 to-emerald-600',
      borderColor: 'border-emerald-500/30',
      dotColor: 'bg-emerald-400',
      icon: '📌',
    },
    {
      label: 'Pose Est.',
      sublabel: 'Skeleton',
      color: 'from-cyan-500 to-cyan-600',
      borderColor: 'border-cyan-500/30',
      dotColor: 'bg-cyan-400',
      icon: '🦴',
    },
    {
      label: 'Heuristics',
      sublabel: '5-Signal',
      color: 'from-violet-500 to-violet-600',
      borderColor: 'border-violet-500/30',
      dotColor: 'bg-violet-400',
      icon: '🧠',
    },
    {
      label: 'LLaVA LLM',
      sublabel: 'Verification',
      color: 'from-purple-500 to-purple-600',
      borderColor: 'border-purple-500/30',
      dotColor: 'bg-purple-400',
      icon: '🤖',
    },
    {
      label: 'Dashboard',
      sublabel: isConnected ? 'Live' : 'Offline',
      color: isConnected ? 'from-indigo-500 to-indigo-600' : 'from-gray-600 to-gray-700',
      borderColor: isConnected ? 'border-indigo-500/30' : 'border-gray-600/30',
      dotColor: isConnected ? 'bg-indigo-400' : 'bg-gray-500',
      icon: '📊',
    },
  ];

  return (
    <div className="glass-card p-5">
      <div className="flex items-center gap-2 mb-4">
        <div className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400">
          Detection Pipeline — YOLO + LLM Fusion
        </h3>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {stages.map((stage, idx) => (
          <div key={stage.label} className="flex items-center gap-1.5">
            <div
              className={`relative group px-3 py-2 rounded-xl border ${stage.borderColor} 
                bg-gradient-to-br ${stage.color} bg-opacity-10 cursor-default
                transition-all duration-300 hover:scale-105`}
              style={{
                background: `linear-gradient(135deg, rgba(0,0,0,0.4), rgba(0,0,0,0.2))`,
                animationDelay: `${idx * 100}ms`,
              }}
            >
              <div className={`absolute -top-1 -right-1 w-2 h-2 rounded-full ${stage.dotColor} ${
                idx < stages.length - 1 || isConnected ? 'animate-pulse' : ''
              }`} />
              <div className="flex items-center gap-1.5">
                <span className="text-sm">{stage.icon}</span>
                <div>
                  <div className="text-[11px] font-semibold text-gray-200">{stage.label}</div>
                  <div className="text-[9px] text-gray-500">{stage.sublabel}</div>
                </div>
              </div>
            </div>

            {idx < stages.length - 1 && (
              <div className="flex items-center">
                <div className="w-4 h-px bg-gradient-to-r from-gray-600 to-gray-700" />
                <svg width="8" height="8" viewBox="0 0 8 8" className="text-gray-600">
                  <path d="M0 0 L8 4 L0 8 Z" fill="currentColor" />
                </svg>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
