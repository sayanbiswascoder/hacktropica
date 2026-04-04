import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { submitReport, getReportStatus } from "../api/reportsApi";
import {
  Trash2,
  AlertTriangle,
  Upload,
  Clock,
  Brain,
  CheckCircle2,
  LayoutDashboard,
  Video,
  Shield,
  Zap,
  Eye,
  ArrowRight,
  X,
  TriangleAlert,
  Camera,
} from "lucide-react";

const CATEGORIES = [
  {
    id: "littering",
    label: "Littering",
    icon: Trash2,
    color: "#f59e0b",
    desc: "Improper waste disposal",
  },
  {
    id: "violence",
    label: "Violence",
    icon: AlertTriangle,
    color: "#ef4444",
    desc: "Physical altercation",
  },
];

const ANALYSIS_STAGES = [
  { key: "upload", label: "Uploading", icon: Upload },
  { key: "pending", label: "Queued", icon: Clock },
  { key: "analyzing", label: "AI Analysis", icon: Brain },
  { key: "completed", label: "Complete", icon: CheckCircle2 },
];

const FEATURES = [
  {
    icon: Eye,
    title: "AI Detection",
    desc: "YOLO + LLaVA vision fusion for accurate event classification",
    color: "from-indigo-500 to-violet-600",
  },
  {
    icon: Zap,
    title: "Real-time Analysis",
    desc: "Results delivered to the live dashboard within minutes",
    color: "from-amber-500 to-orange-500",
  },
  {
    icon: Shield,
    title: "Anonymous Reports",
    desc: "Submit reports privately — your identity is always protected",
    color: "from-emerald-500 to-teal-600",
  },
];

export default function Home() {
  const navigate = useNavigate();

  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [reporterName, setReporterName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("littering");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [analysisStatus, setAnalysisStatus] = useState(null);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [error, setError] = useState("");
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef(null);
  const pollRef = useRef(null);
  const dropZoneRef = useRef(null);
  const canvasRef = useRef(null);

  // Hero particle animation (adapted to light background)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animId;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = 520;
    };
    resize();
    window.addEventListener("resize", resize);

    const particles = Array.from({ length: 50 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      r: Math.random() * 2 + 1,
      a: Math.random() * 0.25 + 0.05,
    }));

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas.height) p.vy *= -1;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(99, 102, 241, ${p.a})`;
        ctx.fill();
      });

      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 130) {
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.strokeStyle = `rgba(99, 102, 241, ${0.05 * (1 - dist / 130)})`;
            ctx.stroke();
          }
        }
      }
      animId = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (selected) processFile(selected);
  };

  const processFile = (selected) => {
    if (!selected.type.startsWith("video/")) {
      setError("Please select a valid video file.");
      return;
    }
    if (selected.size > 100 * 1024 * 1024) {
      setError("File size must be under 100MB.");
      return;
    }
    setFile(selected);
    setError("");
    setPreview(URL.createObjectURL(selected));
  };

  const handleDrag = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") setDragActive(true);
    else if (e.type === "dragleave") setDragActive(false);
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files?.[0]) processFile(e.dataTransfer.files[0]);
  }, []);

  const startPolling = (alertId) => {
    pollRef.current = setInterval(async () => {
      try {
        const status = await getReportStatus(alertId);
        setAnalysisStatus(status.status);
        if (status.status === "completed") {
          clearInterval(pollRef.current);
          setAnalysisResult(status);
        } else if (status.status === "failed") {
          clearInterval(pollRef.current);
          setError(status.summary || "Analysis failed");
        }
      } catch {}
    }, 2000);
  };

  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
    },
    [],
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError("Please select a video file.");
      return;
    }

    setIsUploading(true);
    setAnalysisStatus("uploading");
    setError("");
    setAnalysisResult(null);

    const formData = new FormData();
    formData.append("video", file);
    formData.append("reporter_name", reporterName || "Anonymous");
    formData.append("description", description);
    formData.append("event_category", category);

    try {
      const progressInterval = setInterval(() => {
        setUploadProgress((prev) => Math.min(prev + Math.random() * 15, 90));
      }, 300);
      const result = await submitReport(formData);
      clearInterval(progressInterval);
      setUploadProgress(100);
      setIsUploading(false);
      setAnalysisStatus("pending");
      if (result.alertId) startPolling(result.alertId);
    } catch (err) {
      setIsUploading(false);
      setAnalysisStatus(null);
      setUploadProgress(0);
      setError(
        err.response?.data?.error ||
          "Failed to submit report. Please try again.",
      );
    }
  };

  const resetForm = () => {
    setFile(null);
    setPreview(null);
    setReporterName("");
    setDescription("");
    setCategory("littering");
    setAnalysisStatus(null);
    setAnalysisResult(null);
    setUploadProgress(0);
    setError("");
    if (pollRef.current) clearInterval(pollRef.current);
  };

  const getCurrentStageIndex = () => {
    if (!analysisStatus) return -1;
    if (analysisStatus === "uploading") return 0;
    return ANALYSIS_STAGES.findIndex((s) => s.key === analysisStatus);
  };

  return (
    <div
      className="min-h-screen bg-[#f6f8ff]"
      style={{ fontFamily: "'Inter', sans-serif" }}
    >
      {/* Particle canvas */}
      <canvas
        ref={canvasRef}
        className="fixed top-0 left-0 w-full pointer-events-none"
        style={{ zIndex: 0, height: "520px" }}
      />

      {/* Background decoration */}
      <div
        className="fixed inset-0 pointer-events-none overflow-hidden"
        style={{ zIndex: 0 }}
      >
        <div className="absolute -top-32 -right-32 w-[500px] h-[500px] bg-indigo-100 rounded-full blur-[100px] opacity-60" />
        <div className="absolute top-1/2 -left-32 w-96 h-96 bg-violet-100 rounded-full blur-[100px] opacity-50" />
        <div className="absolute bottom-0 right-1/3 w-64 h-64 bg-emerald-100 rounded-full blur-[80px] opacity-40" />
      </div>

      {/* Navbar */}
      <header
        className="sticky top-0 z-30 border-b border-gray-100"
        style={{
          background: "rgba(255,255,255,0.85)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
        }}
      >
        <div className="max-w-6xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-200">
                  <Camera size={18} className="text-white" />
                </div>
                <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-white" />
              </div>
              <div>
                <h1 className="font-break text-[15px] text-slate-800 leading-none">
                  <span
                    style={{
                      background: "linear-gradient(135deg, #6366f1, #a78bfa)",
                      WebkitBackgroundClip: "text",
                      WebkitTextFillColor: "transparent",
                    }}
                  >
                    SMART CITY
                  </span>{" "}
                  <span className="text-slate-700">SENTINEL</span>
                </h1>
                <p className="text-[10px] text-slate-400 tracking-wide font-stone mt-0.5">
                  AI-POWERED PUBLIC SAFETY
                </p>
              </div>
            </div>

            <nav className="flex items-center gap-2">
              <button
                onClick={() => navigate("/dashboard")}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all duration-200"
              >
                <LayoutDashboard size={15} />
                Dashboard
              </button>
              <button
                onClick={() =>
                  document
                    .getElementById("report")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-200 transition-all duration-200"
              >
                <Upload size={15} />
                Submit Report
              </button>
            </nav>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 pt-24 pb-16 px-6">
        <div className="max-w-4xl mx-auto text-center">
          {/* Live badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-indigo-200 bg-indigo-50 mb-8 animate-fade-in">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-semibold text-indigo-600 tracking-wide font-stone">
              AI ANALYSIS ENGINE ONLINE
            </span>
          </div>

          <h2 className="text-5xl md:text-6xl font-black leading-tight mb-6 animate-slide-up text-slate-900">
            <span
              style={{
                background:
                  "linear-gradient(135deg, #6366f1, #a78bfa, #818cf8)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              Report Public Safety
            </span>
            <br />
            <span className="text-slate-800">Incidents Instantly</span>
          </h2>

          <p
            className="text-lg text-slate-500 max-w-2xl mx-auto mb-14 leading-relaxed animate-slide-up"
            style={{ animationDelay: "100ms" }}
          >
            Upload video footage of littering or violence. Our{" "}
            <strong className="text-slate-700">YOLO + LLM Fusion AI</strong>{" "}
            engine analyzes your report in real-time and delivers actionable
            insights to the monitoring dashboard.
          </p>

          {/* Feature cards */}
          <div
            className="grid grid-cols-1 md:grid-cols-3 gap-5 max-w-3xl mx-auto mb-10 animate-slide-up"
            style={{ animationDelay: "200ms" }}
          >
            {FEATURES.map((f) => {
              const IconEl = f.icon;
              return (
                <div
                  key={f.title}
                  className="glass-card-light p-6 text-left group"
                >
                  <div
                    className={`w-11 h-11 rounded-xl bg-gradient-to-br ${f.color} flex items-center justify-center mb-4 shadow-md`}
                  >
                    <IconEl size={20} className="text-white" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-800 mb-1 font-break">
                    {f.title}
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {f.desc}
                  </p>
                </div>
              );
            })}
          </div>

          <button
            onClick={() =>
              document
                .getElementById("report")
                ?.scrollIntoView({ behavior: "smooth" })
            }
            className="inline-flex items-center gap-2 px-8 py-3.5 rounded-2xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xl shadow-indigo-200 hover:shadow-2xl hover:shadow-indigo-300 transition-all duration-300 animate-slide-up"
            style={{ animationDelay: "300ms" }}
          >
            Start Reporting <ArrowRight size={16} />
          </button>
        </div>
      </section>

      {/* Stats bar */}
      <div className="relative z-10 px-6 mb-16">
        <div className="max-w-3xl mx-auto">
          <div className="glass-card-light px-8 py-5 grid grid-cols-3 divide-x divide-gray-100">
            {[
              {
                label: "Detection Model",
                value: "YOLOv8m",
                sub: "Vision Backbone",
              },
              {
                label: "LLM Verifier",
                value: "LLaVA 1.5",
                sub: "AI Description",
              },
              { label: "Accuracy", value: "94.7%", sub: "Avg. Precision" },
            ].map((s) => (
              <div key={s.label} className="text-center px-6">
                <p className="text-xl font-black font-stone text-slate-800 tracking-wider">
                  {s.value}
                </p>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mt-0.5 font-stone">
                  {s.sub}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Upload Section */}
      <section className="relative z-10 pb-24 px-6" id="report">
        <div className="max-w-2xl mx-auto">
          {/* Section header */}
          <div className="text-center mb-8">
            <h2 className="text-2xl font-black text-slate-800 font-break">
              SUBMIT A REPORT
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Upload video footage for AI-powered analysis
            </p>
          </div>

          <div
            className="glass-card-light p-8 animate-slide-up"
            style={{ animationDelay: "400ms" }}
          >
            {/* Form header */}
            <div className="flex items-center gap-3 mb-8 pb-5 border-b border-gray-100">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-200">
                <Video size={18} className="text-white" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  Video Evidence Upload
                </h3>
                <p className="text-xs text-slate-400">
                  Supports MP4, WebM, AVI, MKV, MOV · Max 100MB
                </p>
              </div>
            </div>

            {/* Analysis Progress Tracker */}
            {analysisStatus && (
              <div className="mb-8 p-5 rounded-2xl border border-indigo-100 bg-indigo-50/60">
                <div className="flex items-center justify-between mb-4">
                  {ANALYSIS_STAGES.map((stage, i) => {
                    const StageIcon = stage.icon;
                    const currentIdx = getCurrentStageIndex();
                    const isActive = i === currentIdx;
                    const isDone =
                      i < currentIdx || analysisStatus === "completed";
                    return (
                      <div
                        key={stage.key}
                        className="flex flex-col items-center flex-1"
                      >
                        <div
                          className={`
                          w-10 h-10 rounded-full flex items-center justify-center mb-2 transition-all duration-500
                          ${isDone ? "bg-emerald-100 border-2 border-emerald-300" : ""}
                          ${isActive ? "bg-indigo-100 border-2 border-indigo-400 scale-110 animate-pulse" : ""}
                          ${!isDone && !isActive ? "bg-gray-100 border-2 border-gray-200 opacity-40" : ""}
                        `}
                        >
                          <StageIcon
                            size={18}
                            className={
                              isDone
                                ? "text-emerald-500"
                                : isActive
                                  ? "text-indigo-500"
                                  : "text-gray-400"
                            }
                          />
                        </div>
                        <span
                          className={`text-[10px] font-bold tracking-wider uppercase font-stone ${isDone ? "text-emerald-600" : isActive ? "text-indigo-600" : "text-gray-400"}`}
                        >
                          {stage.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {analysisStatus === "uploading" && (
                  <div className="w-full h-2 bg-indigo-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 rounded-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}

                {analysisStatus === "analyzing" && (
                  <div className="flex items-center gap-3 mt-2">
                    <div className="flex-1 h-2 bg-indigo-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-indigo-400 via-violet-500 to-indigo-400 rounded-full"
                        style={{
                          backgroundSize: "200% 100%",
                          animation: "shimmer 2s infinite linear",
                        }}
                      />
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-indigo-600 font-semibold whitespace-nowrap">
                      <Brain size={13} className="animate-pulse" />
                      LLM Processing...
                    </div>
                  </div>
                )}

                {analysisStatus === "completed" && analysisResult && (
                  <div
                    className={`mt-4 p-4 rounded-xl border ${analysisResult.confirmed ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"}`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        {analysisResult.confirmed ? (
                          <AlertTriangle size={16} className="text-red-500" />
                        ) : (
                          <CheckCircle2
                            size={16}
                            className="text-emerald-500"
                          />
                        )}
                        <span
                          className={`text-sm font-bold font-stone tracking-wide ${analysisResult.confirmed ? "text-red-600" : "text-emerald-600"}`}
                        >
                          {analysisResult.confirmed
                            ? `${analysisResult.event_type?.toUpperCase()} DETECTED`
                            : "NO VIOLATION DETECTED"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 bg-white px-2.5 py-1 rounded-lg border border-gray-100">
                        <span className="text-[11px] text-slate-400 font-stone">
                          CONFIDENCE
                        </span>
                        <span
                          className={`text-sm font-bold ${analysisResult.confidence > 0.7 ? "text-red-500" : analysisResult.confidence > 0.4 ? "text-amber-500" : "text-emerald-500"}`}
                        >
                          {(analysisResult.confidence * 100).toFixed(0)}%
                        </span>
                      </div>
                    </div>
                    <p className="text-sm text-slate-700 mb-1">
                      {analysisResult.summary}
                    </p>
                    {analysisResult.reasoning && (
                      <p className="text-xs text-slate-400 italic">
                        {analysisResult.reasoning}
                      </p>
                    )}
                    <div className="flex gap-3 mt-4">
                      <button
                        onClick={() => navigate("/dashboard")}
                        className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-200 transition-all duration-300 flex items-center justify-center gap-2"
                      >
                        View on Dashboard <ArrowRight size={14} />
                      </button>
                      <button
                        onClick={resetForm}
                        className="px-5 py-2.5 rounded-xl text-sm font-medium border border-gray-200 text-slate-600 hover:bg-gray-50 transition-all duration-300"
                      >
                        New Report
                      </button>
                    </div>
                  </div>
                )}

                {analysisStatus === "failed" && (
                  <div className="mt-4 p-4 rounded-xl border border-red-200 bg-red-50">
                    <div className="flex items-center gap-2 mb-3">
                      <TriangleAlert size={15} className="text-red-500" />
                      <p className="text-sm text-red-600 font-medium">
                        Analysis failed. The AI service may be unavailable.
                      </p>
                    </div>
                    <button
                      onClick={resetForm}
                      className="px-5 py-2 rounded-xl text-sm font-medium border border-red-200 text-red-500 hover:bg-red-100 transition-all"
                    >
                      Try Again
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Upload Form */}
            {!analysisStatus && (
              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Drop Zone */}
                <div
                  ref={dropZoneRef}
                  onDragEnter={handleDrag}
                  onDragOver={handleDrag}
                  onDragLeave={handleDrag}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`
                    relative border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all duration-300
                    ${dragActive ? "border-indigo-400 bg-indigo-50 scale-[1.01]" : "border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40"}
                    ${file ? "border-emerald-300 bg-emerald-50/40" : ""}
                  `}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/*"
                    onChange={handleFileChange}
                    className="hidden"
                    id="video-upload"
                  />
                  {preview ? (
                    <div className="space-y-4">
                      <video
                        src={preview}
                        className="max-h-48 mx-auto rounded-xl shadow-md"
                        controls
                        muted
                      />
                      <div className="flex items-center justify-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        <span className="text-sm text-emerald-600 font-medium">
                          {file?.name}
                        </span>
                        <span className="text-xs text-slate-400">
                          ({(file?.size / (1024 * 1024)).toFixed(1)} MB)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFile(null);
                          setPreview(null);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-600 font-medium transition-colors"
                      >
                        <X size={12} /> Remove file
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-100 border border-indigo-200 flex items-center justify-center">
                        <Video size={28} className="text-indigo-500" />
                      </div>
                      <p className="text-sm font-semibold text-slate-700">
                        {dragActive
                          ? "Drop your video here"
                          : "Drag & drop video or click to browse"}
                      </p>
                      <p className="text-xs text-slate-400">
                        MP4, WebM, AVI, MKV, MOV • Max 100MB
                      </p>
                    </div>
                  )}
                </div>

                {/* Category Selection */}
                <div>
                  <label className="block text-xs text-slate-500 font-semibold uppercase tracking-widest mb-3 font-stone">
                    Incident Category
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    {CATEGORIES.map((cat) => {
                      const CatIcon = cat.icon;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCategory(cat.id)}
                          className={`
                            p-4 rounded-xl border text-left transition-all duration-300
                            ${
                              category === cat.id
                                ? "border-indigo-300 bg-indigo-50 shadow-md shadow-indigo-100"
                                : "border-gray-200 hover:border-gray-300 bg-white hover:bg-gray-50"
                            }
                          `}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-lg flex items-center justify-center ${category === cat.id ? "bg-indigo-100" : "bg-gray-100"}`}
                            >
                              <CatIcon size={18} style={{ color: cat.color }} />
                            </div>
                            <div>
                              <span
                                className={`text-sm font-bold ${category === cat.id ? "text-indigo-700" : "text-slate-700"}`}
                              >
                                {cat.label}
                              </span>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                {cat.desc}
                              </p>
                            </div>
                          </div>
                          {category === cat.id && (
                            <div className="mt-3 w-full h-0.5 rounded-full bg-gradient-to-r from-indigo-400 to-violet-400" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Reporter Name */}
                <div>
                  <label
                    htmlFor="reporter-name"
                    className="block text-xs text-slate-500 font-semibold uppercase tracking-widest mb-2 font-stone"
                  >
                    Your Name{" "}
                    <span className="text-slate-300 normal-case font-normal">
                      (optional)
                    </span>
                  </label>
                  <input
                    id="reporter-name"
                    type="text"
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                    placeholder="Stay anonymous or enter your name"
                    className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-slate-800 placeholder-slate-300
                      focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition-all duration-300"
                  />
                </div>

                {/* Description */}
                <div>
                  <label
                    htmlFor="report-description"
                    className="block text-xs text-slate-500 font-semibold uppercase tracking-widest mb-2 font-stone"
                  >
                    Description
                  </label>
                  <textarea
                    id="report-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe what happened — location, time, and any relevant details..."
                    rows={3}
                    className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-slate-800 placeholder-slate-300
                      focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition-all duration-300 resize-none"
                  />
                </div>

                {/* Error */}
                {error && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-600 flex items-center gap-2">
                    <TriangleAlert size={15} /> {error}
                  </div>
                )}

                {/* Submit */}
                <button
                  type="submit"
                  disabled={!file || isUploading}
                  className={`
                    w-full py-4 rounded-2xl text-sm font-bold tracking-wide uppercase transition-all duration-300
                    ${
                      file && !isUploading
                        ? "bg-indigo-600 text-white shadow-xl shadow-indigo-200 hover:bg-indigo-700 hover:shadow-2xl hover:shadow-indigo-300 hover:scale-[1.01] active:scale-[0.99]"
                        : "bg-gray-100 text-gray-400 cursor-not-allowed border border-gray-200"
                    }
                  `}
                >
                  {isUploading ? (
                    <span className="flex items-center justify-center gap-2">
                      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                          fill="none"
                        />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                        />
                      </svg>
                      Uploading...
                    </span>
                  ) : (
                    <span className="flex items-center justify-center gap-2 font-break">
                      <Upload size={16} /> SUBMIT FOR AI ANALYSIS
                    </span>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-gray-100 py-6 bg-white/70">
        <div className="max-w-6xl mx-auto px-6 text-center">
          <p className="text-[11px] text-slate-400 font-stone tracking-widest uppercase">
            Smart City Sentinel • YOLOv8m + LLaVA Fusion AI • Public Safety
            Platform • {new Date().getFullYear()}
          </p>
        </div>
      </footer>
    </div>
  );
}
