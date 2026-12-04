"use client";

import { useMemo, useState } from "react";
import type { MetricSnapshotDTO } from "@/lib/db/types";
import { compact, dateTime } from "@/lib/utils";

/**
 * Likes-over-time line for one post (single series: the title names it, no legend).
 * 2px line, 10% area wash, end dot + end value label, hover crosshair + tooltip,
 * and a table view of every observation.
 */
export function EngagementChart({ snapshots }: { snapshots: MetricSnapshotDTO[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 360;
  const H = 84;
  const PAD = { l: 4, r: 44, t: 10, b: 16 };

  const pts = useMemo(() => {
    if (snapshots.length < 2) return [];
    const t0 = new Date(snapshots[0].capturedAt).getTime();
    const t1 = new Date(snapshots.at(-1)!.capturedAt).getTime();
    const min = Math.min(...snapshots.map((s) => s.likes));
    const max = Math.max(...snapshots.map((s) => s.likes));
    const span = Math.max(1, max - min);
    return snapshots.map((s) => ({
      x: PAD.l + ((new Date(s.capturedAt).getTime() - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r),
      y: PAD.t + (1 - (s.likes - min) / span) * (H - PAD.t - PAD.b),
      s,
    }));
  }, [snapshots, PAD.l, PAD.r, PAD.t, PAD.b]);

  if (snapshots.length < 2) {
    return (
      <p className="text-[12px] text-muted">
        {snapshots.length === 1 ? "One observation so far" : "No observations yet"} — engagement history builds as daily refreshes re-check this post.
      </p>
    );
  }

  const line = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts.at(-1)!.x},${H - PAD.b} L${pts[0].x},${H - PAD.b} Z`;
  const last = pts.at(-1)!;
  const h = hover !== null ? pts[hover] : null;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    pts.forEach((p, i) => {
      if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i;
    });
    setHover(best);
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="label">Likes over time</span>
        <button className="cursor-pointer text-[11px] text-muted hover:text-fg-2" onClick={() => setTable((t) => !t)}>
          {table ? "Chart" : "Table"}
        </button>
      </div>
      {table ? (
        <table className="tabular w-full font-mono text-[11.5px]">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-normal">Observed</th>
              <th className="py-1 text-right font-normal">Likes</th>
              <th className="py-1 text-right font-normal">Reposts</th>
              <th className="py-1 text-right font-normal">Views</th>
            </tr>
          </thead>
          <tbody>
            {snapshots.map((s) => (
              <tr key={s.capturedAt} className="border-t border-line text-fg-2">
                <td className="py-1">{dateTime(s.capturedAt)}</td>
                <td className="py-1 text-right">{s.likes.toLocaleString()}</td>
                <td className="py-1 text-right">{s.reposts.toLocaleString()}</td>
                <td className="py-1 text-right">{s.views?.toLocaleString() ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-[84px] w-full overflow-visible"
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
            role="img"
            aria-label={`Likes grew from ${snapshots[0].likes} to ${snapshots.at(-1)!.likes} over ${snapshots.length} observations`}
          >
            <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="var(--color-line)" strokeWidth={1} />
            <path d={area} fill="var(--color-chart)" opacity={0.1} />
            <path d={line} fill="none" stroke="var(--color-chart)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={last.x} cy={last.y} r={4} fill="var(--color-chart)" stroke="var(--color-surface)" strokeWidth={2} />
            <text x={last.x + 8} y={last.y + 4} fontSize={11} fill="var(--color-fg)" fontFamily="var(--font-mono)">
              {compact(last.s.likes)}
            </text>
            {h && (
              <>
                <line x1={h.x} x2={h.x} y1={PAD.t - 4} y2={H - PAD.b} stroke="var(--color-faint)" strokeWidth={1} />
                <circle cx={h.x} cy={h.y} r={4} fill="var(--color-chart)" stroke="var(--color-surface)" strokeWidth={2} />
              </>
            )}
          </svg>
          {h && (
            <div
              className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 -translate-y-full rounded border border-line-strong bg-surface-3 px-2 py-1 font-mono text-[11px] text-fg shadow-lg"
              style={{ left: `${(h.x / W) * 100}%` }}
            >
              <div className="text-muted">{dateTime(h.s.capturedAt)}</div>
              {h.s.likes.toLocaleString()} likes
            </div>
          )}
        </div>
      )}
    </div>
  );
}
