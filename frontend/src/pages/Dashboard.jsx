import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAlerts } from "../hooks/useAlerts";
import { useSocket } from "../hooks/useSocket";
import { useAlertStore, useAlertStats } from "../store/alertStore";
import { AlertFeed } from "../components/AlertFeed";
import { FilterBar } from "../components/FilterBar";
import { LiveIndicator } from "../components/LiveIndicator";
import { StatsChart } from "../components/StatsChart";
import { ConfidenceGauge } from "../components/ConfidenceGauge";
import {
  Activity,
  AlertTriangle,
  Trash2,
  Home,
  MonitorPlay,
  Cpu,
  Radio,
  Database,
  TrendingUp,
  Clock,
  Camera,
} from "lucide-react";

/* ---------- helpers ---------- */
function StatCard({
  label,
  value,
  icon: Icon,
  color,
  glow,
  sub,
  delay = 0,
  trend,
}) {
  const [displayed, setDisplayed] = useState(0);
  const target = Number(value) || 0;

  useEffect(() => {
    let start = 0;
    const step = Math.ceil(target / 30);
    const timer = setInterval(() => {
      start += step;
      if (start >= target) {
        setDisplayed(target);
        clearInterval(timer);
      } else setDisplayed(start);
    }, 30);
    return () => clearInterval(timer);
  }, [target]);

  return (
    <div
      className="relative overflow-hidden p-5 group cursor-default animate-slide-up glass-card-light"
      style={{
        animationDelay: `${delay}ms`,
      }}
    >
      {/* Gradient corner blob */}
      <div
        className="absolute -top-8 -right-8 w-28 h-28 rounded-full blur-2xl opacity-10 group-hover:opacity-30 transition-opacity duration-500"
        style={{ background: color }}
      />

      <div className="relative z-10 flex items-start justify-between mb-4">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: color + "15", border: `1px solid ${color}33` }}
        >
          <Icon size={18} style={{ color }} />
        </div>
        {trend !== undefined && (
          <span className="flex items-center gap-1 text-[10px] font-stone tracking-wider text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
            <TrendingUp size={10} /> LIVE
          </span>
        )}
      </div>

      <div className="relative z-10">
        <p
          className="text-[10px] font-break tracking-widest mb-1"
          style={{ color: color }}
        >
          {label}
        </p>
        <p className="text-4xl font-black stat-number leading-none mb-2 text-slate-800">
          {displayed}
        </p>
        <p className="text-[11px] font-stone tracking-wider text-slate-500">
          {sub}
        </p>
      </div>
    </div>
  );
}

function SidebarRow({ label, value, accent }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-indigo-50 group">
      <span className="text-[12px] font-stone tracking-wider text-slate-500 group-hover:text-slate-700 transition-colors">
        {label}
      </span>
      <span
        className="text-[12px] font-stone tracking-wider px-2 py-0.5 rounded-md"
        style={{
          color: accent || "#6366f1",
          background: (accent || "#6366f1") + "15",
          border: `1px solid ${accent || "#6366f1"}33`,
        }}
      >
        {value}
      </span>
    </div>
  );
}

/* ---------- main component ---------- */
export default function Dashboard() {
  const navigate = useNavigate();
  useAlerts();
  useSocket();

  const alerts = useAlertStore((s) => s.alerts);
  const isConnected = useAlertStore((s) => s.isConnected);
  const stats = useAlertStats();

  const [scrollY, setScrollY] = useState(0);
  const containerRef = useRef(null);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setScrollY(window.scrollY);
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const statCards = [
    {
      label: "TOTAL EVENTS",
      value: stats.total,
      icon: MonitorPlay,
      color: "#6366f1",
      sub: isConnected ? "Monitoring active" : "Awaiting connection",
      trend: true,
      delay: 0,
    },
    {
      label: "VIOLENCE",
      value: stats.violence,
      icon: AlertTriangle,
      color: "#ef4444",
      sub: "Confirmed incidents",
      delay: 80,
    },
    {
      label: "LITTERING",
      value: stats.littering,
      icon: Trash2,
      color: "#f59e0b",
      sub: "Confirmed incidents",
      delay: 160,
    },
    {
      label: "DETECTION RATE",
      value:
        alerts.length > 0
          ? Math.round(((stats.violence + stats.littering) / stats.total) * 100)
          : 0,
      icon: Activity,
      color: "#10b981",
      sub: "Events confirmed",
      delay: 240,
    },
  ];

  return (
    <div
      className="min-h-screen relative bg-[#f6f8ff] overflow-x-hidden"
      ref={containerRef}
    >
      {/* Background Layer matching Home.jsx */}
      <div className="absolute inset-0 bg-[#f6f8ff] -z-20" />
      <div
        className="absolute inset-0 mask-radial-faded pointer-events-none opacity-[0.03] -z-10"
        style={{
          backgroundImage: `radial-gradient(#4f46e5 1px, transparent 1px)`,
          backgroundSize: "24px 24px",
        }}
      />

      {/* Ambient glow orbs */}
      <div
        className="fixed inset-0 overflow-hidden pointer-events-none"
        style={{ zIndex: 1 }}
      >
        <div className="absolute -top-48 -right-48 w-[500px] h-[500px] bg-indigo-600/5 rounded-full blur-[140px]" />
        <div
          className="absolute top-1/2 -left-48 w-[400px] h-[400px] bg-violet-600/5 rounded-full blur-[120px]"
          style={{ animationDelay: "2s" }}
        />
        <div className="absolute bottom-0 right-1/4 w-72 h-72 bg-emerald-500/5 rounded-full blur-[100px]" />
      </div>

      {/* ─── HEADER ─── */}
      <header
        className="sticky top-0 z-30"
        style={{
          background: "rgba(255, 255, 255, 0.85)",
          backdropFilter: "blur(24px)",
          WebkitBackdropFilter: "blur(24px)",
          borderBottom: "1px solid rgba(99, 102, 241, 0.1)",
        }}
      >
        <div className="max-w-screen-xl mx-auto px-6 h-16 flex items-center justify-between">
          {/* Brand */}
          <div
            className="flex items-center gap-3 cursor-pointer"
            onClick={() => navigate("/")}
          >
            <div className="relative">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shadow-lg"
                style={{
                  background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
                  boxShadow: "0 4px 12px rgba(99,102,241,0.25)",
                }}
              >
                <Camera size={16} className="text-white" />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-white" />
            </div>
            <div>
              <h1 className="font-break text-[13px] tracking-widest leading-none text-slate-800">
                SMART CITY
              </h1>
              <p className="text-[10px] font-stone tracking-widest text-slate-500 mt-0.5">
                SENTINEL DASHBOARD
              </p>
            </div>
          </div>

          {/* Centre breadcrumb */}
          <div className="hidden md:flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-50/50 border border-indigo-100">
            <Radio size={11} className="text-indigo-600" />
            <span className="text-[11px] font-stone tracking-widest text-indigo-900/80">
              LIVE TELEMETRY STREAM
            </span>
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate("/")}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-stone tracking-widest text-slate-600 hover:text-indigo-700 hover:bg-indigo-50/80 transition-all duration-200 border border-slate-200 hover:border-indigo-200"
            >
              <Home size={13} /> HOME
            </button>
            <LiveIndicator />
          </div>
        </div>
      </header>

      {/* ─── MAIN CONTENT ─── */}
      <div className="relative z-10 max-w-screen-xl mx-auto px-6 py-8">
        {/* Page title row */}
        <div className="flex items-end justify-between mb-8 animate-slide-up">
          <div>
            <h2 className="font-break text-3xl text-slate-800 tracking-widest mb-1">
              DETECTION DASHBOARD
            </h2>
            <p className="text-[12px] font-stone tracking-widest text-slate-500">
              REAL-TIME INFERENCE TELEMETRY · YOLO + LLM FUSION
            </p>
          </div>
          <div className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-indigo-50 shadow-sm">
            <Clock size={13} className="text-slate-400" />
            <span className="text-[11px] font-stone tracking-widest text-slate-500">
              {new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
        </div>

        {/* ─── STAT CARDS ─── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {statCards.map((c) => (
            <StatCard key={c.label} {...c} />
          ))}
        </div>

        {/* ─── TWO COLUMN LAYOUT ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* LEFT: Feed + Chart */}
          <div className="lg:col-span-2 space-y-6">
            {/* Confidence gauge strip */}
            <div
              className="flex items-center justify-between gap-6 px-6 py-4 animate-slide-up glass-card-light"
              style={{
                animationDelay: "250ms",
              }}
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-indigo-50 border border-indigo-100">
                  <Activity size={14} className="text-indigo-600" />
                </div>
                <div>
                  <p className="text-[10px] font-break tracking-widest text-indigo-700">
                    PRECISION
                  </p>
                  <p className="text-[12px] font-stone tracking-wider text-slate-500">
                    Average model confidence
                  </p>
                </div>
              </div>
              <ConfidenceGauge
                value={stats.avgConf}
                size={78}
                strokeWidth={6}
                label="Avg Conf"
              />
              <div className="hidden sm:flex flex-col gap-2 text-right">
                <div>
                  <p className="text-[10px] font-stone tracking-widest text-slate-500">
                    VISION
                  </p>
                  <p className="text-[12px] font-stone tracking-widest text-slate-800">
                    YOLOv8m
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-stone tracking-widest text-slate-500">
                    LLM
                  </p>
                  <p className="text-[12px] font-stone tracking-widest text-slate-800">
                    LLaVA 1.5
                  </p>
                </div>
              </div>
            </div>

            {/* Stats Chart */}
            {alerts.length > 0 && (
              <div
                className="animate-slide-up"
                style={{ animationDelay: "300ms" }}
              >
                <div className="glass-card-light p-1">
                  <StatsChart alerts={alerts} />
                </div>
              </div>
            )}

            {/* Alert Feed */}
            <div
              className="animate-slide-up"
              style={{ animationDelay: "350ms" }}
            >
              <div className="glass-card-light overflow-hidden">
                {/* Feed header */}
                <div className="flex items-center justify-between px-5 py-3 border-b border-indigo-50 bg-white">
                  <div className="flex items-center gap-3">
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-60" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-indigo-500" />
                    </span>
                    <h3 className="font-break text-[12px] tracking-widest text-slate-800">
                      EVENT STREAM
                    </h3>
                    <span className="text-[10px] font-stone tracking-widest px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                      {alerts.length} RECORDS
                    </span>
                  </div>
                  <FilterBar />
                </div>

                {/* Feed body */}
                <div className="p-4 bg-slate-50/30">
                  <AlertFeed />
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Sidebar */}
          <div className="space-y-5">
            {/* System Telemetry card */}
            <div
              className="p-5 animate-slide-up glass-card-light"
              style={{
                animationDelay: "200ms",
              }}
            >
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-indigo-50">
                <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-indigo-50 border border-indigo-100">
                  <Cpu size={13} className="text-indigo-600" />
                </div>
                <h3 className="font-break text-[11px] tracking-widest text-slate-700">
                  SYSTEM TELEMETRY
                </h3>
              </div>
              <div>
                <SidebarRow
                  label="VISION MODEL"
                  value="YOLOv8m"
                  accent="#6366f1"
                />
                <SidebarRow
                  label="VLM AGENT"
                  value="LLaVA 1.5"
                  accent="#8b5cf6"
                />
                <SidebarRow label="APP SERVER" value="Node.js" />
                <SidebarRow label="DB" value="MongoDB" accent="#10b981" />
                <SidebarRow label="SOCKET" value="WSS://" accent="#3b82f6" />
                <SidebarRow
                  label="STATUS"
                  value={isConnected ? "ONLINE" : "OFFLINE"}
                  accent={isConnected ? "#10b981" : "#ef4444"}
                />
              </div>
            </div>

            {/* Detection summary */}
            <div
              className="p-5 animate-slide-up glass-card-light"
              style={{
                animationDelay: "280ms",
              }}
            >
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-indigo-50">
                <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-emerald-50 border border-emerald-100">
                  <Database size={13} className="text-emerald-600" />
                </div>
                <h3 className="font-break text-[11px] tracking-widest text-slate-700">
                  EVENT BREAKDOWN
                </h3>
              </div>

              {/* Bars */}
              <div className="space-y-4">
                {[
                  {
                    label: "VIOLENCE",
                    count: stats.violence,
                    color: "#ef4444",
                    total: stats.total,
                  },
                  {
                    label: "LITTERING",
                    count: stats.littering,
                    color: "#f59e0b",
                    total: stats.total,
                  },
                ].map(({ label, count, color, total }) => {
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  return (
                    <div key={label}>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11px] font-stone tracking-widest text-slate-500">
                          {label}
                        </span>
                        <span
                          className="text-[13px] font-stone tracking-wider font-semibold"
                          style={{ color }}
                        >
                          {count}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden shadow-inner">
                        <div
                          className="h-full rounded-full transition-all duration-1000 ease-out"
                          style={{
                            width: `${pct}%`,
                            background: `linear-gradient(90deg, ${color}88, ${color})`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 pt-4 flex items-center justify-between border-t border-indigo-50">
                <span className="text-[11px] font-stone tracking-widest text-slate-500">
                  TOTAL PROCESSED
                </span>
                <span className="text-lg font-stone font-bold text-slate-800">
                  {stats.total}
                </span>
              </div>
            </div>

            {/* Hackathon badge */}
            <div
              className="rounded-2xl p-5 text-center animate-slide-up"
              style={{
                animationDelay: "360ms",
                background: "linear-gradient(135deg, #f8fafc, #f1f5f9)",
                border: "1px solid rgba(99,102,241,0.15)",
                boxShadow: "0 4px 20px rgba(99,102,241,0.05)",
              }}
            >
              <div
                className="w-10 h-10 rounded-xl mx-auto mb-3 flex items-center justify-center"
                style={{
                  background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
                  boxShadow: "0 4px 12px rgba(99,102,241,0.25)",
                }}
              >
                <Activity size={18} className="text-white" />
              </div>
              <p className="text-[13px] font-break text-indigo-700 tracking-widest leading-snug">
                SMART CITY
              </p>
              <p className="text-[10px] font-stone tracking-widest text-slate-500 mt-1">
                ANALYTICS PLATFORM
              </p>
              <div className="mt-3 px-3 py-1.5 rounded-lg inline-block bg-white border border-indigo-100 shadow-sm">
                <p className="text-[10px] font-stone tracking-widest text-indigo-600">
                  HACKATHON EDITION · {new Date().getFullYear()}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="relative z-10 py-5 border-t border-indigo-100">
        <p className="text-center text-[10px] font-stone tracking-widest text-slate-400">
          SMART CITY CCTV AGENT · YOLOV8M + LLAVA FUSION ·{" "}
          {new Date().getFullYear()}
        </p>
      </footer>
    </div>
  );
}
