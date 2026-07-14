"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SubtitleChunk, VideoSegment } from "@/app/tasks/[id]/edit/page";

interface TimelineProps {
  duration: number; // Total timeline duration
  currentTime: number;
  videoSegments: VideoSegment[];
  onVideoSegmentsChange: (segments: VideoSegment[]) => void;
  subtitleChunks: SubtitleChunk[];
  onSubtitleChunksChange: (chunks: SubtitleChunk[]) => void;
  onSeek: (time: number) => void;
  onSplitAtPlayhead: () => void;
  selectedSegIndex?: number | null;
  onSelectedSegIndexChange?: (idx: number | null) => void;
}

const RULER_HEIGHT = 22;
const VIDEO_TRACK_HEIGHT = 44;
const SUBTITLE_TRACK_HEIGHT = 44;
const TOTAL_HEIGHT = RULER_HEIGHT + VIDEO_TRACK_HEIGHT + SUBTITLE_TRACK_HEIGHT + 16;

function formatTimeRuler(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function Timeline({
  duration,
  currentTime,
  videoSegments,
  onVideoSegmentsChange,
  subtitleChunks,
  onSubtitleChunksChange,
  onSeek,
  onSplitAtPlayhead,
  selectedSegIndex,
  onSelectedSegIndexChange,
}: TimelineProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  
  const [isDragging, setIsDragging] = useState(false);
  const [dragType, setDragType] = useState<
    | "playhead"
    | "subMove"
    | "subTrimStart"
    | "subTrimEnd"
    | "segTrimStart"
    | "segTrimEnd"
    | null
  >(null);
  
  const [activeSubId, setActiveSubId] = useState<string | null>(null);
  const [activeSegId, setActiveSegId] = useState<string | null>(null);
  const [editingChunkId, setEditingChunkId] = useState<string | null>(null);
  
  const [dragInitialChunk, setDragInitialChunk] = useState<SubtitleChunk | null>(null);
  const [dragInitialSeg, setDragInitialSeg] = useState<VideoSegment | null>(null);
  const [dragInitialMouseTime, setDragInitialMouseTime] = useState<number>(0);
  
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dropPosition, setDropPosition] = useState<"left" | "right" | null>(null);

  const timeToX = useCallback(
    (time: number, width: number) => {
      if (duration <= 0) return 0;
      return (time / duration) * width;
    },
    [duration]
  );

  const xToTime = useCallback(
    (x: number, width: number) => {
      if (width <= 0) return 0;
      return Math.max(0, Math.min(duration, (x / width) * duration));
    },
    [duration]
  );

  const getMouseTime = useCallback(
    (e: MouseEvent | React.MouseEvent) => {
      if (!containerRef.current) return 0;
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      return xToTime(x, rect.width);
    },
    [xToTime]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent, type: typeof dragType, id?: string) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
      setDragType(type);
      setDragInitialMouseTime(getMouseTime(e));
      
      if (type?.startsWith("sub") && id) {
        setActiveSubId(id);
        const chunk = subtitleChunks.find((c) => c.id === id);
        if (chunk) setDragInitialChunk({ ...chunk });
      } else if (type?.startsWith("seg") && id) {
        setActiveSegId(id);
        const seg = videoSegments.find((s) => s.id === id);
        if (seg) setDragInitialSeg({ ...seg });
      }
    },
    [subtitleChunks, videoSegments, getMouseTime]
  );

  const handleContainerMouseDown = useCallback(
    (e: React.MouseEvent) => {
      const time = getMouseTime(e);
      onSeek(time);
      setIsDragging(true);
      setDragType("playhead");
    },
    [getMouseTime, onSeek]
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const time = getMouseTime(e);
      const timeDelta = time - dragInitialMouseTime;

      if (dragType === "playhead") {
        onSeek(time);
      } else if (dragType?.startsWith("sub") && activeSubId && dragInitialChunk) {
        onSubtitleChunksChange(
          subtitleChunks.map((chunk) => {
            if (chunk.id === activeSubId) {
              if (dragType === "subMove") {
                const chunkDuration = dragInitialChunk.end - dragInitialChunk.start;
                let newStart = dragInitialChunk.start + timeDelta;
                let newEnd = newStart + chunkDuration;
                if (newStart < 0) {
                  newStart = 0;
                  newEnd = chunkDuration;
                }
                if (newEnd > duration) {
                  newEnd = duration;
                  newStart = duration - chunkDuration;
                }
                return { ...chunk, start: newStart, end: newEnd };
              } else if (dragType === "subTrimStart") {
                const newStart = Math.max(0, Math.min(dragInitialChunk.start + timeDelta, chunk.end - 0.1));
                return { ...chunk, start: newStart };
              } else if (dragType === "subTrimEnd") {
                const newEnd = Math.min(duration, Math.max(dragInitialChunk.end + timeDelta, chunk.start + 0.1));
                return { ...chunk, end: newEnd };
              }
            }
            return chunk;
          })
        );
      } else if (dragType?.startsWith("seg") && activeSegId && dragInitialSeg) {
        onVideoSegmentsChange(
          videoSegments.map((seg) => {
            if (seg.id === activeSegId) {
              if (dragType === "segTrimStart") {
                // Adjust startOffset based on timeDelta
                // If we move right, timeDelta > 0, startOffset increases, duration decreases
                let newStartOffset = dragInitialSeg.startOffset + timeDelta;
                if (newStartOffset > dragInitialSeg.endOffset - 0.25) {
                  newStartOffset = dragInitialSeg.endOffset - 0.25;
                }
                if (newStartOffset < 0) newStartOffset = 0;
                return { ...seg, startOffset: newStartOffset, duration: seg.endOffset - newStartOffset };
              } else if (dragType === "segTrimEnd") {
                // Adjust endOffset
                let newEndOffset = dragInitialSeg.endOffset + timeDelta;
                if (newEndOffset < dragInitialSeg.startOffset + 0.25) {
                  newEndOffset = dragInitialSeg.startOffset + 0.25;
                }
                // Technically there's a max limit from the source video but we don't have it here directly,
                // assume it's bounded on the backend or we just let it grow up to the original duration.
                return { ...seg, endOffset: newEndOffset, duration: newEndOffset - seg.startOffset };
              }
            }
            return seg;
          })
        );
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setDragType(null);
      setActiveSubId(null);
      setActiveSegId(null);
      setDragInitialChunk(null);
      setDragInitialSeg(null);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [
    isDragging, dragType, activeSubId, activeSegId, dragInitialChunk, dragInitialSeg, dragInitialMouseTime,
    getMouseTime, onSeek, onVideoSegmentsChange, onSubtitleChunksChange,
    subtitleChunks, videoSegments, duration
  ]);

  const viewportWidth = wrapperRef.current?.clientWidth ?? 800;
  const width = Math.max(viewportWidth * zoomLevel, viewportWidth);
  const playheadX = timeToX(currentTime, width);

  const rulerTicks: { time: number; x: number; major: boolean }[] = [];
  if (duration > 0) {
    const interval = duration <= 10 ? 1 : duration <= 30 ? 2 : duration <= 60 ? 5 : 10;
    for (let t = 0; t <= duration; t += interval) {
      rulerTicks.push({ time: t, x: timeToX(t, width), major: true });
    }
    const minorInterval = interval / 2;
    if (minorInterval >= 0.5) {
      for (let t = minorInterval; t < duration; t += interval) {
        rulerTicks.push({ time: t, x: timeToX(t, width), major: false });
      }
    }
  }

  // Calculate layout for video segments
  let cumulativeTime = 0;
  const renderedSegments = videoSegments.map(seg => {
    const startX = timeToX(cumulativeTime, width);
    const w = timeToX(seg.duration, width);
    cumulativeTime += seg.duration;
    return { ...seg, startX, width: w };
  });

  const handleMoveSegLeft = (index: number) => {
    if (index === 0) return;
    const newSegs = [...videoSegments];
    [newSegs[index - 1], newSegs[index]] = [newSegs[index], newSegs[index - 1]];
    onVideoSegmentsChange(newSegs);
  };

  const handleMoveSegRight = (index: number) => {
    if (index === videoSegments.length - 1) return;
    const newSegs = [...videoSegments];
    [newSegs[index], newSegs[index + 1]] = [newSegs[index + 1], newSegs[index]];
    onVideoSegmentsChange(newSegs);
  };

  const handleDeleteSeg = (index: number) => {
    if (videoSegments.length <= 1) return; // don't delete last one
    const newSegs = [...videoSegments];
    newSegs.splice(index, 1);
    onVideoSegmentsChange(newSegs);
  };

  const handleToggleMute = (index: number) => {
    const newSegs = [...videoSegments];
    newSegs[index] = { ...newSegs[index], isMuted: !newSegs[index].isMuted };
    onVideoSegmentsChange(newSegs);
  };

  return (
    <div className="w-full select-none" ref={wrapperRef}>
      {/* Zoom Controls */}
      <div className="flex justify-end gap-2 mb-2">
        <button
          onClick={() => setZoomLevel(Math.max(1, zoomLevel - 1))}
          className="px-2 py-1 bg-[#28282c] rounded text-xs hover:bg-[#323236] text-gray-300"
          disabled={zoomLevel <= 1}
        >
          Zoom -
        </button>
        <span className="px-2 py-1 text-xs text-gray-400">{zoomLevel}x</span>
        <button
          onClick={() => setZoomLevel(Math.min(10, zoomLevel + 1))}
          className="px-2 py-1 bg-[#28282c] rounded text-xs hover:bg-[#323236] text-gray-300"
          disabled={zoomLevel >= 10}
        >
          Zoom +
        </button>
      </div>

      <div className="overflow-x-auto pb-2 custom-scrollbar">
        <div
          ref={containerRef}
          className="relative bg-[#1a1a1c] border border-[#28282c] rounded-lg overflow-hidden cursor-crosshair"
          style={{ height: TOTAL_HEIGHT, width: width }}
          onMouseDown={handleContainerMouseDown}
        >
        {/* Ruler */}
        <div className="absolute top-0 left-0 right-0" style={{ height: RULER_HEIGHT }}>
          <div className="relative w-full h-full bg-[#121214] border-b border-[#28282c]">
            {rulerTicks.map((tick, i) => (
              <div key={i} className="absolute top-0" style={{ left: tick.x }}>
                <div
                  className={`w-px ${tick.major ? "h-3 bg-gray-500" : "h-2 bg-gray-700"}`}
                  style={{ marginTop: tick.major ? 0 : 4 }}
                />
                {tick.major && (
                  <span className="absolute top-3 text-[9px] text-gray-400 -translate-x-1/2 tabular-nums">
                    {formatTimeRuler(tick.time)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Video track */}
        <div className="absolute left-0 right-0" style={{ top: RULER_HEIGHT + 4, height: VIDEO_TRACK_HEIGHT }}>
          <div className="absolute inset-0 mx-1 rounded bg-[#121214] border border-[#28282c]" />
          
          {renderedSegments.map((seg, i) => {
            const isDragged = draggedIndex === i;
            const isHovered = dragOverIndex === i;
            const isSelected = selectedSegIndex === i;
            
            let bgClass = "bg-blue-600/40 border-blue-500/50 group hover:bg-blue-600/60";
            if (seg.isMuted) {
              bgClass = "bg-gray-600/40 border-gray-500/50 group hover:bg-gray-500/60";
            }
            if (isDragged) {
              bgClass = "bg-blue-600/10 border-blue-500/30 border-dashed opacity-40 scale-95";
            } else if (isSelected && !seg.isMuted) {
              bgClass = "bg-blue-600/60 border-white ring-2 ring-blue-500/50 shadow-[0_0_12px_rgba(59,130,246,0.5)] z-20";
            } else if (isSelected && seg.isMuted) {
              bgClass = "bg-gray-500/60 border-white ring-2 ring-gray-400/50 shadow-[0_0_12px_rgba(156,163,175,0.5)] z-20";
            }

            return (
              <div
                key={seg.id}
                className={`absolute rounded transition-all z-10 flex border ${bgClass}`}
                style={{ left: seg.startX + 4, width: Math.max(10, seg.width - 2), top: 2, height: 40 }}
              >
                {/* Visual Drop Indicators (Insertion Guides) */}
                {isHovered && dropPosition === "left" && (
                  <div className="absolute left-0 top-0 bottom-0 w-1 bg-sky-400 z-30 shadow-[0_0_8px_#38bdf8] pointer-events-none rounded-l animate-pulse" />
                )}
                {isHovered && dropPosition === "right" && (
                  <div className="absolute right-0 top-0 bottom-0 w-1 bg-sky-400 z-30 shadow-[0_0_8px_#38bdf8] pointer-events-none rounded-r animate-pulse" />
                )}

                <div 
                  className="w-3 h-full cursor-col-resize bg-blue-400/50 hover:bg-blue-400 shrink-0 rounded-l"
                  onMouseDown={(e) => handleMouseDown(e, "segTrimStart", seg.id)}
                />
                
                <div 
                  className="flex-1 overflow-hidden relative flex items-center justify-center cursor-grab active:cursor-grabbing"
                  draggable={true}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectedSegIndexChange?.(i);
                  }}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", i.toString());
                    e.dataTransfer.effectAllowed = "move";
                    setDraggedIndex(i);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = e.clientX - rect.left;
                    const position = x < rect.width / 2 ? "left" : "right";
                    setDragOverIndex(i);
                    setDropPosition(position);
                  }}
                  onDragLeave={() => {
                    setDragOverIndex(null);
                    setDropPosition(null);
                  }}
                  onDragEnd={() => {
                    setDraggedIndex(null);
                    setDragOverIndex(null);
                    setDropPosition(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const fromIndex = parseInt(e.dataTransfer.getData("text/plain"));
                    if (isNaN(fromIndex)) return;
                    
                    let toIndex = i;
                    if (dropPosition === "right") {
                      toIndex = i + 1;
                    }
                    
                    if (fromIndex < toIndex) {
                      toIndex--;
                    }
                    
                    if (fromIndex !== toIndex) {
                      const newSegs = [...videoSegments];
                      const [moved] = newSegs.splice(fromIndex, 1);
                      newSegs.splice(toIndex, 0, moved);
                      onVideoSegmentsChange(newSegs);
                    }
                    
                    setDraggedIndex(null);
                    setDragOverIndex(null);
                    setDropPosition(null);
                  }}
                >
                  <span className={`text-[10px] font-medium truncate pointer-events-none ${seg.isMuted ? 'text-gray-300' : 'text-blue-200'}`}>
                    Video {i + 1} {seg.isMuted ? '(Muted)' : ''}
                  </span>
                  
                  {/* Hover actions */}
                  <div className="absolute inset-0 bg-black/60 hidden group-hover:flex items-center justify-center gap-1">
                    <button onClick={(e) => { e.stopPropagation(); handleToggleMute(i); }} className="p-1 hover:bg-white/20 rounded" title={seg.isMuted ? "Unmute" : "Mute"}>
                      {seg.isMuted ? (
                        <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                      ) : (
                        <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                      )}
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); handleMoveSegLeft(i); }} className="p-1 hover:bg-white/20 rounded disabled:opacity-30" disabled={i === 0}>
                      <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M15 18l-6-6 6-6"/></svg>
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); handleDeleteSeg(i); }} className="p-1 hover:bg-red-500/50 rounded" disabled={videoSegments.length <= 1}>
                      <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M18 6L6 18M6 6l12 12"/></svg>
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); handleMoveSegRight(i); }} className="p-1 hover:bg-white/20 rounded disabled:opacity-30" disabled={i === videoSegments.length - 1}>
                      <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M9 18l6-6-6-6"/></svg>
                    </button>
                  </div>
                </div>
                
                <div 
                  className="w-3 h-full cursor-col-resize bg-blue-400/50 hover:bg-blue-400 shrink-0 rounded-r"
                  onMouseDown={(e) => handleMouseDown(e, "segTrimEnd", seg.id)}
                />
              </div>
            );
          })}
        </div>

        {/* Subtitle track */}
        <div className="absolute left-0 right-0" style={{ top: RULER_HEIGHT + VIDEO_TRACK_HEIGHT + 8, height: SUBTITLE_TRACK_HEIGHT }}>
          <div className="absolute inset-0 mx-1 rounded bg-[#121214] border border-[#28282c]" />

          {subtitleChunks.map((chunk) => {
            const x = timeToX(chunk.start, width);
            const w = Math.max(6, timeToX(chunk.end, width) - x);
            return (
              <div
                key={chunk.id}
                className="absolute rounded bg-emerald-500/40 border border-emerald-400/50 group hover:bg-emerald-500/60 transition-colors z-10 flex"
                style={{ left: x + 4, width: w, top: 4, height: 36 }}
                onMouseDown={(e) => handleMouseDown(e, "subMove", chunk.id)}
                title={chunk.text}
              >
                <div 
                  className="w-2 h-full cursor-col-resize hover:bg-emerald-400 shrink-0"
                  onMouseDown={(e) => handleMouseDown(e, "subTrimStart", chunk.id)}
                />
                
                <div 
                  className="flex-1 overflow-hidden cursor-grab active:cursor-grabbing flex items-center justify-center"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingChunkId(chunk.id);
                  }}
                >
                  {editingChunkId === chunk.id ? (
                    <input
                      autoFocus
                      type="text"
                      className="w-full bg-transparent text-[10px] text-white text-center outline-none px-1"
                      defaultValue={chunk.text}
                      onBlur={(e) => {
                        const newText = e.target.value;
                        onSubtitleChunksChange(subtitleChunks.map(c => c.id === chunk.id ? { ...c, text: newText } : c));
                        setEditingChunkId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      onMouseDown={e => e.stopPropagation()}
                    />
                  ) : (
                    <span className="text-[10px] text-emerald-200 px-1 truncate pointer-events-none">
                      {chunk.text}
                    </span>
                  )}
                </div>
                
                <div 
                  className="w-2 h-full cursor-col-resize hover:bg-emerald-400 shrink-0"
                  onMouseDown={(e) => handleMouseDown(e, "subTrimEnd", chunk.id)}
                />
              </div>
            );
          })}
        </div>

        {/* Playhead */}
        <div className="absolute top-0 bottom-0 z-20 pointer-events-none" style={{ left: playheadX }}>
          <div
            className="absolute -top-0 -translate-x-1/2 w-3 h-3 bg-red-500 pointer-events-auto cursor-col-resize"
            style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
            onMouseDown={(e) => handleMouseDown(e, "playhead")}
          />
          <div className="absolute top-3 bottom-0 w-px bg-red-500 -translate-x-1/2 shadow-[0_0_4px_rgba(239,68,68,0.5)]" />
        </div>
        </div>
      </div>
    </div>
  );
}
