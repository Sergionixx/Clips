"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Clapperboard, Download, Scissors, Play, Pause, Volume2, Settings, Sparkles, Check, FileVideo, Layers, AspectRatio, Undo2, Redo2 } from "lucide-react";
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
import { ThemeToggle } from "@/components/theme-toggle";
import { useHistory } from "@/hooks/use-history";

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

export interface TranscriptWord {
  text: string;
  start: number;
  end: number;
}

export interface VideoSegment {
  id: string;
  startOffset: number;
  endOffset: number;
  duration: number;
  volume?: number;
  transition?: "cut" | "fade" | "dissolve";
  isMuted?: boolean;
}

const MIN_GAP_SECONDS = 0.25;

const FONTS = [
  "TikTokSans-Regular",
  "THEBOLDFONT",
  "Montserrat-Bold",
  "BebasNeue-Regular",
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
  const [transcriptWords, setTranscriptWords] = useState<TranscriptWord[]>([]);
  
  const editorHistory = useHistory({
    videoSegments: [] as VideoSegment[],
    subtitleChunks: [] as SubtitleChunk[],
    captionTemplate: "default",
    fontFamily: "TikTokSans-Regular",
    subtitleSize: 52,
    subtitleY: 78,
    subtitleX: 50,
  });

  const { videoSegments, subtitleChunks, captionTemplate, fontFamily, subtitleSize, subtitleY, subtitleX } = editorHistory.state;

  const setVideoSegments = useCallback((value: React.SetStateAction<VideoSegment[]>) => {
    editorHistory.set((curr) => ({ ...curr, videoSegments: typeof value === 'function' ? value(curr.videoSegments) : value }));
  }, [editorHistory]);

  const setSubtitleChunks = useCallback((value: React.SetStateAction<SubtitleChunk[]>) => {
    editorHistory.set((curr) => ({ ...curr, subtitleChunks: typeof value === 'function' ? value(curr.subtitleChunks) : value }));
  }, [editorHistory]);

  const setCaptionTemplate = useCallback((value: React.SetStateAction<string>) => {
    editorHistory.set((curr) => ({ ...curr, captionTemplate: typeof value === 'function' ? value(curr.captionTemplate) : value }));
  }, [editorHistory]);

  const setFontFamily = useCallback((value: React.SetStateAction<string>) => {
    editorHistory.set((curr) => ({ ...curr, fontFamily: typeof value === 'function' ? value(curr.fontFamily) : value }));
  }, [editorHistory]);

  const setSubtitleSize = useCallback((value: React.SetStateAction<number>) => {
    editorHistory.set((curr) => ({ ...curr, subtitleSize: typeof value === 'function' ? value(curr.subtitleSize) : value }));
  }, [editorHistory]);

  const setSubtitleY = useCallback((value: React.SetStateAction<number>) => {
    editorHistory.set((curr) => ({ ...curr, subtitleY: typeof value === 'function' ? value(curr.subtitleY) : value }));
  }, [editorHistory]);

  const setSubtitleX = useCallback((value: React.SetStateAction<number>) => {
    editorHistory.set((curr) => ({ ...curr, subtitleX: typeof value === 'function' ? value(curr.subtitleX) : value }));
  }, [editorHistory]);
  
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [captionText, setCaptionText] = useState("");
  
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [burnSubtitles, setBurnSubtitles] = useState(true);

  // New features state
  const [selectedSegIndex, setSelectedSegIndex] = useState<number | null>(0);
  const [exportFormats, setExportFormats] = useState({ vertical: true, original: false, square: false });
  const [faceTracking, setFaceTracking] = useState(false);
  const [activeExports, setActiveExports] = useState<Array<{ format: string; progress: number; status: string; error?: string }>>([]);
  
  // View Toggle State
  const [showFullOriginal, setShowFullOriginal] = useState(false);

  // Atajos de Teclado
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignorar si el usuario está escribiendo en campos de texto
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.getAttribute("contenteditable") === "true") {
        return;
      }
      
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        seekTo(Math.max(0, currentTime - 1));
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        seekTo(currentTime + 1);
      } else if (e.code === "KeyS") {
        e.preventDefault();
        handleSplitNLE(currentTime);
      } else if (e.code === "KeyZ" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (e.shiftKey) {
          editorHistory.redo();
        } else {
          editorHistory.undo();
        }
      } else if (e.code === "KeyY" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        editorHistory.redo();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPlaying, currentTime, videoSegments]);

  const [activePlayer, setActivePlayer] = useState<'A' | 'B'>('A');
  const videoRefA = useRef<HTMLVideoElement | null>(null);
  const videoRefB = useRef<HTMLVideoElement | null>(null);
  const dragJustFinished = useRef(false);

  const selectedClip = useMemo(
    () => clips.find((clip) => clip.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  const karaokeChunks = useMemo(() => {
    if (!transcriptWords || transcriptWords.length === 0) return [];
    const maxWords = 4;
    const chunks = [];
    let currentChunk = [];
    for (const word of transcriptWords) {
      if (currentChunk.length === 0) {
        currentChunk.push(word);
        continue;
      }
      const prevWord = currentChunk[currentChunk.length - 1];
      const gap = (word.start - prevWord.end);
      if (currentChunk.length >= maxWords || gap > 0.4) {
        chunks.push(currentChunk);
        currentChunk = [word];
      } else {
        currentChunk.push(word);
      }
    }
    if (currentChunk.length > 0) {
      chunks.push(currentChunk);
    }
    return chunks;
  }, [transcriptWords]);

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
      // Create initial segment.
      // Note: Ideally, we'd receive the 'source_duration' from backend to map the FULL video if in Original mode.
      // For now, we assume selectedClip.duration is the cut duration, but if showFullOriginal was true, we'd need the real duration.
      // We will map just the clip as active. In the future, the backend will send ALL segments including silenced ones.
      setVideoSegments([{
        id: `seg-${Date.now()}`,
        startOffset: 0,
        endOffset: selectedClip.duration,
        duration: selectedClip.duration,
        isMuted: false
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
      
      const fetchTranscript = async () => {
        try {
          const res = await fetch(`${taskApiUrl}/${params.id}/clips/${selectedClip.id}/word-timings`);
          if (res.ok) {
            const data = await res.json();
            if (data && data.word_timings) {
              setTranscriptWords(data.word_timings);
              
              if (chunks.length === 0) {
                const maxWords = 4;
                const newChunks: SubtitleChunk[] = [];
                let currentChunk: any[] = [];
                let chunkIdx = 0;
                
                for (const word of data.word_timings) {
                  if (currentChunk.length === 0) {
                    currentChunk.push(word);
                    continue;
                  }
                  const prevWord = currentChunk[currentChunk.length - 1];
                  const gap = (word.start - prevWord.end);
                  if (currentChunk.length >= maxWords || gap > 0.4) {
                    const text = currentChunk.map(w => w.text).join(' ');
                    const start = currentChunk[0].start;
                    const end = currentChunk[currentChunk.length - 1].end;
                    newChunks.push({ id: `chunk-${chunkIdx++}`, text, start, end });
                    currentChunk = [word];
                  } else {
                    currentChunk.push(word);
                  }
                }
                if (currentChunk.length > 0) {
                  const text = currentChunk.map(w => w.text).join(' ');
                  const start = currentChunk[0].start;
                  const end = currentChunk[currentChunk.length - 1].end;
                  newChunks.push({ id: `chunk-${chunkIdx++}`, text, start, end });
                }
                setSubtitleChunks(newChunks);
              }
            }
          }
        } catch (e) {
          console.error("Failed to fetch transcript", e);
        }
      };
      fetchTranscript();
    }
  }, [selectedClip, isSaving, params.id, taskApiUrl]);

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
    
    // Get formats chosen by user
    const formats = Object.entries(exportFormats)
      .filter(([_, enabled]) => enabled)
      .map(([fmt]) => fmt);
      
    if (formats.length === 0) {
      alert("Please select at least one format to export.");
      return;
    }

    setIsExportDialogOpen(false);
    setExportProgress(0);

    try {
      const payload = {
        caption_text: captionText,
        subtitle_size: subtitleSize,
        subtitle_x: subtitleX,
        subtitle_y: subtitleY,
        font_family: fontFamily,
        video_segments: videoSegments,
        custom_subtitles: subtitleChunks,
        formats: formats,
        face_tracking: faceTracking,
        caption_template: captionTemplate,
        burn_subtitles: burnSubtitles,
      };
      
      const startRes = await fetch(`/api/tasks/${task.id}/clips/${selectedClip.id}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      
      if (!startRes.ok) {
        throw new Error(`Failed to start export: ${await startRes.text()}`);
      }
      
      const { jobs } = (await startRes.json()) as { jobs: Array<{ format: string; job_id: string }> };
      
      // Initialize active exports tracker state
      const initialActive = jobs.map(j => ({ format: j.format, progress: 0, status: "processing" }));
      setActiveExports(initialActive);

      // Start parallel polling loops for each job
      const pollPromises = jobs.map(async (job) => {
        let isDone = false;
        while (!isDone) {
          await new Promise(resolve => setTimeout(resolve, 2500));
          
          const statusRes = await fetch(`/api/tasks/${task.id}/clips/${selectedClip.id}/export/${job.job_id}`);
          if (!statusRes.ok) continue;
          
          const statusData = await statusRes.json();
          const progress = statusData.progress ?? 0;
          
          setActiveExports(current => 
            current.map(c => c.format === job.format ? { ...c, progress, status: statusData.status } : c)
          );
          
          if (statusData.status === "completed") {
            isDone = true;
            // Trigger download for this format
            const link = document.createElement("a");
            link.href = statusData.output_url;
            link.download = `${selectedClip.filename.replace(".mp4", "")}_export_${job.format}.mp4`;
            document.body.appendChild(link);
            link.click();
            link.remove();
          } else if (statusData.status === "error") {
            isDone = true;
            setActiveExports(current => 
              current.map(c => c.format === job.format ? { ...c, status: "error", error: statusData.error } : c)
            );
          }
        }
      });

      // Track general progress bar as average progress of all jobs
      const intervalId = setInterval(() => {
        setActiveExports(current => {
          if (current.length === 0) return current;
          const avg = Math.round(current.reduce((sum, c) => sum + c.progress, 0) / current.length);
          setExportProgress(avg);
          
          const allCompleted = current.every(c => c.status === "completed" || c.status === "error");
          if (allCompleted) {
            clearInterval(intervalId);
            setTimeout(() => {
              setExportProgress(null);
              setActiveExports([]);
            }, 5000);
          }
          return current;
        });
      }, 1000);

      await Promise.all(pollPromises);
    } catch (e: unknown) {
      console.error(e);
      const errMsg = e instanceof Error ? e.message : String(e);
      alert(`Export failed: ${errMsg}`);
      setExportProgress(null);
      setActiveExports([]);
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
    if (isDragging || dragJustFinished.current) {
      return;
    }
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
        
        // Jump cut logic: if the current segment is muted, skip it instantly
        if (activeSeg.isMuted) {
           if (activeIndex + 1 < videoSegments.length) {
              const nextSeg = videoSegments[activeIndex + 1];
              activeSegIndexRef.current = activeIndex + 1;
              activeVideo.currentTime = nextSeg.startOffset;
              return;
           } else {
              activeVideo.pause();
              setIsPlaying(false);
              seekTo(0);
              return;
           }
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
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    
    const activeVideo = activePlayer === 'A' ? videoRefA.current : videoRefB.current;
    if (activeVideo) {
      const rect = activeVideo.getBoundingClientRect();
      const currentPixelX = (subtitleX / 100) * rect.width + rect.left;
      const currentPixelY = (subtitleY / 100) * rect.height + rect.top;
      
      setDragOffset({
        x: e.clientX - currentPixelX,
        y: e.clientY - currentPixelY,
      });
    }

    setIsDragging(true);
    dragJustFinished.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    dragJustFinished.current = true;
    const activeVideo = activePlayer === 'A' ? videoRefA.current : videoRefB.current;
    if (!activeVideo) return;

    const rect = activeVideo.getBoundingClientRect();
    const videoWidth = activeVideo.videoWidth;
    const videoHeight = activeVideo.videoHeight;

    if (videoWidth && videoHeight) {
      const videoRatio = videoWidth / videoHeight;
      const containerRatio = rect.width / rect.height;

      let actualWidth = rect.width;
      let actualHeight = rect.height;
      let actualLeft = 0;
      let actualTop = 0;

      if (containerRatio > videoRatio) {
        // Pillarboxed (bars on left/right)
        actualWidth = rect.height * videoRatio;
        actualLeft = (rect.width - actualWidth) / 2;
      } else {
        // Letterboxed (bars on top/bottom)
        actualHeight = rect.width / videoRatio;
        actualTop = (rect.height - actualHeight) / 2;
      }

      const clientX = e.clientX - dragOffset.x - rect.left;
      const clientY = e.clientY - dragOffset.y - rect.top;

      // Clamp client coordinates to actual visual bounds of the video content
      const clampedX = Math.max(actualLeft, Math.min(actualLeft + actualWidth, clientX));
      const clampedY = Math.max(actualTop, Math.min(actualTop + actualHeight, clientY));

      const percentX = (clampedX / rect.width) * 100;
      const percentY = (clampedY / rect.height) * 100;

      setSubtitleX(percentX);
      setSubtitleY(percentY);
    } else {
      const relativeY = e.clientY - dragOffset.y - rect.top;
      const relativeX = e.clientX - dragOffset.x - rect.left;
      let percentY = (relativeY / rect.height) * 100;
      let percentX = (relativeX / rect.width) * 100;
      percentY = Math.min(Math.max(percentY, 5), 95);
      percentX = Math.min(Math.max(percentX, 5), 95);
      setSubtitleX(percentX);
      setSubtitleY(percentY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.currentTarget.releasePointerCapture(e.pointerId);
    setIsDragging(false);
    setTimeout(() => {
      dragJustFinished.current = false;
    }, 100);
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
    <div className="h-screen overflow-hidden bg-[#121214] text-gray-200 flex flex-col font-sans">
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
            <Button onClick={editorHistory.undo} disabled={!editorHistory.canUndo} variant="outline" size="icon" className="border-gray-700 bg-transparent text-gray-300 hover:text-white hover:bg-gray-800">
              <Undo2 className="w-4 h-4" />
            </Button>
            <Button onClick={editorHistory.redo} disabled={!editorHistory.canRedo} variant="outline" size="icon" className="border-gray-700 bg-transparent text-gray-300 hover:text-white hover:bg-gray-800">
              <Redo2 className="w-4 h-4" />
            </Button>
            <ThemeToggle />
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
        <AlertDialogContent className="bg-[#1a1a1c] border-[#28282c] text-white max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg font-bold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-blue-500" /> Export Video Settings
            </AlertDialogTitle>
            <AlertDialogDescription className="text-gray-400 text-xs">
              Choose output formats and AI options. Exporting runs in the background so you can continue editing. Downloads start automatically when ready.
            </AlertDialogDescription>
          </AlertDialogHeader>
          
          <div className="space-y-4 py-3">
            {/* Format selection */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider block">
                Select Formats to Export (Simultaneous)
              </label>
              <div className="space-y-2">
                <label className="flex items-center gap-3 bg-[#121214] p-3 rounded-lg border border-[#28282c] cursor-pointer hover:border-stone-700 transition">
                  <input
                    type="checkbox"
                    checked={exportFormats.vertical}
                    onChange={(e) => setExportFormats({ ...exportFormats, vertical: e.target.checked })}
                    className="w-4 h-4 rounded border-gray-700 bg-transparent text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <span className="text-xs font-semibold block text-stone-200">📱 Vertical (9:16)</span>
                    <span className="text-[10px] text-stone-500">Perfect for TikTok, Reels, & Shorts</span>
                  </div>
                </label>

                <label className="flex items-center gap-3 bg-[#121214] p-3 rounded-lg border border-[#28282c] cursor-pointer hover:border-stone-700 transition">
                  <input
                    type="checkbox"
                    checked={exportFormats.original}
                    onChange={(e) => setExportFormats({ ...exportFormats, original: e.target.checked })}
                    className="w-4 h-4 rounded border-gray-700 bg-transparent text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <span className="text-xs font-semibold block text-stone-200">🖥️ Landscape (Original 16:9)</span>
                    <span className="text-[10px] text-stone-500">Traditional horizontal video</span>
                  </div>
                </label>

                <label className="flex items-center gap-3 bg-[#121214] p-3 rounded-lg border border-[#28282c] cursor-pointer hover:border-stone-700 transition">
                  <input
                    type="checkbox"
                    checked={exportFormats.square}
                    onChange={(e) => setExportFormats({ ...exportFormats, square: e.target.checked })}
                    className="w-4 h-4 rounded border-gray-700 bg-transparent text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <span className="text-xs font-semibold block text-stone-200">⬜ Square (1:1)</span>
                    <span className="text-[10px] text-stone-500">Optimized for Instagram feed</span>
                  </div>
                </label>
              </div>
            </div>

            {/* AI options */}
            <div className="pt-2 border-t border-[#28282c]">
              <label className="flex items-center justify-between bg-[#121214] p-3 rounded-lg border border-[#28282c] cursor-pointer hover:border-stone-700 transition">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-stone-200 block">🎯 AI Face Tracking (Auto-Reframe)</span>
                  <span className="text-[10px] text-stone-500">Automatically pan to keep speakers centered</span>
                </div>
                <input
                  type="checkbox"
                  checked={faceTracking}
                  onChange={(e) => setFaceTracking(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-700 bg-transparent text-blue-600 focus:ring-blue-500"
                />
              </label>

              <label className="flex items-center justify-between bg-[#121214] p-3 rounded-lg border border-[#28282c] cursor-pointer hover:border-stone-700 transition mt-2">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-stone-200 block">🔤 Burn Subtitles into Video</span>
                  <span className="text-[10px] text-stone-500">Hardcode the subtitles permanently onto the frames</span>
                </div>
                <input
                  type="checkbox"
                  checked={burnSubtitles}
                  onChange={(e) => setBurnSubtitles(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-700 bg-transparent text-blue-600 focus:ring-blue-500"
                />
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 mt-4">
            <Button variant="ghost" onClick={() => setIsExportDialogOpen(false)} className="hover:bg-gray-800 text-xs">Cancel</Button>
            <Button onClick={startExportBackground} className="bg-blue-600 hover:bg-blue-500 text-white text-xs">Start Export</Button>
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
            <div className="w-full xl:w-[45%] flex flex-col bg-[#121214] border-r border-[#28282c] relative shrink-0">
              {selectedClip ? (
                <div className="flex-1 flex flex-col min-h-0">
                  {/* Viewport Container */}
                  <div 
                    className="flex-1 flex items-center justify-center relative overflow-hidden group cursor-pointer bg-[#121214]"
                    onClick={togglePlay}
                  >
                    <video
                      ref={videoRefA}
                      key={`${selectedClip.id}-A`}
                      src={getClipUrl(selectedClip.video_url)}
                      controls={false}
                      muted={activePlayer !== 'A'}
                      className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-150 ${activePlayer === 'A' ? 'opacity-100 z-10' : 'opacity-0 z-0'}`}
                    />

                    <video
                      ref={videoRefB}
                      key={`${selectedClip.id}-B`}
                      src={getClipUrl(selectedClip.video_url)}
                      controls={false}
                      muted={activePlayer !== 'B'}
                      className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-150 ${activePlayer === 'B' ? 'opacity-100 z-10' : 'opacity-0 z-0'}`}
                    />

                    {captionText && (
                      <div
                        className={`absolute z-30 flex items-center justify-center select-none ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
                        style={{
                          top: `${subtitleY}%`,
                          left: `${subtitleX}%`,
                          transform: 'translate(-50%, -50%)',
                          fontFamily: fontFamily,
                          fontWeight: 700,
                          fontSize: `${subtitleSize / 2.5}px`,
                          lineHeight: 1.2,
                          whiteSpace: 'nowrap',
                          touchAction: 'none',
                          padding: captionTemplate === 'minimal' ? '4px 8px' : '0',
                          backgroundColor: captionTemplate === 'minimal' ? 'rgba(0,0,0,0.7)' : 'transparent',
                          borderRadius: captionTemplate === 'minimal' || captionTemplate === 'hormozi' ? '8px' : '0',
                          color: captionTemplate === 'default' ? '#FFE000' :
                                 captionTemplate === 'rebote_elastico_palabra' ? '#FFFFFF' :
                                 captionTemplate === 'temblor_enfatico' ? '#FF2D2D' :
                                 captionTemplate === 'revelacion_deslizamiento_fade' ? '#FFFFFF' :
                                 captionTemplate === 'maquina_escribir_color' ? '#FFFFFF' :
                                 captionTemplate === 'karaoke_resaltado_progresivo' ? '#FFFFFF' : '#FFFFFF',
                          textShadow: captionTemplate === 'default' ? '2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000' :
                                      captionTemplate === 'rebote_elastico_palabra' ? '2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000' :
                                      captionTemplate === 'temblor_enfatico' ? '2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000' :
                                      captionTemplate === 'revelacion_deslizamiento_fade' ? 'none' :
                                      captionTemplate === 'maquina_escribir_color' ? '1px 1px 2px rgba(0,0,0,0.8)' :
                                      captionTemplate === 'karaoke_resaltado_progresivo' ? '2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000' : 'none',
                        }}
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {karaokeChunks.map((chunk, i) => {
                          const chunkStart = chunk[0].start;
                          const chunkEnd = chunk[chunk.length - 1].end;
                          if (currentTime >= chunkStart && currentTime <= chunkEnd + 0.1) {
                            return (
                              <div key={i} className="flex flex-wrap justify-center items-center gap-x-2 gap-y-1">
                                {chunk.map((word: TranscriptWord, j: number) => {
                                  const isActive = currentTime >= (word.start) && currentTime <= (word.end) + 0.1;
                                  
                                  // Determine word animation class & colors based on captionTemplate
                                  let color = "#FFFFFF";
                                  let bg = "transparent";
                                  let pad = "0px";
                                  let rad = "0px";
                                  let textShadow = "inherit";
                                  let animClass = "";

                                  if (isActive) {
                                    if (captionTemplate === "default") {
                                      color = "#FFE000"; // Yellow highlight
                                      animClass = "animate-pop-spring";
                                    } else if (captionTemplate === "rebote_elastico_palabra") {
                                      color = "#FF2D2D"; // Red highlight
                                      animClass = "animate-bouncy";
                                    } else if (captionTemplate === "temblor_enfatico") {
                                      color = "#FFFF00"; // Yellow highlight
                                      animClass = "animate-shake";
                                    } else if (captionTemplate === "revelacion_deslizamiento_fade") {
                                      color = "#FFE000"; // Yellow highlight
                                      animClass = "animate-slide-fade";
                                    } else if (captionTemplate === "maquina_escribir_color") {
                                      color = "#FFFFFF"; // White text on green pill
                                      bg = "#00BF49";    // Green pill background
                                      pad = "2px 8px";
                                      rad = "6px";
                                      animClass = "animate-typewriter";
                                    } else if (captionTemplate === "karaoke_resaltado_progresivo") {
                                      color = "#FFE000"; // Yellow highlight
                                      animClass = "animate-pop-spring";
                                    }
                                  } else {
                                    // Inactive words styling
                                    if (captionTemplate === "temblor_enfatico") {
                                      color = "#FF2D2D"; // Base red
                                    } else if (captionTemplate === "default") {
                                      color = "#FFFFFF";
                                    }
                                  }

                                  return (
                                    <span 
                                      key={j} 
                                      className={animClass}
                                      style={{ 
                                        color, 
                                        backgroundColor: bg,
                                        padding: pad,
                                        borderRadius: rad,
                                        textShadow,
                                        display: "inline-block",
                                        transition: "all 0.1s ease"
                                      }}
                                    >
                                      {word.text.toUpperCase()}
                                    </span>
                                  );
                                })}
                              </div>
                            );
                          }
                          return null;
                        })}
                        {karaokeChunks.length === 0 && (
                          <span>Subtitle preview</span>
                        )}
                      </div>
                    )}
                  </div>
                  
                  {/* Bottom Playback Controls Bar */}
                  <div className="h-14 border-t border-[#28282c] bg-[#1a1a1c] px-4 flex items-center justify-between shrink-0 text-xs text-gray-300">
                    <div className="flex items-center gap-3">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePlay();
                        }}
                        className="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center transition shrink-0"
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4 ml-0.5" />
                        )}
                      </Button>
                      <span className="font-mono text-gray-400">
                        {formatDuration(currentTime)} / {formatDuration(videoSegments.reduce((a, b) => a + b.duration, 0))}
                      </span>
                    </div>
                    <div className="text-gray-500 font-mono text-[10px] uppercase tracking-wider truncate max-w-[200px]" title={selectedClip.filename}>
                      {selectedClip.filename}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center h-full text-sm text-gray-500 bg-[#121214]">Select a clip to start editing.</div>
              )}
            </div>

            <div className="w-full xl:w-[55%] flex flex-col bg-[#121214] min-h-0">
              
              <div className="flex-1 flex flex-col xl:flex-row border-b border-[#28282c] min-h-[350px]">
                
                {/* Left Panel: Subtitles, Presets, and Live Transcript Editor */}
                <div className="flex-1 border-r border-[#28282c] p-4 flex flex-col gap-4 overflow-y-auto">
                  <div className="flex justify-between items-center">
                    <h3 className="font-semibold text-white flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-blue-500" /> Subtitles & Style
                    </h3>
                  </div>

                  {selectedClip && (
                    <div className="space-y-4">
                      {/* Presets Grid */}
                      <div className="space-y-1">
                        <label className="text-[11px] text-gray-400 font-semibold uppercase tracking-wider block">Subtitle Presets</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() => {
                              setFontFamily("THEBOLDFONT");
                              setSubtitleSize(38);
                              setCaptionTemplate("default");
                            }}
                            className={`p-2 rounded-lg text-left text-xs transition border ${captionTemplate === 'default' ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-[#1a1a1c] hover:bg-[#28282c] border-[#28282c] text-gray-300'}`}
                          >
                            <span className="font-bold text-[#FFE000] block">💥 Pop Dinámico</span>
                            <span className="text-[9px] opacity-75 block">Spring size pop</span>
                          </button>
                          
                          <button
                            onClick={() => {
                              setFontFamily("Montserrat-Bold");
                              setSubtitleSize(34);
                              setCaptionTemplate("karaoke_resaltado_progresivo");
                            }}
                            className={`p-2 rounded-lg text-left text-xs transition border ${captionTemplate === 'karaoke_resaltado_progresivo' ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-[#1a1a1c] hover:bg-[#28282c] border-[#28282c] text-gray-300'}`}
                          >
                            <span className="font-bold text-white block">🎙️ Modo Karaoke</span>
                            <span className="text-[9px] opacity-75 block">Progressive text highlight</span>
                          </button>

                          <button
                            onClick={() => {
                              setFontFamily("THEBOLDFONT");
                              setSubtitleSize(42);
                              setCaptionTemplate("rebote_elastico_palabra");
                            }}
                            className={`p-2 rounded-lg text-left text-xs transition border ${captionTemplate === 'rebote_elastico_palabra' ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-[#1a1a1c] hover:bg-[#28282c] border-[#28282c] text-gray-300'}`}
                          >
                            <span className="font-bold text-red-500 block">⚡ Rebote Elástico</span>
                            <span className="text-[9px] opacity-75 block">Elastic vertical bounce</span>
                          </button>

                          <button
                            onClick={() => {
                              setFontFamily("THEBOLDFONT");
                              setSubtitleSize(46);
                              setCaptionTemplate("temblor_enfatico");
                            }}
                            className={`p-2 rounded-lg text-left text-xs transition border ${captionTemplate === 'temblor_enfatico' ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-[#1a1a1c] hover:bg-[#28282c] border-[#28282c] text-gray-300'}`}
                          >
                            <span className="font-bold text-yellow-400 block">🫨 Temblor / Shake</span>
                            <span className="text-[9px] opacity-75 block">Violent shake animation</span>
                          </button>

                          <button
                            onClick={() => {
                              setFontFamily("TikTokSans-Regular");
                              setSubtitleSize(30);
                              setCaptionTemplate("revelacion_deslizamiento_fade");
                            }}
                            className={`p-2 rounded-lg text-left text-xs transition border ${captionTemplate === 'revelacion_deslizamiento_fade' ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-[#1a1a1c] hover:bg-[#28282c] border-[#28282c] text-gray-300'}`}
                          >
                            <span className="font-bold text-orange-400 block">✨ Slide & Fade</span>
                            <span className="text-[9px] opacity-75 block">Smooth slide-up & fade</span>
                          </button>

                          <button
                            onClick={() => {
                              setFontFamily("TikTokSans-Regular");
                              setSubtitleSize(32);
                              setCaptionTemplate("maquina_escribir_color");
                            }}
                            className={`p-2 rounded-lg text-left text-xs transition border ${captionTemplate === 'maquina_escribir_color' ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-[#1a1a1c] hover:bg-[#28282c] border-[#28282c] text-gray-300'}`}
                          >
                            <span className="font-bold text-emerald-400 block">⌨️ Máquina Escribir</span>
                            <span className="text-[9px] opacity-75 block">Typing letters with pill highlight</span>
                          </button>
                        </div>
                      </div>

                      {/* Font selector */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] text-gray-400 font-semibold">Font Family</label>
                          <Select value={fontFamily} onValueChange={setFontFamily}>
                            <SelectTrigger className="w-full bg-[#1a1a1c] border-[#28282c] text-gray-200 h-9 text-xs">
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
                          <div className="flex items-center justify-between text-[10px] text-gray-400 font-semibold">
                            <span>Font Size</span>
                            <span>{subtitleSize}px</span>
                          </div>
                          <Slider min={24} max={80} step={1} value={[subtitleSize]} onValueChange={(v) => setSubtitleSize(v[0] || 52)} className="py-2.5" />
                        </div>
                      </div>

                      {/* Live Transcript Chunks List */}
                      <div className="space-y-2">
                        <label className="text-[11px] text-gray-400 font-semibold uppercase tracking-wider block">Live Transcript Editor</label>
                        <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1 border border-[#28282c] rounded-lg p-2 bg-[#0e0e10]/50 scrollbar-thin">
                          {subtitleChunks.map((chunk, idx) => (
                            <div key={chunk.id} className="flex gap-2 items-center bg-[#1a1a1c]/60 p-2 rounded-lg border border-[#28282c]/40 hover:border-stone-700 transition">
                              <button
                                type="button"
                                onClick={() => seekTo(chunk.start)}
                                className="px-2 py-1 bg-[#121214] hover:bg-[#28282c] border border-[#28282c] rounded text-[10px] font-mono text-gray-400 hover:text-white shrink-0"
                              >
                                {formatDuration(chunk.start)}
                              </button>
                              <input
                                type="text"
                                value={chunk.text}
                                onChange={(e) => {
                                  const text = e.target.value;
                                  setSubtitleChunks(curr => curr.map(c => c.id === chunk.id ? { ...c, text } : c));
                                }}
                                className="bg-transparent border-b border-transparent hover:border-gray-800 focus:border-blue-500 px-1 py-0.5 text-xs text-gray-200 focus:outline-none w-full"
                              />
                            </div>
                          ))}
                          {subtitleChunks.length === 0 && (
                            <p className="text-xs text-gray-500 text-center py-4">No transcript words found</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Panel: Segment Properties & Clip Selection */}
                <div className="flex-1 p-4 flex flex-col gap-4 overflow-y-auto bg-[#1a1a1c]">
                  
                  {/* Segment properties NLE editor */}
                  {selectedClip && videoSegments.length > 0 && selectedSegIndex !== null && videoSegments[selectedSegIndex] && (
                    <div className="space-y-4 bg-[#121214] p-3 rounded-lg border border-[#28282c] mb-2">
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Settings className="w-3.5 h-3.5 text-blue-500" /> Segment {selectedSegIndex + 1} Properties
                      </h4>

                      <div className="space-y-1.5">
                        <div className="flex justify-between text-[10px] text-gray-400 font-semibold">
                          <span>Volume</span>
                          <span>{videoSegments[selectedSegIndex].volume ?? 100}%</span>
                        </div>
                        <Slider
                          min={0}
                          max={100}
                          step={1}
                          value={[videoSegments[selectedSegIndex].volume ?? 100]}
                          onValueChange={(val) => {
                            setVideoSegments(curr => 
                              curr.map((seg, idx) => idx === selectedSegIndex ? { ...seg, volume: val[0] } : seg)
                            );
                          }}
                          className="py-1"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] text-gray-400 font-semibold">Transition</label>
                        <Select
                          value={videoSegments[selectedSegIndex].transition ?? "cut"}
                          onValueChange={(val: "cut" | "fade" | "dissolve") => {
                            setVideoSegments(curr => 
                              curr.map((seg, idx) => idx === selectedSegIndex ? { ...seg, transition: val } : seg)
                            );
                          }}
                        >
                          <SelectTrigger className="w-full bg-[#1a1a1c] border-[#28282c] text-gray-200 h-8 text-xs">
                            <SelectValue placeholder="Select Transition" />
                          </SelectTrigger>
                          <SelectContent className="bg-[#1a1a1c] border-[#28282c] text-gray-200">
                            <SelectItem value="cut">✂️ Cut (Direct)</SelectItem>
                            <SelectItem value="fade">🖤 Fade to Black</SelectItem>
                            <SelectItem value="dissolve">🌫️ Cross Dissolve</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  <h2 className="font-semibold text-white flex items-center gap-2 border-t border-[#28282c] pt-3 mt-1">
                    <Clapperboard className="w-4 h-4 text-blue-500" />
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
                   <div className="flex-1 overflow-x-auto overflow-y-hidden border-b border-[#28282c]">
              <div className="min-w-max p-4 pb-0 h-full flex flex-col">
                <div className="flex justify-between items-center mb-4 sticky left-0 right-0">
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="bg-[#121214] border-[#28282c] text-gray-400 hover:text-white" onClick={() => handleSplitNLE(currentTime)}>
                      <Scissors className="w-4 h-4 mr-2" />
                      Split at Playhead
                    </Button>
                    <div className="flex bg-[#121214] border border-[#28282c] rounded-md overflow-hidden">
                      <button 
                        onClick={() => setShowFullOriginal(false)}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors ${!showFullOriginal ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'}`}
                      >
                        Cuts Only
                      </button>
                      <button 
                        onClick={() => setShowFullOriginal(true)}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors ${showFullOriginal ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'}`}
                      >
                        <FileVideo className="w-3.5 h-3.5 inline mr-1" />
                        Original
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-2 text-xs text-gray-500 font-mono">
                    <span>{formatDuration(currentTime)} / {formatDuration(videoSegments.reduce((a,b) => a+b.duration, 0))}</span>
                  </div>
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
                        selectedSegIndex={selectedSegIndex}
                        onSelectedSegIndexChange={setSelectedSegIndex}
                     />
                     </div>
                   </div>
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
      
      {/* Active exports floating tracker panel */}
      {activeExports.length > 0 && (
        <div className="fixed bottom-6 left-6 max-w-sm w-80 bg-[#1a1a1c] border border-blue-900/50 text-stone-200 p-4 rounded-xl shadow-2xl backdrop-blur z-50 animate-in fade-in slide-in-from-bottom-5 space-y-3">
          <div className="flex justify-between items-center pb-2 border-b border-stone-850">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
              </span>
              Exporting Clips ({activeExports.length})
            </span>
            <span className="text-[10px] text-gray-500 font-mono">{exportProgress}% total</span>
          </div>
          <div className="space-y-2">
            {activeExports.map((exp, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex justify-between text-[10px] text-stone-300">
                  <span className="font-medium capitalize">{exp.format}</span>
                  <span className="font-mono">{exp.status === "completed" ? "Done!" : exp.status === "error" ? "Error" : `${exp.progress}%`}</span>
                </div>
                <div className="w-full h-1.5 bg-stone-900 rounded-full overflow-hidden">
                  <div 
                    className={`h-full transition-all duration-300 ${exp.status === "error" ? "bg-red-500" : exp.status === "completed" ? "bg-emerald-500" : "bg-blue-500"}`} 
                    style={{ width: `${exp.progress}%` }} 
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
