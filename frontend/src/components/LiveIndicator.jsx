import { useAlertStore } from "../store/alertStore";

export function LiveIndicator() {
  const isConnected = useAlertStore((s) => s.isConnected);

  return (
    <div
      className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg border transition-all duration-500 ${
        isConnected
          ? "bg-emerald-50 border-emerald-200 shadow-sm"
          : "bg-slate-50 border-slate-200"
      }`}
    >
      <span className="relative flex h-2.5 w-2.5">
        {isConnected && (
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        )}
        <span
          className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
            isConnected ? "bg-emerald-500" : "bg-slate-400"
          }`}
        />
      </span>
      <span
        className={`font-stone tracking-widest text-[12px] uppercase ${
          isConnected ? "text-emerald-600" : "text-slate-500"
        }`}
      >
        {isConnected ? "LIVE" : "OFFLINE"}
      </span>
    </div>
  );
}
