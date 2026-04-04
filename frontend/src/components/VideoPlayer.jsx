import { useState, useRef } from "react";

export function VideoPlayer({ url }) {
  const [error, setError] = useState(false);
  const videoRef = useRef(null);

  if (!url) return null;

  return (
    <div className="rounded-xl overflow-hidden bg-slate-900 border border-slate-200 shadow-sm">
      {!error ? (
        <video
          ref={videoRef}
          src={url}
          controls
          className="w-full max-h-72 object-contain"
          preload="auto"
          controlsList="nodownload"
          playsInline
          onError={() => setError(true)}
        />
      ) : (
        <div className="flex flex-col items-center justify-center py-8 px-4 bg-white">
          <p className="text-slate-500 text-sm mb-3">
            ⚠️ Video cannot be played in browser (codec not supported)
          </p>
          <a
            href={url}
            download
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-500 transition-colors"
          >
            📥 Download Video
          </a>
        </div>
      )}
    </div>
  );
}
