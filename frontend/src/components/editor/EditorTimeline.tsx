"use client";

import { useCallback, useRef, useState } from "react";
import { Captions, Film } from "lucide-react";

export interface TimelineSubtitle {
  id: string;
  text: string;
  start: number;
  end: number;
}

interface EditorTimelineProps {
  duration: number;
  currentTime: number;
  trimStart: number;
  trimEnd: number;
  subtitles: TimelineSubtitle[];
  selectedSubtitleId: string | null;
  onSeek: (time: number) => void;
  onTrimChange: (start: number, end: number) => void;
  onSubtitleChange: (id: string, patch: Partial<TimelineSubtitle>) => void;
  onSelectSubtitle: (id: string) => void;
  onEditStart: () => void;
}

type DragState = {
  kind: "trim-start" | "trim-end" | "subtitle-move" | "subtitle-start" | "subtitle-end";
  id?: string;
  originX: number;
  start: number;
  end: number;
};

const MIN_CLIP = 0.5;
const MIN_SUBTITLE = 0.15;

export function EditorTimeline({
  duration,
  currentTime,
  trimStart,
  trimEnd,
  subtitles,
  selectedSubtitleId,
  onSeek,
  onTrimChange,
  onSubtitleChange,
  onSelectSubtitle,
  onEditStart,
}: EditorTimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [, forceRender] = useState(0);

  const percent = (time: number) => duration > 0 ? Math.max(0, Math.min(100, time / duration * 100)) : 0;
  const clientToTime = useCallback((clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0) return 0;
    return Math.max(0, Math.min(duration, (clientX - rect.left) / rect.width * duration));
  }, [duration]);

  const beginDrag = (event: React.PointerEvent, drag: DragState) => {
    event.preventDefault();
    event.stopPropagation();
    onEditStart();
    dragRef.current = drag;
    event.currentTarget.setPointerCapture(event.pointerId);
    forceRender((value) => value + 1);
  };

  const moveDrag = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    const rect = trackRef.current?.getBoundingClientRect();
    if (!drag || !rect || duration <= 0) return;
    const delta = (event.clientX - drag.originX) / rect.width * duration;

    if (drag.kind === "trim-start") {
      onTrimChange(Math.max(0, Math.min(drag.start + delta, drag.end - MIN_CLIP)), drag.end);
      return;
    }
    if (drag.kind === "trim-end") {
      onTrimChange(drag.start, Math.min(duration, Math.max(drag.end + delta, drag.start + MIN_CLIP)));
      return;
    }
    if (!drag.id) return;
    if (drag.kind === "subtitle-start") {
      onSubtitleChange(drag.id, { start: Math.max(0, Math.min(drag.start + delta, drag.end - MIN_SUBTITLE)) });
    } else if (drag.kind === "subtitle-end") {
      onSubtitleChange(drag.id, { end: Math.min(duration, Math.max(drag.end + delta, drag.start + MIN_SUBTITLE)) });
    } else {
      const blockDuration = drag.end - drag.start;
      const start = Math.max(0, Math.min(duration - blockDuration, drag.start + delta));
      onSubtitleChange(drag.id, { start, end: start + blockDuration });
    }
  };

  const endDrag = () => {
    dragRef.current = null;
    forceRender((value) => value + 1);
  };

  const rulerMarks = Array.from({ length: 9 }, (_, index) => duration * index / 8);

  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[720px] grid-cols-[84px_minmax(0,1fr)] text-xs">
        <div className="h-7 border-b border-r border-white/10 bg-[#0d0e10]" />
        <div ref={trackRef} className="relative h-7 border-b border-white/10 bg-[#0d0e10]" onPointerDown={(event) => onSeek(clientToTime(event.clientX))}>
          {rulerMarks.map((time, index) => (
            <div key={index} className="absolute bottom-0 top-0 border-l border-white/10" style={{ left: `${percent(time)}%` }}>
              <span className="absolute left-1 top-1 text-[9px] tabular-nums text-zinc-600">{formatTime(time)}</span>
            </div>
          ))}
        </div>

        <div className="flex h-14 items-center gap-2 border-b border-r border-white/10 bg-[#0d0e10] px-3 text-zinc-500">
          <Film className="size-3.5" /> Video
        </div>
        <div className="relative h-14 border-b border-white/10 bg-[#15161a]" onPointerDown={(event) => onSeek(clientToTime(event.clientX))}>
          <div className="absolute inset-y-2 overflow-hidden rounded border-2 border-emerald-400 bg-emerald-400/15" style={{ left: `${percent(trimStart)}%`, width: `${percent(trimEnd) - percent(trimStart)}%` }}>
            <div className="pointer-events-none flex h-full items-center justify-center gap-1 opacity-60">
              {Array.from({ length: 18 }, (_, index) => <span key={index} className="h-7 w-2 bg-emerald-300/30" />)}
            </div>
            <button type="button" title="Arrastra para cambiar el inicio" aria-label="Cambiar inicio del clip" className="absolute inset-y-0 left-0 w-3 cursor-ew-resize bg-emerald-400 after:absolute after:bottom-3 after:left-1 after:top-3 after:w-px after:bg-black/50" onPointerDown={(event) => beginDrag(event, { kind: "trim-start", originX: event.clientX, start: trimStart, end: trimEnd })} onPointerMove={moveDrag} onPointerUp={endDrag} />
            <button type="button" title="Arrastra para cambiar el final" aria-label="Cambiar final del clip" className="absolute inset-y-0 right-0 w-3 cursor-ew-resize bg-emerald-400 after:absolute after:bottom-3 after:right-1 after:top-3 after:w-px after:bg-black/50" onPointerDown={(event) => beginDrag(event, { kind: "trim-end", originX: event.clientX, start: trimStart, end: trimEnd })} onPointerMove={moveDrag} onPointerUp={endDrag} />
          </div>
          <div className="pointer-events-none absolute inset-y-0 bg-black/60" style={{ left: 0, width: `${percent(trimStart)}%` }} />
          <div className="pointer-events-none absolute inset-y-0 bg-black/60" style={{ left: `${percent(trimEnd)}%`, right: 0 }} />
        </div>

        <div className="flex h-16 items-center gap-2 border-r border-white/10 bg-[#0d0e10] px-3 text-zinc-500">
          <Captions className="size-3.5" /> Texto
        </div>
        <div className="relative h-16 bg-[#15161a]" onPointerDown={(event) => onSeek(clientToTime(event.clientX))}>
          {subtitles.map((subtitle) => {
            const selected = subtitle.id === selectedSubtitleId;
            return (
              <div
                key={subtitle.id}
                className={`absolute inset-y-2 min-w-3 cursor-grab overflow-hidden rounded border ${selected ? "border-amber-300 bg-amber-300/25" : "border-amber-400/50 bg-amber-400/15"}`}
                style={{ left: `${percent(subtitle.start)}%`, width: `${Math.max(0.35, percent(subtitle.end) - percent(subtitle.start))}%` }}
                title={subtitle.text}
                onPointerDown={(event) => {
                  onSelectSubtitle(subtitle.id);
                  onSeek(subtitle.start);
                  beginDrag(event, { kind: "subtitle-move", id: subtitle.id, originX: event.clientX, start: subtitle.start, end: subtitle.end });
                }}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
              >
                <span className="pointer-events-none block truncate px-3 py-2 text-[10px] text-amber-50">{subtitle.text}</span>
                <button type="button" aria-label="Cambiar inicio del subtítulo" className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-amber-300/80" onPointerDown={(event) => beginDrag(event, { kind: "subtitle-start", id: subtitle.id, originX: event.clientX, start: subtitle.start, end: subtitle.end })} onPointerMove={moveDrag} onPointerUp={endDrag} />
                <button type="button" aria-label="Cambiar final del subtítulo" className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-amber-300/80" onPointerDown={(event) => beginDrag(event, { kind: "subtitle-end", id: subtitle.id, originX: event.clientX, start: subtitle.start, end: subtitle.end })} onPointerMove={moveDrag} onPointerUp={endDrag} />
              </div>
            );
          })}
        </div>

        <div className="pointer-events-none col-start-2 row-start-2 row-end-4 relative z-30">
          <div className="absolute bottom-0 top-0 w-px bg-white shadow-[0_0_6px_rgba(255,255,255,.8)]" style={{ left: `${percent(currentTime)}%` }}>
            <span className="absolute -left-1.5 -top-1 size-3 rotate-45 bg-white" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function formatTime(seconds: number) {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const minutes = Math.floor(safe / 60);
  const remainder = Math.floor(safe % 60);
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}
