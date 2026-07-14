"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Clapperboard, Download, Scissors, Play, Pause } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatSupportMessage, parseApiError } from "@/lib/api-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Timeline } from "@/components/editor/Timeline";

interface TaskDetails {
  id: string;
  source_title: string;
  source_type: string;
  status: string;
  clips_count: number;
}

interface Clip {
  id: string;
  filename: string;
  clip_order: number;
  duration: number;
  start_time: string;
  end_time: string;
  text: string;
  video_url: string;
}

export interface SubtitleChunk {
  id: string;
  text: string;
  start: number;
  end: number;
}

export interface VideoSegment {
  id: string;
  startOffset: number;
  endOffset: number;
  duration: number;
}

const MIN_GAP_SECONDS = 0.25;

const FONTS = [
  "TikTokSans-Regular",
  "Montserrat-Bold",
  "Anton-Regular",
  "Bangers-Regular",
  "PermanentMarker-Regular",
];

export default function TaskEditPage() {
  const params = useParams();
  const { data: session } = useSession();
  const taskApiUrl = "/api/tasks";
  const getClipUrl = (videoUrl: string) =>
    videoUrl.startsWith("/api/") ? videoUrl : `/api${videoUrl}`;

  const [task, setTask] = useState<TaskDetails | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [subtitleChunks, setSubtitleChunks] = useState<SubtitleChunk[]>([]);
  const [videoSegments, setVideoSegments] = useState<VideoSegment[]>([]);
  
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [captionText, setCaptionText] = useState("");
  const [subtitleSize, setSubtitleSize] = useState(52);
  const [subtitleY, setSubtitleY] = useState(78);
  const [subtitleX, setSubtitleX] = useState(50);
  const [fontFamily, setFontFamily] = useState("TikTokSans-Regular");
  
  const [isDragging, setIsDragging] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);

  const [activePlayer, setActivePlayer] = useState<'A' | 'B'>('A');
  const videoRefA = useRef<HTMLVideoElement | null>(null);
  const videoRefB = useRef<HTMLVideoElement | null>(null);

  const selectedClip = useMemo(
    () => clips.find((clip) => clip.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  const activeSubtitleWords = useMemo(() => {
    return subtitleChunks
      .filter(c => currentTime >= c.start && currentTime <= c.end)
      .map(c => c.text);
  }, [currentTime, subtitleChunks]);

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

  const buildSupportError = useCallback(async (response: Response, fallbackMessage: string) => {
    const parsed = await parseApiError(response, fallbackMessage);
    return formatSupportMessage(parsed);
  }, []);

  const fetchEditorData = useCallback(async () => {
    if (!params.id) return;
    setError(null);

    try {
      const taskResponse = await fetch(`${taskApiUrl}/${params.id}`, { cache: "no-store" });
      if (!taskResponse.ok) {
        throw new Error(await buildSupportError(taskResponse, `Failed to fetch task: ${taskResponse.status}`));
      }

      const taskData = (await taskResponse.json()) as TaskDetails;
      setTask(taskData);

      if (taskData.status !== "completed") {
        setClips([]);
        return;
      }

      const clipsResponse = await fetch(`${taskApiUrl}/${params.id}/clips`, { cache: "no-store" });
      if (!clipsResponse.ok) {
        throw new Error(await buildSupportError(clipsResponse, `Failed to fetch clips: ${clipsResponse.status}`));
      }

      const clipsData = await clipsResponse.json();
      const nextClips = (clipsData.clips || []) as Clip[];
      setClips(nextClips);

      setSelectedClipId((current) => {
        if (current && nextClips.some((clip) => clip.id === current)) return current;
        return nextClips[0]?.id ?? null;
      });
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : "Failed to load editor");
    }
  }, [buildSupportError, params.id, taskApiUrl]);

  useEffect(() => {
    const run = async () => {
      setIsLoading(true);
      try {
        await fetchEditorData();
      } finally {
        setIsLoading(false);
      }
    };
    void run();
  }, [fetchEditorData]);

  useEffect(() => {
    if (selectedClip && !isSaving) {
      setVideoSegments([{
        id: `seg-${Date.now()}`,
        startOffset: 0,
        endOffset: selectedClip.duration,
        duration: selectedClip.duration
      }]);
      
      setCurrentTime(0);
      const cleanText = (selectedClip.text || "").replace(/\[\d{2}:\d{2}\s*-\s*\d{2}:\d{2}\]/g, "").replace(/\s+/g, " ").trim();
      setCaptionText(cleanText);
      setSubtitleY(78);
      setSubtitleX(50);
      setSubtitleSize(52);
      
      const chunks: SubtitleChunk[] = [];
      const regex = /\[(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})\]([^\[]+)/g;
      let match;
      let i = 0;
      while ((match = regex.exec(selectedClip.text || "")) !== null) {
        const start = parseInt(match[1]) * 60 + parseInt(match[2]);
        const end = parseInt(match[3]) * 60 + parseInt(match[4]);
        chunks.push({ id: `chunk-${i++}`, text: match[5].trim(), start, end });
      }
      setSubtitleChunks(chunks);
    }
  }, [selectedClipId, isSaving]);

  const handleExportSRT = () => {
    if (!selectedClip || subtitleChunks.length === 0) return;
    let srtContent = "";
    
    const pad = (num: number, size: number) => ('000' + num).slice(size * -1);
    const formatSrtTime = (seconds: number) => {
      const h = Math.floor(seconds / 3600);
      const m = Math.floor((seconds % 3600) / 60);
      const s = Math.floor(seconds % 60);
      const ms = Math.floor((seconds % 1) * 1000);
      return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)},${pad(ms, 3)}`;
    };

    subtitleChunks.forEach((chunk, index) => {
      srtContent += `${index + 1}\n`;
      srtContent += `${formatSrtTime(chunk.start)} --> ${formatSrtTime(chunk.end)}\n`;
      srtContent += `${chunk.text}\n\n`;
    });
    
    const blob = new Blob([srtContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${selectedClip.filename.replace(".mp4", "")}_subtitles.srt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const startExportBackground = async () => {
    if (!selectedClip || !session?.user?.id || !task?.id) return;
    setExportProgress(0);
    setIsExportDialogOpen(false);

    try {
      const payload = {
        caption_text: captionText,
        subtitle_size: subtitleSize,
        subtitle_x: subtitleX,
        subtitle_y: subtitleY,
        font_family: fontFamily,
        video_segments: videoSegments,
        custom_subtitles: subtitleChunks,
      };
      
      const startRes = await fetch(`/api/tasks/${task.id}/clips/${selectedClip.id}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      
      if (!startRes.ok) {
        throw new Error(`Failed to start export: ${await startRes.text()}`);
      }
      
      const { job_id } = await startRes.json();
      
      let isDone = false;
      while (!isDone) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        const statusRes = await fetch(`/api/tasks/${task.id}/clips/${selectedClip.id}/export/${job_id}`);
        if (!statusRes.ok) throw new Error("Failed to get export status");
        
        const statusData = await statusRes.json();
        
        if (statusData.progress !== undefined) {
          setExportProgress(statusData.progress);
        }
        
        if (statusData.status === "completed") {
          isDone = true;
          setExportProgress(100);
          
          const link = document.createElement("a");
          link.href = statusData.output_url;
          link.download = `${selectedClip.filename.replace(".mp4", "")}_export.mp4`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => setExportProgress(null), 3000);
        } else if (statusData.status === "error") {
          throw new Error(statusData.error || "Export failed on server");
        }
      }
      
    } catch (e: any) {
      console.error(e);
      alert(`Export failed: ${e.message}`);
      setExportProgress(null);
    }
  };

  const handleSplitNLE = (splitAt: number) => {
    setVideoSegments(current => {
      let cumulativeTime = 0;
      const newSegments: VideoSegment[] = [];
      let splitDone = false;
      
      for (const seg of current) {
        if (!splitDone && splitAt > cumulativeTime && splitAt < cumulativeTime + seg.duration) {
          const splitPointInSegment = splitAt - cumulativeTime;
          const globalSplitOffset = seg.startOffset + splitPointInSegment;
          
          newSegments.push({
            id: `${seg.id}-a`,
            startOffset: seg.startOffset,
            endOffset: globalSplitOffset,
            duration: splitPointInSegment
          });
          newSegments.push({
            id: `${seg.id}-b`,
            startOffset: globalSplitOffset,
            endOffset: seg.endOffset,
            duration: seg.duration - splitPointInSegment
          });
          splitDone = true;
        } else {
          newSegments.push(seg);
        }
        cumulativeTime += seg.duration;
      }
      return newSegments;
    });
  };

  const activeSegIndexRef = useRef(0);

  const seekTo = useCallback((seconds: number) => {
    const activeVideo = activePlayer === 'A' ? videoRefA.current : videoRefB.current;
    if (!activeVideo || !selectedClip || videoSegments.length === 0) return;
    const maxDuration = videoSegments.reduce((acc, seg) => acc + seg.duration, 0);
    const target = clamp(seconds, 0, maxDuration);
    
    let cumulative = 0;
    for (let i = 0; i < videoSegments.length; i++) {
      const seg = videoSegments[i];
      if (target >= cumulative && target <= cumulative + seg.duration) {
        const offsetInSegment = target - cumulative;
        activeSegIndexRef.current = i;
        activeVideo.currentTime = seg.startOffset + offsetInSegment;
        
        // Pre-seek next segment on the inactive player
        const nextIndex = i + 1;
        const inactiveVideo = activePlayer === 'A' ? videoRefB.current : videoRefA.current;
        if (inactiveVideo && nextIndex < videoSegments.length) {
          inactiveVideo.currentTime = videoSegments[nextIndex].startOffset;
        }
        break;
      }
      cumulative += seg.duration;
    }
    setCurrentTime(target);
  }, [selectedClip, videoSegments, activePlayer]);

  const togglePlay = () => {
    const activeVideo = activePlayer === 'A' ? videoRefA.current : videoRefB.current;
    if (!activeVideo) return;
    if (isPlaying) {
      activeVideo.pause();
      setIsPlaying(false);
    } else {
      activeVideo.play().then(() => {
        setIsPlaying(true);
        // Ensure inactive is pre-seeked and muted
        const inactiveVideo = activePlayer === 'A' ? videoRefB.current : videoRefA.current;
        if (inactiveVideo) {
          inactiveVideo.muted = true;
          const nextIndex = activeSegIndexRef.current + 1;
          if (nextIndex < videoSegments.length) {
            inactiveVideo.currentTime = videoSegments[nextIndex].startOffset;
          }
        }
      }).catch(e => console.error(e));
    }
  };

  useEffect(() => {
    let animationFrameId: number;
    const checkTime = () => {
      const activeVideo = activePlayer === 'A' ? videoRefA.current : videoRefB.current;
      const inactiveVideo = activePlayer === 'A' ? videoRefB.current : videoRefA.current;
      if (!activeVideo || !isPlaying || videoSegments.length === 0) return;
      
      const realTime = activeVideo.currentTime;
      const activeIndex = activeSegIndexRef.current;
      const activeSeg = videoSegments[activeIndex];
      
      if (activeSeg) {
        if (realTime >= activeSeg.endOffset - 0.08) {
          if (activeIndex + 1 < videoSegments.length) {
            if (inactiveVideo) {
              inactiveVideo.muted = false;
              inactiveVideo.play().then(() => {
                activeVideo.pause();
                activeVideo.muted = true;
                
                setActivePlayer(activePlayer === 'A' ? 'B' : 'A');
                activeSegIndexRef.current = activeIndex + 1;
                
                const nextNextIndex = activeIndex + 2;
                if (nextNextIndex < videoSegments.length) {
                  activeVideo.currentTime = videoSegments[nextNextIndex].startOffset;
                }
              }).catch(e => {
                console.error("Ping-pong transition failed, seeking inline", e);
                const nextSeg = videoSegments[activeIndex + 1];
                activeSegIndexRef.current = activeIndex + 1;
                activeVideo.currentTime = nextSeg.startOffset;
              });
            }
            return;
          } else {
            activeVideo.pause();
            setIsPlaying(false);
            seekTo(0);
          }
        } else if (realTime < activeSeg.startOffset - 0.5) {
           activeVideo.currentTime = activeSeg.startOffset;
        }
        
        let cumulative = 0;
        for (let i = 0; i < activeIndex; i++) {
          cumulative += videoSegments[i].duration;
        }
        const timelineTime = cumulative + (realTime - activeSeg.startOffset);
        setCurrentTime(timelineTime);
      }
      animationFrameId = requestAnimationFrame(checkTime);
    };

    if (isPlaying) {
      animationFrameId = requestAnimationFrame(checkTime);
    }
    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [isPlaying, videoSegments, seekTo, activePlayer]);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const container = e.currentTarget.parentElement;
    if (container) {
      const rect = container.getBoundingClientRect();
      const relativeY = e.clientY - rect.top;
      const relativeX = e.clientX - rect.left;
      let percentY = (relativeY / rect.height) * 100;
      let percentX = (relativeX / rect.width) * 100;
      percentY = Math.min(Math.max(percentY, 5), 95);
      percentX = Math.min(Math.max(percentX, 5), 95);
      setSubtitleY(percentY);
      setSubtitleX(percentX);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    setIsDragging(false);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#121214] p-4">
        <Skeleton className="h-10 w-56 mb-4 bg-gray-800" />
        <div className="flex flex-col xl:flex-row gap-4 h-[80vh]">
          <Skeleton className="h-full w-full xl:w-[45%] bg-gray-800" />
          <Skeleton className="h-full w-full xl:w-[55%] bg-gray-800" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#121214] text-gray-200 flex flex-col font-sans">
      <div className="border-b border-[#28282c] bg-[#1a1a1c] shrink-0">
        <div className="mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <Link href={`/tasks/${params.id}`}>
                <Button variant="ghost" size="sm" className="text-gray-300 hover:text-white hover:bg-white/10">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back to Task
                </Button>
              </Link>
              <Badge variant="outline" className="border-gray-700 text-gray-400">CapCut Studio Editor</Badge>
            </div>
            <h1 className="text-xl font-bold text-white">{task?.source_title || "Clip Editor"}</h1>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleExportSRT} disabled={!selectedClip || subtitleChunks.length === 0} variant="outline" className="border-gray-700 bg-transparent text-gray-300 hover:text-white hover:bg-gray-800">
              Download .SRT
            </Button>
            <Button onClick={() => setIsExportDialogOpen(true)} disabled={!selectedClip || exportProgress !== null} className="bg-blue-600 hover:bg-blue-500 text-white">
              <Download className="w-4 h-4 mr-2" />
              {exportProgress !== null ? `Exporting ${exportProgress}%` : "Export Video"}
            </Button>
          </div>
        </div>
      </div>

      <AlertDialog open={isExportDialogOpen} onOpenChange={setIsExportDialogOpen}>
        <AlertDialogContent className="bg-[#1a1a1c] border-[#28282c] text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Export</AlertDialogTitle>
            <AlertDialogDescription className="text-gray-400">
              Your video will begin exporting in the background. You can continue editing while you wait. The file will download automatically when finished.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="ghost" onClick={() => setIsExportDialogOpen(false)} className="hover:bg-gray-800">Cancel</Button>
            <Button onClick={startExportBackground} className="bg-blue-600 hover:bg-blue-500 text-white">Start Export</Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      <div className="flex-1 w-full flex flex-col xl:flex-row overflow-hidden">
        {error && (
          <div className="w-full absolute z-50 p-4">
            <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
          </div>
        )}

        {!task ? (
          <div className="w-full p-4">
            <Alert><AlertDescription>Task not found.</AlertDescription></Alert>
          </div>
        ) : task.status !== "completed" ? (
          <div className="w-full p-8 flex items-center justify-center">
            <Card className="bg-[#1a1a1c] border-[#28282c] text-white">
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-lg font-semibold">This editor is available once processing completes.</p>
                <p className="text-gray-400">Current status: {task.status}</p>
                <Link href={`/tasks/${task.id}`}>
                  <Button variant="outline" className="border-gray-700 hover:bg-gray-800">Return to Task</Button>
                </Link>
              </CardContent>
            </Card>
          </div>
        ) : clips.length === 0 ? (
           <div className="w-full p-8 flex items-center justify-center">
             <Card className="bg-[#1a1a1c] border-[#28282c] text-white">
               <CardContent className="p-8 text-center space-y-3">
                 <p className="text-lg font-semibold">No clips to edit yet.</p>
                 <Link href={`/tasks/${task.id}`}>
                   <Button variant="outline" className="border-gray-700 hover:bg-gray-800">Return to Task</Button>
                 </Link>
               </CardContent>
             </Card>
           </div>
        ) : (
          <>
            <div className="w-full xl:w-[45%] flex flex-col bg-black border-r border-[#28282c] relative shrink-0">
              {selectedClip ? (
                <div 
                  className="h-full w-full flex items-center justify-center relative overflow-hidden group cursor-pointer"
                  onClick={togglePlay}
                >
                  <video
                    ref={videoRefA}
                    key={`${selectedClip.id}-A`}
                    src={getClipUrl(selectedClip.video_url)}
                    controls={false}
                    muted={activePlayer !== 'A'}
                    className={`absolute inset-0 w-full h-full max-h-[85vh] object-contain transition-opacity duration-150 ${activePlayer === 'A' ? 'opacity-100 z-10' : 'opacity-0 z-0'}`}
                  />

                  <video
                    ref={videoRefB}
                    key={`${selectedClip.id}-B`}
                    src={getClipUrl(selectedClip.video_url)}
                    controls={false}
                    muted={activePlayer !== 'B'}
                    className={`absolute inset-0 w-full h-full max-h-[85vh] object-contain transition-opacity duration-150 ${activePlayer === 'B' ? 'opacity-100 z-10' : 'opacity-0 z-0'}`}
                  />
                  
                  {/* Play/Pause overlay indicator */}
                  <div className={`absolute inset-0 flex items-center justify-center pointer-events-none transition-opacity duration-300 z-20 ${isPlaying ? 'opacity-0' : 'opacity-100 bg-black/30'}`}>
                    <div className="w-16 h-16 rounded-full bg-blue-600/80 flex items-center justify-center text-white shadow-lg backdrop-blur-sm">
                      <Play className="w-8 h-8 ml-1" />
                    </div>
                  </div>

                  {captionText && (
                    <div
                      className={`absolute flex items-center justify-center select-none ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
                      style={{
                        top: `${subtitleY}%`,
                        left: `${subtitleX}%`,
                        transform: 'translate(-50%, -50%)',
                        fontFamily: fontFamily,
                        fontWeight: 700,
                        fontSize: `${subtitleSize / 2.5}px`,
                        lineHeight: 1,
                        textShadow: '2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000',
                        color: '#fff',
                        whiteSpace: 'nowrap',
                        touchAction: 'none'
                      }}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                    >
                      {activeSubtitleWords.length > 0 ? (
                        activeSubtitleWords.map((word, index) => (
                          <span key={`${word}-${index}`} style={{ marginRight: index === activeSubtitleWords.length - 1 ? 0 : '0.25em' }}>
                            {word}
                          </span>
                        ))
                      ) : (
                        <span>Subtitle preview</span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-center h-full text-sm text-gray-500">Select a clip to start editing.</div>
              )}
            </div>

            <div className="w-full xl:w-[55%] flex flex-col bg-[#121214] min-h-0">
              
              <div className="flex-1 flex flex-col xl:flex-row border-b border-[#28282c] min-h-[300px]">
                
                <div className="flex-1 border-r border-[#28282c] p-4 flex flex-col gap-4 overflow-y-auto">
                  <h3 className="font-semibold text-white">Subtitles & Text</h3>
                  {selectedClip && (
                    <>
                      <div className="space-y-1">
                        <label className="text-xs text-gray-400">Font Family</label>
                        <Select value={fontFamily} onValueChange={setFontFamily}>
                          <SelectTrigger className="w-full bg-[#1a1a1c] border-[#28282c] text-gray-200">
                            <SelectValue placeholder="Select Font" />
                          </SelectTrigger>
                          <SelectContent className="bg-[#1a1a1c] border-[#28282c] text-gray-200">
                            {FONTS.map(f => (
                              <SelectItem key={f} value={f} style={{ fontFamily: f }}>{f}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs text-gray-400">
                          <span>Subtitle Size</span>
                          <span>{subtitleSize}</span>
                        </div>
                        <Slider min={28} max={88} step={1} value={[subtitleSize]} onValueChange={(v) => setSubtitleSize(v[0] || 52)} className="py-2" />
                      </div>

                      <textarea
                        value={captionText}
                        onChange={(e) => setCaptionText(e.target.value)}
                        placeholder="Edit subtitle script (Auto-syncs in timeline)"
                        className="w-full flex-1 rounded-md bg-[#1a1a1c] border border-[#28282c] px-3 py-2 text-sm text-gray-200 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none min-h-[100px]"
                      />
                    </>
                  )}
                </div>

                <div className="flex-1 p-4 flex flex-col gap-4 overflow-y-auto bg-[#1a1a1c]">
                  <h2 className="font-semibold text-white flex items-center gap-2">
                    <Clapperboard className="w-4 h-4" />
                    Clip Selection
                  </h2>
                  <div className="grid grid-cols-2 gap-2">
                    {clips.map((clip) => {
                      const isActive = clip.id === selectedClipId;
                      return (
                        <button
                          key={clip.id}
                          type="button"
                          onClick={() => setSelectedClipId(clip.id)}
                          className={`text-left rounded-lg border p-3 transition ${
                            isActive ? "border-blue-500 bg-blue-500/10" : "border-[#28282c] hover:border-gray-600 bg-[#121214]"
                          }`}
                        >
                          <p className="font-medium text-sm text-gray-200">Clip {clip.clip_order}</p>
                          <p className="text-xs text-gray-500">{formatDuration(clip.duration)}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="h-[400px] p-4 flex flex-col overflow-hidden bg-[#121214] shrink-0">
                 {selectedClip ? (
                   <>
                     <div className="flex justify-between items-center mb-2">
                        <span className="text-sm font-semibold text-gray-300">Timeline</span>
                        <Button onClick={() => handleSplitNLE(currentTime)} size="sm" variant="secondary" className="bg-[#28282c] hover:bg-[#323238] text-white">
                          <Scissors className="w-3.5 h-3.5 mr-2" /> Split at Playhead
                        </Button>
                     </div>
                     <Timeline
                        duration={videoSegments.reduce((a, b) => a + b.duration, 0)}
                        currentTime={currentTime}
                        videoSegments={videoSegments}
                        onVideoSegmentsChange={setVideoSegments}
                        subtitleChunks={subtitleChunks}
                        onSubtitleChunksChange={setSubtitleChunks}
                        onSeek={seekTo}
                        onSplitAtPlayhead={() => handleSplitNLE(currentTime)}
                     />
                   </>
                 ) : (
                   <div className="w-full h-full border border-dashed border-[#28282c] rounded-lg flex items-center justify-center text-gray-600 text-sm">
                     Timeline available after selecting a clip
                   </div>
                 )}
              </div>

            </div>
          </>
        )}
      </div>
    </div>
  );
}
