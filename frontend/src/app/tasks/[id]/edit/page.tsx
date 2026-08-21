"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Captions,
  Check,
  Download,
  Film,
  LoaderCircle,
  MapPin,
  Pause,
  Play,
  Plus,
  Redo2,
  Save,
  Scissors,
  SlidersHorizontal,
  Subtitles,
  Trash2,
  Undo2,
} from "lucide-react";

import { EditorTimeline, formatTime } from "@/components/editor/EditorTimeline";
import { CAPTION_FONTS } from "@/lib/caption-fonts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";

interface TaskDetails {
  id: string;
  source_title: string;
  status: string;
}

interface Clip {
  id: string;
  filename: string;
  clip_order: number;
  duration: number;
  text: string;
}

interface TranscriptWord {
  text: string;
  start: number;
  end: number;
}

interface SubtitleChunk {
  id: string;
  text: string;
  start: number;
  end: number;
}

type ExportKind = "video" | "captions";

interface ExportState {
  kind: ExportKind;
  progress: number;
  status: "pending" | "processing" | "error";
  error?: string;
}

interface EditorSnapshot {
  trimStart: number;
  trimEnd: number;
  subtitles: SubtitleChunk[];
  captionTemplate: string;
  subtitleX: number;
  subtitleY: number;
  subtitleSize: number;
  fontFamily: string;
}

type InspectorTab = "subtitles" | "style";

const CAPTION_STYLES = [
  {
    id: "default",
    name: "Dinámico",
    sample: "MOMENTO CLAVE",
    className: "font-black uppercase text-[#ffe000]",
    style: { textShadow: "2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000" },
  },
  {
    id: "karaoke_resaltado_progresivo",
    name: "Karaoke",
    sample: "Momento clave",
    className: "font-bold text-white",
    style: { textShadow: "2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000" },
  },
  {
    id: "revelacion_deslizamiento_fade",
    name: "Minimal",
    sample: "Momento clave",
    className: "font-semibold text-white bg-black/70 px-3 py-1",
    style: {},
  },
  {
    id: "maquina_escribir_color",
    name: "Marcador",
    sample: "Momento clave",
    className: "font-bold text-white bg-emerald-500 px-3 py-1",
    style: { textShadow: "1px 1px 2px rgba(0,0,0,.75)" },
  },
] as const;

function groupWords(words: TranscriptWord[]): SubtitleChunk[] {
  const chunks: SubtitleChunk[] = [];
  let group: TranscriptWord[] = [];

  const flush = () => {
    if (!group.length) return;
    chunks.push({
      id: `subtitle-${chunks.length}`,
      text: group.map((word) => word.text).join(" "),
      start: group[0].start,
      end: group[group.length - 1].end,
    });
    group = [];
  };

  for (const word of words) {
    const previous = group[group.length - 1];
    if (group.length >= 4 || (previous && word.start - previous.end > 0.45)) flush();
    group.push(word);
  }
  flush();
  return chunks;
}

function approximateSubtitles(text: string, duration: number): SubtitleChunk[] {
  const words = text
    .replace(/\[\d{1,2}:\d{2}(?::\d{2})?\s*-\s*\d{1,2}:\d{2}(?::\d{2})?\]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length || duration <= 0) return [];
  const groups = Array.from({ length: Math.ceil(words.length / 4) }, (_, index) => words.slice(index * 4, index * 4 + 4));
  const groupDuration = duration / groups.length;
  return groups.map((group, index) => ({
    id: `subtitle-fallback-${index}`,
    text: group.join(" "),
    start: index * groupDuration,
    end: Math.min(duration, (index + 1) * groupDuration),
  }));
}

export default function ClipEditorPage() {
  const params = useParams<{ id: string }>();
  const taskId = params.id;
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const draggingSubtitle = useRef(false);
  const historyRef = useRef<EditorSnapshot[]>([]);
  const futureRef = useRef<EditorSnapshot[]>([]);

  const [task, setTask] = useState<TaskDetails | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<SubtitleChunk[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [videoLoadError, setVideoLoadError] = useState(false);
  const [videoSize, setVideoSize] = useState({ width: 1080, height: 1920 });
  const [previewWidth, setPreviewWidth] = useState(360);

  const [captionTemplate, setCaptionTemplate] = useState("default");
  const [subtitleX, setSubtitleX] = useState(50);
  const [subtitleY, setSubtitleY] = useState(78);
  const [subtitleSize, setSubtitleSize] = useState(52);
  const [fontFamily, setFontFamily] = useState("TikTokSans-Regular");
  const [exportState, setExportState] = useState<ExportState | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("subtitles");
  const [selectedSubtitleId, setSelectedSubtitleId] = useState<string | null>(null);
  const [projectReady, setProjectReady] = useState(false);
  const [saved, setSaved] = useState(true);
  const [, setHistoryVersion] = useState(0);

  const selectedClip = useMemo(
    () => clips.find((clip) => clip.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );
  const selectedStyle = CAPTION_STYLES.find((style) => style.id === captionTemplate) ?? CAPTION_STYLES[0];
  const activeSubtitle = useMemo(
    () => subtitles.find((subtitle) => currentTime >= subtitle.start && currentTime <= subtitle.end),
    [currentTime, subtitles]
  );
  const previewFontSize = Math.max(13, subtitleSize * (previewWidth / videoSize.width));

  const snapshot = useCallback((): EditorSnapshot => ({
    trimStart,
    trimEnd,
    subtitles: subtitles.map((subtitle) => ({ ...subtitle })),
    captionTemplate,
    subtitleX,
    subtitleY,
    subtitleSize,
    fontFamily,
  }), [captionTemplate, fontFamily, subtitleSize, subtitleX, subtitleY, subtitles, trimEnd, trimStart]);

  const restoreSnapshot = useCallback((value: EditorSnapshot) => {
    setTrimStart(value.trimStart);
    setTrimEnd(value.trimEnd);
    setSubtitles(value.subtitles.map((subtitle) => ({ ...subtitle })));
    setCaptionTemplate(value.captionTemplate);
    setSubtitleX(value.subtitleX);
    setSubtitleY(value.subtitleY);
    setSubtitleSize(value.subtitleSize);
    setFontFamily(value.fontFamily || "TikTokSans-Regular");
  }, []);

  const checkpoint = useCallback(() => {
    historyRef.current = [...historyRef.current.slice(-39), snapshot()];
    futureRef.current = [];
    setHistoryVersion((version) => version + 1);
  }, [snapshot]);

  const undo = useCallback(() => {
    const previous = historyRef.current.pop();
    if (!previous) return;
    futureRef.current.push(snapshot());
    restoreSnapshot(previous);
    setHistoryVersion((version) => version + 1);
  }, [restoreSnapshot, snapshot]);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    historyRef.current.push(snapshot());
    restoreSnapshot(next);
    setHistoryVersion((version) => version + 1);
  }, [restoreSnapshot, snapshot]);

  const loadTask = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [taskResponse, clipsResponse] = await Promise.all([
        fetch(`/api/tasks/${taskId}`, { cache: "no-store" }),
        fetch(`/api/tasks/${taskId}/clips`, { cache: "no-store" }),
      ]);
      if (!taskResponse.ok || !clipsResponse.ok) throw new Error("No se pudo abrir este proyecto.");
      const taskData = (await taskResponse.json()) as TaskDetails;
      const clipsData = (await clipsResponse.json()) as { clips?: Clip[] };
      const nextClips = [...(clipsData.clips ?? [])].sort((a, b) => a.clip_order - b.clip_order);
      setTask(taskData);
      setClips(nextClips);
      setSelectedClipId(nextClips[0]?.id ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo abrir este proyecto.");
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    void loadTask();
  }, [loadTask]);

  useEffect(() => {
    if (!selectedClip) return;
    setProjectReady(false);
    setTrimStart(0);
    setTrimEnd(selectedClip.duration);
    setCurrentTime(0);
    setPlaying(false);
    setVideoReady(false);
    setVideoLoadError(false);
    setSubtitleX(50);
    setSubtitleY(78);
    historyRef.current = [];
    futureRef.current = [];
    setHistoryVersion((version) => version + 1);

    const storageKey = `supoclip-editor:${taskId}:${selectedClip.id}`;
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored) as EditorSnapshot;
        if (Array.isArray(parsed.subtitles) && parsed.trimEnd > parsed.trimStart) {
          restoreSnapshot(parsed);
          setProjectReady(true);
          setSaved(true);
          return;
        }
      }
    } catch {
      window.localStorage.removeItem(storageKey);
    }

    const loadWords = async () => {
      const response = await fetch(`/api/tasks/${taskId}/clips/${selectedClip.id}/word-timings`, { cache: "no-store" });
      if (!response.ok) {
        setSubtitles(approximateSubtitles(selectedClip.text || "", selectedClip.duration));
        setProjectReady(true);
        return;
      }
      const data = (await response.json()) as { word_timings?: TranscriptWord[] };
      const timedSubtitles = groupWords(data.word_timings ?? []);
      setSubtitles(timedSubtitles.length ? timedSubtitles : approximateSubtitles(selectedClip.text || "", selectedClip.duration));
      setProjectReady(true);
    };
    void loadWords();
  }, [restoreSnapshot, selectedClip, taskId]);

  useEffect(() => {
    if (!projectReady || !selectedClip) return;
    setSaved(false);
    const timer = window.setTimeout(() => {
      window.localStorage.setItem(
        `supoclip-editor:${taskId}:${selectedClip.id}`,
        JSON.stringify(snapshot())
      );
      setSaved(true);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [projectReady, selectedClip, snapshot, taskId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea")) return;
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [redo, undo]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => setPreviewWidth(entry.contentRect.width));
    observer.observe(stage);
    return () => observer.disconnect();
  }, [selectedClipId]);

  const seek = (time: number) => {
    const safeTime = Math.max(0, Math.min(selectedClip?.duration ?? 0, time));
    setCurrentTime(safeTime);
    if (videoRef.current) videoRef.current.currentTime = safeTime;
  };

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    if (video.currentTime < trimStart || video.currentTime >= trimEnd) seek(trimStart);
    await video.play();
  };

  const updateTrim = (start: number, end: number) => {
    const duration = selectedClip?.duration ?? 0;
    const safeStart = Math.max(0, Math.min(start, duration - 0.5));
    const safeEnd = Math.min(duration, Math.max(end, safeStart + 0.5));
    setTrimStart(safeStart);
    setTrimEnd(safeEnd);
    if (currentTime < safeStart || currentTime > safeEnd) seek(safeStart);
  };

  const cutBeforePlayhead = () => {
    if (currentTime >= trimEnd - 0.5) return;
    checkpoint();
    updateTrim(Math.max(trimStart, currentTime), trimEnd);
  };

  const cutAfterPlayhead = () => {
    if (currentTime <= trimStart + 0.5) return;
    checkpoint();
    updateTrim(trimStart, Math.min(trimEnd, currentTime));
  };

  const updateSubtitlePosition = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSubtitleX(Math.round(Math.max(8, Math.min(92, ((clientX - rect.left) / rect.width) * 100))));
    setSubtitleY(Math.round(Math.max(8, Math.min(92, ((clientY - rect.top) / rect.height) * 100))));
  };

  const updateSubtitle = (id: string, patch: Partial<SubtitleChunk>) => {
    setSubtitles((current) => current.map((subtitle) => {
      if (subtitle.id !== id) return subtitle;
      const next = { ...subtitle, ...patch };
      next.start = Math.max(0, Math.min(next.start, selectedClip?.duration ?? next.start));
      next.end = Math.max(next.start + 0.1, Math.min(next.end, selectedClip?.duration ?? next.end));
      return next;
    }));
  };

  const addSubtitle = () => {
    if (!selectedClip) return;
    checkpoint();
    const start = Math.min(currentTime, Math.max(0, selectedClip.duration - 0.5));
    const subtitle: SubtitleChunk = {
      id: `subtitle-custom-${Date.now()}`,
      text: "Nuevo subtítulo",
      start,
      end: Math.min(selectedClip.duration, start + 2),
    };
    setSubtitles((current) => [...current, subtitle].sort((a, b) => a.start - b.start));
    setSelectedSubtitleId(subtitle.id);
    seek(start);
  };

  const removeSubtitle = (id: string) => {
    checkpoint();
    setSubtitles((current) => current.filter((subtitle) => subtitle.id !== id));
    setSelectedSubtitleId((current) => current === id ? null : current);
  };

  const startExport = async (kind: ExportKind) => {
    if (!selectedClip || exportState) return;
    setExportState({ kind, progress: 0, status: "pending" });
    try {
      const response = await fetch(`/api/tasks/${taskId}/clips/${selectedClip.id}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          formats: [kind],
          trim_start: trimStart,
          trim_end: trimEnd,
          custom_subtitles: subtitles,
          caption_template: captionTemplate,
          font_family: fontFamily,
          subtitle_size: subtitleSize,
          subtitle_x: subtitleX,
          subtitle_y: subtitleY,
          burn_subtitles: true,
        }),
      });
      if (!response.ok) throw new Error(await response.text());
      const data = (await response.json()) as { jobs: Array<{ job_id: string }> };
      const jobId = data.jobs[0]?.job_id;
      if (!jobId) throw new Error("La exportación no devolvió un identificador.");

      for (;;) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        const statusResponse = await fetch(`/api/tasks/${taskId}/clips/${selectedClip.id}/export/${jobId}`, { cache: "no-store" });
        if (!statusResponse.ok) continue;
        const status = (await statusResponse.json()) as {
          status: string;
          progress?: number;
          error?: string;
          output_url?: string;
        };
        if (status.status === "completed" && status.output_url) {
          const link = document.createElement("a");
          link.href = status.output_url;
          link.download = kind === "captions" ? `${selectedClip.filename}_subtitulos.webm` : `${selectedClip.filename}_editado.mp4`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setExportState(null);
          return;
        }
        if (status.status === "error") throw new Error(status.error || "La exportación falló.");
        setExportState({ kind, progress: status.progress ?? 0, status: status.status === "pending" ? "pending" : "processing" });
      }
    } catch (exportError) {
      setExportState({
        kind,
        progress: 0,
        status: "error",
        error: exportError instanceof Error ? exportError.message : "La exportación falló.",
      });
    }
  };

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-[#0d0e10] text-zinc-400"><LoaderCircle className="mr-2 size-5 animate-spin" />Abriendo editor</div>;
  }

  if (error || !task) {
    return <div className="flex min-h-screen items-center justify-center bg-[#0d0e10] p-6"><Alert className="max-w-lg border-red-900 bg-red-950/40 text-red-100"><AlertDescription>{error || "Proyecto no encontrado"}</AlertDescription></Alert></div>;
  }

  return (
    <main className="min-h-screen bg-[#0d0e10] text-zinc-100 xl:h-screen xl:overflow-hidden">
      <header className="flex h-16 items-center justify-between border-b border-white/10 bg-[#111215] px-4 lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button asChild variant="ghost" size="icon" className="text-zinc-400 hover:bg-white/10 hover:text-white">
            <Link href={`/tasks/${taskId}`} aria-label="Volver"><ArrowLeft className="size-5" /></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">{task.source_title || "Editor"}</h1>
            <p className="text-xs text-zinc-500">{selectedClip?.filename || "Sin clip"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="mr-1 hidden items-center gap-1 sm:flex">
            <Button type="button" variant="ghost" size="icon" title="Deshacer" disabled={historyRef.current.length === 0} onClick={undo}>
              <Undo2 className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" title="Rehacer" disabled={futureRef.current.length === 0} onClick={redo}>
              <Redo2 className="size-4" />
            </Button>
            <span className="ml-1 flex w-20 items-center gap-1.5 text-xs text-zinc-500">
              {saved ? <Save className="size-3.5" /> : <LoaderCircle className="size-3.5 animate-spin" />}
              {saved ? "Guardado" : "Guardando"}
            </span>
          </div>
          <Button
            variant="outline"
            className="border-white/10 bg-transparent text-zinc-200 hover:bg-white/10"
            disabled={!selectedClip || Boolean(exportState)}
            onClick={() => void startExport("captions")}
          >
            <Subtitles className="size-4" />
            <span className="hidden sm:inline">Solo subtítulos</span>
          </Button>
          <Button
            className="bg-emerald-400 text-black hover:bg-emerald-300"
            disabled={!selectedClip || Boolean(exportState)}
            onClick={() => void startExport("video")}
          >
            <Download className="size-4" />
            Exportar
          </Button>
        </div>
      </header>

      {exportState && (
        <div className={`flex min-h-10 items-center gap-3 border-b px-4 text-sm ${exportState.status === "error" ? "border-red-900 bg-red-950/60 text-red-100" : "border-emerald-900 bg-emerald-950/50 text-emerald-100"}`}>
          {exportState.status === "error" ? (
            <><span className="flex-1 truncate">{exportState.error}</span><Button size="sm" variant="ghost" onClick={() => setExportState(null)}>Cerrar</Button></>
          ) : (
            <><LoaderCircle className="size-4 animate-spin" /><span>{exportState.status === "pending" ? "En cola" : "Exportando"} {exportState.kind === "captions" ? "subtítulos" : "video"}</span><span className="ml-auto tabular-nums">{exportState.progress}%</span></>
          )}
        </div>
      )}

      <div className="grid min-h-[calc(100vh-4rem)] grid-cols-1 xl:h-[calc(100vh-4rem)] xl:min-h-0 xl:grid-cols-[220px_minmax(0,1fr)_340px]">
        <aside className="border-b border-white/10 bg-[#111215] p-3 xl:border-b-0 xl:border-r">
          <div className="mb-3 flex items-center gap-2 px-1 text-xs font-semibold uppercase text-zinc-500"><Film className="size-4" />Clips</div>
          <div className="flex gap-2 overflow-x-auto xl:flex-col xl:overflow-visible">
            {clips.map((clip) => (
              <button
                key={clip.id}
                type="button"
                onClick={() => setSelectedClipId(clip.id)}
                className={`flex min-w-44 items-center gap-3 rounded-md border p-2 text-left transition xl:min-w-0 ${clip.id === selectedClipId ? "border-emerald-400 bg-emerald-400/10" : "border-white/10 bg-[#17181b] hover:border-white/20"}`}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded bg-black text-xs text-zinc-400">{clip.clip_order + 1}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{clip.filename}</span><span className="text-[11px] text-zinc-500">{formatTime(clip.duration)}</span></span>
                {clip.id === selectedClipId && <Check className="size-4 text-emerald-400" />}
              </button>
            ))}
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-[#090a0c]">
          {selectedClip ? (
            <>
              <div className="flex min-h-[320px] flex-1 items-center justify-center overflow-hidden p-3 lg:min-h-0 lg:p-4">
                <div
                  ref={stageRef}
                  className="relative max-h-[62vh] max-w-full overflow-hidden bg-black shadow-2xl"
                  style={{ aspectRatio: `${videoSize.width} / ${videoSize.height}`, height: videoSize.height >= videoSize.width ? "min(52vh, 100%)" : "auto", width: videoSize.width > videoSize.height ? "min(100%, 900px)" : "auto" }}
                  onPointerMove={(event) => draggingSubtitle.current && updateSubtitlePosition(event.clientX, event.clientY)}
                  onPointerUp={() => { draggingSubtitle.current = false; }}
                >
                  <video
                    key={selectedClip.id}
                    ref={videoRef}
                    className="h-full w-full object-contain"
                    src={`/api/tasks/${taskId}/clips/${selectedClip.id}/editor-source`}
                    playsInline
                    onLoadedMetadata={(event) => {
                      const video = event.currentTarget;
                      setVideoSize({ width: video.videoWidth || 1080, height: video.videoHeight || 1920 });
                      seek(trimStart);
                    }}
                    onCanPlay={() => setVideoReady(true)}
                    onError={() => setVideoLoadError(true)}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onTimeUpdate={(event) => {
                      const time = event.currentTarget.currentTime;
                      if (time >= trimEnd) {
                        event.currentTarget.pause();
                        seek(trimStart);
                      } else {
                        setCurrentTime(time);
                      }
                    }}
                  />

                  {!videoReady && !videoLoadError && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black text-xs text-zinc-400">
                      <LoaderCircle className="mr-2 size-4 animate-spin" /> Preparando video limpio
                    </div>
                  )}
                  {videoLoadError && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black p-6 text-center text-xs text-red-300">
                      No se pudo recuperar el video original sin subtítulos.
                    </div>
                  )}

                  {activeSubtitle && (
                    <button
                      type="button"
                      aria-label="Mover subtítulos"
                      className={`absolute z-10 max-w-[84%] -translate-x-1/2 -translate-y-1/2 cursor-move text-center leading-tight ${selectedStyle.className}`}
                      style={{ left: `${subtitleX}%`, top: `${subtitleY}%`, fontSize: previewFontSize, fontFamily, ...selectedStyle.style }}
                      onPointerDown={(event) => {
                        checkpoint();
                        draggingSubtitle.current = true;
                        event.currentTarget.setPointerCapture(event.pointerId);
                        updateSubtitlePosition(event.clientX, event.clientY);
                      }}
                      onPointerMove={(event) => draggingSubtitle.current && updateSubtitlePosition(event.clientX, event.clientY)}
                      onPointerUp={() => { draggingSubtitle.current = false; }}
                    >
                      {activeSubtitle.text}
                    </button>
                  )}
                </div>
              </div>

              <div className="shrink-0 border-t border-white/10 bg-[#111215] p-3">
                <div className="mb-3 flex items-center gap-3">
                  <Button variant="ghost" size="icon" className="bg-white/5 text-white hover:bg-white/10" onClick={() => void togglePlayback()}>
                    {playing ? <Pause className="size-5" /> : <Play className="size-5 fill-current" />}
                  </Button>
                  <span className="w-20 text-xs tabular-nums text-zinc-400">{formatTime(currentTime)} / {formatTime(selectedClip.duration)}</span>
                  <Button type="button" variant="outline" size="sm" title="Eliminar todo antes del cursor" className="border-white/10 bg-transparent text-xs text-zinc-300 hover:bg-white/10" disabled={currentTime <= trimStart + 0.5 || currentTime >= trimEnd} onClick={cutBeforePlayhead}>
                    <Scissors className="size-3.5" /> Cortar inicio
                  </Button>
                  <Button type="button" variant="outline" size="sm" title="Eliminar todo después del cursor" className="border-white/10 bg-transparent text-xs text-zinc-300 hover:bg-white/10" disabled={currentTime <= trimStart || currentTime >= trimEnd - 0.5} onClick={cutAfterPlayhead}>
                    <Scissors className="size-3.5" /> Cortar final
                  </Button>
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="flex items-center gap-2 text-xs text-zinc-500"><Scissors className="size-4" />{formatTime(trimEnd - trimStart)}</span>
                </div>
                <EditorTimeline
                  duration={selectedClip.duration}
                  currentTime={currentTime}
                  trimStart={trimStart}
                  trimEnd={trimEnd}
                  subtitles={subtitles}
                  selectedSubtitleId={selectedSubtitleId}
                  onSeek={seek}
                  onTrimChange={updateTrim}
                  onSubtitleChange={updateSubtitle}
                  onSelectSubtitle={setSelectedSubtitleId}
                  onEditStart={checkpoint}
                />
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">No hay clips disponibles.</div>
          )}
        </section>

        <aside className="border-t border-white/10 bg-[#111215] xl:border-l xl:border-t-0">
          <div className="grid h-12 grid-cols-2 border-b border-white/10 p-1.5">
            <button type="button" onClick={() => setInspectorTab("subtitles")} className={`flex items-center justify-center gap-2 rounded text-xs font-medium ${inspectorTab === "subtitles" ? "bg-white/10 text-white" : "text-zinc-500 hover:text-zinc-300"}`}><Captions className="size-4" />Subtítulos</button>
            <button type="button" onClick={() => setInspectorTab("style")} className={`flex items-center justify-center gap-2 rounded text-xs font-medium ${inspectorTab === "style" ? "bg-white/10 text-white" : "text-zinc-500 hover:text-zinc-300"}`}><SlidersHorizontal className="size-4" />Estilo</button>
          </div>

          {inspectorTab === "subtitles" ? (
            <div>
              <div className="flex h-12 items-center justify-between border-b border-white/10 px-4">
                <span className="text-xs text-zinc-500">{subtitles.length} bloques</span>
                <Button type="button" size="sm" variant="ghost" className="text-emerald-400 hover:bg-emerald-400/10 hover:text-emerald-300" onClick={addSubtitle}><Plus className="size-4" />Añadir</Button>
              </div>
              <div className="max-h-[calc(100vh-7.75rem)] overflow-y-auto">
                {subtitles.map((subtitle, index) => (
                  <div key={subtitle.id} className={`border-b border-white/10 p-3 ${selectedSubtitleId === subtitle.id ? "bg-emerald-400/5" : ""}`}>
                    <div className="mb-2 flex items-center justify-between">
                      <button type="button" className="text-[11px] font-medium text-zinc-500 hover:text-white" onClick={() => { setSelectedSubtitleId(subtitle.id); seek(subtitle.start); }}>Subtítulo {index + 1}</button>
                      <Button type="button" variant="ghost" size="icon" className="size-7 text-zinc-600 hover:bg-red-500/10 hover:text-red-400" title="Eliminar subtítulo" onClick={() => removeSubtitle(subtitle.id)}><Trash2 className="size-3.5" /></Button>
                    </div>
                    <Textarea value={subtitle.text} rows={2} onFocus={() => { checkpoint(); setSelectedSubtitleId(subtitle.id); seek(subtitle.start); }} onChange={(event) => updateSubtitle(subtitle.id, { text: event.target.value })} className="min-h-14 resize-none border-white/10 bg-[#17181b] text-sm" />
                    <div className="mt-2 text-[10px] tabular-nums text-zinc-500">{formatTime(subtitle.start)} - {formatTime(subtitle.end)}</div>
                  </div>
                ))}
                {!subtitles.length && <div className="p-8 text-center text-sm text-zinc-600">Sin subtítulos</div>}
              </div>
            </div>
          ) : (
            <>
              <div className="border-b border-white/10 p-4">
                <div className="mb-4 flex items-center gap-2 text-sm font-semibold"><Captions className="size-4 text-emerald-400" />Estilo</div>
                <div className="grid grid-cols-2 gap-2">
                  {CAPTION_STYLES.map((style) => (
                    <button type="button" key={style.id} onClick={() => { checkpoint(); setCaptionTemplate(style.id); }} className={`h-20 overflow-hidden rounded-md border p-2 text-left transition ${captionTemplate === style.id ? "border-emerald-400 bg-emerald-400/10" : "border-white/10 bg-[#17181b] hover:border-white/20"}`}>
                      <span className="mb-2 block text-[10px] text-zinc-500">{style.name}</span>
                      <span className={`block truncate text-xs ${style.className}`} style={style.style}>{style.sample}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="border-b border-white/10 p-4">
                <div className="mb-4 flex items-center justify-between"><span className="text-sm font-semibold">Tipografía</span><span className="text-[10px] text-zinc-500">10 fuentes</span></div>
                <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1">
                  {CAPTION_FONTS.map((font) => (
                    <button
                      type="button"
                      key={font.id}
                      onClick={() => { checkpoint(); setFontFamily(font.id); }}
                      className={`h-16 overflow-hidden rounded-md border p-2 text-left transition ${fontFamily === font.id ? "border-emerald-400 bg-emerald-400/10" : "border-white/10 bg-[#17181b] hover:border-white/20"}`}
                    >
                      <span className="block truncate text-[10px] text-zinc-500">{font.name}</span>
                      <span className="mt-1 block truncate text-sm text-white" style={{ fontFamily: font.id }}>{font.sample}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="border-b border-white/10 p-4">
                <div className="mb-4 flex items-center justify-between"><span className="text-sm font-semibold">Tamaño</span><span className="text-xs tabular-nums text-zinc-500">{subtitleSize}</span></div>
                <Slider min={24} max={96} step={2} value={[subtitleSize]} onPointerDown={checkpoint} onValueChange={([value]) => setSubtitleSize(value)} />
              </div>
              <div className="p-4">
                <div className="mb-4 flex items-center gap-2 text-sm font-semibold"><MapPin className="size-4 text-emerald-400" />Ubicación</div>
                <div className="grid grid-cols-3 gap-2">
                  {[["Arriba", 18], ["Centro", 50], ["Abajo", 82]].map(([label, position]) => (
                    <Button key={label} type="button" size="sm" variant="outline" className="border-white/10 bg-[#17181b] text-xs hover:bg-white/10" onClick={() => { checkpoint(); setSubtitleX(50); setSubtitleY(Number(position)); }}>{label}</Button>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-zinc-500"><span>X {subtitleX}%</span><span>Y {subtitleY}%</span></div>
              </div>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
