import { useAlertStore } from "../store/alertStore";
import { ClipboardList, AlertTriangle, Trash2 } from "lucide-react";

const FILTERS = [
  { value: "all", label: "All", icon: <ClipboardList size={12} /> },
  { value: "violence", label: "Violence", icon: <AlertTriangle size={12} /> },
  { value: "littering", label: "Littering", icon: <Trash2 size={12} /> },
];

export function FilterBar() {
  const filter = useAlertStore((s) => s.filter);
  const setFilter = useAlertStore((s) => s.setFilter);

  return (
    <div className="flex gap-1.5">
      {FILTERS.map((f) => (
        <button
          key={f.value}
          onClick={() => setFilter(f.value)}
          className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-stone tracking-widest 
            transition-all duration-200 border ${
              filter === f.value
                ? "text-indigo-700 bg-indigo-50 border-indigo-200 shadow-sm"
                : "text-slate-500 border-slate-200 bg-white hover:bg-slate-50 hover:text-slate-700"
            }`}
        >
          <span>{f.icon}</span>
          {f.label}
        </button>
      ))}
    </div>
  );
}
