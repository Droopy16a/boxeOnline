"use client";

import dynamic from "next/dynamic";
import { usePoseLandmarks } from "@/hooks/usePoseLandmarks";

// Disable SSR for Three.js canvas
const PoseAvatar = dynamic(
  () => import("@/components/PoseAvatar").then((m) => m.PoseAvatar),
  { ssr: false }
);

const STATUS_CONFIG = {
  connecting: { dot: "bg-yellow-400 animate-pulse", label: "Connexion…" },
  connected:  { dot: "bg-emerald-400",              label: "En direct" },
  disconnected:{ dot: "bg-red-500 animate-pulse",   label: "Déconnecté" },
} as const;

export default function GamePage() {
  const { pose, status } = usePoseLandmarks({
    url: process.env.NEXT_PUBLIC_POSE_WS_URL ?? "ws://localhost:8000/ws/pose",
  });

  const { dot, label } = STATUS_CONFIG[status];
  const detected = (pose?.landmarks?.length ?? 0) >= 33;

  return (
    <main
      className="relative w-screen h-screen overflow-hidden"
      style={{ background: "radial-gradient(ellipse at 50% 0%, #0f1729 0%, #060b14 70%)" }}
    >
      {/* ── Background grid decoration ── */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-10"
        style={{
          backgroundImage:
            "linear-gradient(#334155 1px, transparent 1px), linear-gradient(to right, #334155 1px, transparent 1px)",
          backgroundSize: "60px 60px",
        }}
      />

      {/* ── Header ── */}
      <header className="absolute top-0 inset-x-0 z-20 flex items-center justify-between px-8 py-5">
        <div className="flex items-center gap-3">
          <span
            className="text-2xl font-black tracking-widest uppercase"
            style={{
              fontFamily: "'DM Mono', monospace",
              background: "linear-gradient(135deg, #818cf8, #34d399)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            MotionSync
          </span>
        </div>

        {/* Status pill */}
        <div className="flex items-center gap-2 rounded-full bg-white/5 border border-white/10 px-4 py-1.5 text-sm text-slate-300 backdrop-blur">
          <span className={`w-2 h-2 rounded-full ${dot}`} />
          {label}
        </div>
      </header>

      {/* ── 3D Canvas ── */}
      <div className="absolute inset-0 z-10">
        <PoseAvatar
          landmarks={pose?.landmarks ?? null}
          className="w-full h-full"
        />
      </div>

      {/* ── Landmark count HUD ── */}
      {pose && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex gap-4">
          <StatPill label="Points" value={pose.landmarks.length} />
          <StatPill label="Latence" value={`${(Date.now() - pose.ts).toFixed(0)} ms`} />
          <StatPill
            label="Pose"
            value={detected ? "✓ Détectée" : "En attente…"}
            highlight={detected}
          />
        </div>
      )}

      {/* ── No pose overlay ── */}
      {!detected && status === "connected" && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
          <p
            className="text-slate-500 text-lg tracking-widest uppercase"
            style={{ fontFamily: "'DM Mono', monospace" }}
          >
            Place-toi devant la caméra…
          </p>
        </div>
      )}

      {/* ── Connection error ── */}
      {status === "disconnected" && (
        <div className="absolute inset-0 z-20 flex items-center justify-center">
          <div className="rounded-2xl border border-red-900/50 bg-red-950/30 backdrop-blur p-8 text-center max-w-sm">
            <p className="text-red-400 font-bold text-lg mb-2">Serveur inaccessible</p>
            <p className="text-slate-400 text-sm">
              Lance <code className="text-red-300">python server.py</code> puis recharge.
            </p>
          </div>
        </div>
      )}
    </main>
  );
}

// ── Stat pill ────────────────────────────────
function StatPill({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string | number;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-lg bg-white/5 border border-white/10 backdrop-blur px-4 py-2 text-center min-w-[90px]">
      <p className="text-[10px] uppercase tracking-widest text-slate-500">{label}</p>
      <p
        className={`text-sm font-bold mt-0.5 ${
          highlight ? "text-emerald-400" : "text-slate-200"
        }`}
        style={{ fontFamily: "'DM Mono', monospace" }}
      >
        {value}
      </p>
    </div>
  );
}