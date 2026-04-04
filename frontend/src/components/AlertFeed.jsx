import { useAlertStore } from "../store/alertStore";
import { AlertCard } from "./AlertCard";
import { Video } from "lucide-react";

export function AlertFeed() {
  const filteredAlerts = useAlertStore((s) => s.filteredAlerts());

  if (filteredAlerts.length === 0) {
    return (
      <div className="glass-card-light bg-white text-center py-16 px-8 relative overflow-hidden">
        <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1544256718-3b623d4ce5e5?q=80&w=2072&auto=format&fit=crop')] opacity-10 mix-blend-multiply bg-cover bg-center"></div>
        <div className="text-indigo-600 mb-5 relative z-10 flex justify-center">
          <Video size={48} strokeWidth={1} />
        </div>
        <p className="text-lg font-break text-slate-800 relative z-10 tracking-widest">
          AWAITING TELEMETRY
        </p>
        <p className="text-[14px] font-stone text-slate-500 tracking-wide mt-2 max-w-md mx-auto relative z-10 leading-relaxed uppercase">
          Confirmed events detected by the YOLO + LLM fusion pipeline will
          appear here in real-time. The system analyzes camera feeds using 5
          heuristic signals and verifies with LLaVA AI.
        </p>
        <div className="flex items-center justify-center gap-2 mt-8 relative z-10">
          <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse shadow-[0_0_8px_rgba(99,102,241,0.6)]" />
          <span className="text-[12px] text-slate-500 font-stone tracking-widest uppercase">
            Monitoring active
          </span>
        </div>
      </div>
    );
  }

  return (
    <div>
      {filteredAlerts.map((alert, index) => (
        <AlertCard key={alert._id} alert={alert} index={index} />
      ))}
    </div>
  );
}
