"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AlertCircle, CheckCircle2, Film, FolderOpen, ListVideo, Loader2, Scissors, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { signOut, useSession } from "@/lib/auth-client";
import { formatBillingPlanName } from "@/lib/billing-plans";
import { track } from "@/lib/datafast";
import { formatSupportMessage, parseApiError } from "@/lib/api-error";
import Link from "next/link";
import LandingPage from "@/components/landing-page";
import { Skeleton } from "@/components/ui/skeleton";
import { isLandingOnlyModeEnabled } from "@/lib/app-flags";
import { ThemeToggle } from "@/components/theme-toggle";

interface BillingSummary {
  monetization_enabled: boolean;
  plan: string;
  subscription_status: string;
  usage_count: number;
  usage_limit: number | null;
  remaining: number | null;
  can_create_task: boolean;
  upgrade_required: boolean;
  reason: string | null;
}

const MAX_VIDEO_UPLOAD_BYTES = 1_000_000_000;

type DirectUploadAuthorization = {
  directUpload: true;
  uploadUrl: string;
  headers: Record<string, string>;
};

type ProxyUploadAuthorization = {
  directUpload: false;
  reason: "signed_backend_auth_required";
};

type UploadAuthorization = DirectUploadAuthorization | ProxyUploadAuthorization;

type UploadItemStatus = "ready" | "uploading" | "queued" | "error";

interface UploadItem {
  id: string;
  file: File;
  relativePath: string;
  status: UploadItemStatus;
  error?: string;
  taskId?: string;
}

interface DroppedEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file: (callback: (file: File) => void, error?: (reason: unknown) => void) => void;
  createReader: () => { readEntries: (callback: (entries: DroppedEntry[]) => void, error?: (reason: unknown) => void) => void };
}

const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "avi", "mkv", "webm", "m4v"]);

function isVideoFile(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  return file.type.startsWith("video/") || VIDEO_EXTENSIONS.has(extension);
}

async function filesFromEntry(entry: DroppedEntry, prefix = ""): Promise<Array<{ file: File; path: string }>> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
    return [{ file, path: `${prefix}${file.name}` }];
  }
  if (!entry.isDirectory) return [];
  const reader = entry.createReader();
  const children: DroppedEntry[] = [];
  for (;;) {
    const batch = await new Promise<DroppedEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) break;
    children.push(...batch);
  }
  const nested = await Promise.all(children.map((child) => filesFromEntry(child, `${prefix}${entry.name}/`)));
  return nested.flat();
}

async function requestUploadAuthorization(): Promise<UploadAuthorization> {
  const response = await fetch("/api/upload/authorization", {
    method: "POST",
    cache: "no-store",
  });

  if (!response.ok) {
    const uploadError = await parseApiError(
      response,
      `Upload authorization error: ${response.status}`,
    );
    throw new Error(formatSupportMessage(uploadError));
  }

  return response.json() as Promise<UploadAuthorization>;
}

async function uploadVideoFile(file: File): Promise<string> {
  if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
    throw new Error("Uploaded file is too large. Please upload a video under 1 GB.");
  }

  const uploadAuthorization = await requestUploadAuthorization();
  if (!uploadAuthorization.directUpload) {
    return uploadVideoFileViaProxy(file);
  }

  const formData = new FormData();
  formData.append("video", file);

  const uploadResponse = await fetch(uploadAuthorization.uploadUrl, {
    method: "POST",
    headers: uploadAuthorization.headers,
    body: formData,
  });

  if (!uploadResponse.ok) {
    const fallbackMessage =
      uploadResponse.status === 413
        ? "Uploaded file is too large. Please upload a video under 1 GB."
        : `Upload error: ${uploadResponse.status}`;
    const uploadError = await parseApiError(uploadResponse, fallbackMessage);
    throw new Error(formatSupportMessage(uploadError));
  }

  const uploadResult = await uploadResponse.json();
  if (typeof uploadResult.video_path !== "string" || !uploadResult.video_path) {
    throw new Error("Upload finished without a video path. Please try again.");
  }

  return uploadResult.video_path;
}

async function uploadVideoFileViaProxy(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("video", file);

  const uploadResponse = await fetch("/api/upload", {
    method: "POST",
    body: formData,
  });

  if (!uploadResponse.ok) {
    const fallbackMessage =
      uploadResponse.status === 413
        ? "Uploaded file is too large. Please upload a video under 1 GB."
        : `Upload error: ${uploadResponse.status}`;
    const uploadError = await parseApiError(uploadResponse, fallbackMessage);
    throw new Error(formatSupportMessage(uploadError));
  }

  const uploadResult = await uploadResponse.json();
  if (typeof uploadResult.video_path !== "string" || !uploadResult.video_path) {
    throw new Error("Upload finished without a video path. Please try again.");
  }

  return uploadResult.video_path;
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState("");
  const [sourceType, setSourceType] = useState<"youtube" | "upload">("upload");
  const [uploadItems, setUploadItems] = useState<UploadItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const { data: session, isPending } = useSession();
  const isAdmin = Boolean((session?.user as { is_admin?: boolean } | undefined)?.is_admin);

  // Billing and UI states
  const [billingSummary, setBillingSummary] = useState<BillingSummary | null>(null);

  // Load billing summary
  useEffect(() => {
    const fetchBillingSummary = async () => {
      if (!session?.user?.id) return;

      try {
        const response = await fetch("/api/tasks/billing-summary", {
          cache: "no-store",
        });

        if (response.ok) {
          setBillingSummary(await response.json());
        }
      } catch (error) {
        console.error("Failed to load billing summary:", error);
      }
    };

    fetchBillingSummary();
  }, [session?.user?.id]);

  const addFiles = (entries: Array<{ file: File; path?: string }>) => {
    const videos = entries.filter(({ file }) => isVideoFile(file) && file.size <= MAX_VIDEO_UPLOAD_BYTES);
    setUploadItems((current) => {
      const existing = new Set(current.map((item) => `${item.file.name}:${item.file.size}:${item.file.lastModified}`));
      const additions = videos
        .filter(({ file }) => !existing.has(`${file.name}:${file.size}:${file.lastModified}`))
        .map(({ file, path }) => ({
          id: `${file.name}:${file.size}:${file.lastModified}`,
          file,
          relativePath: path || file.webkitRelativePath || file.name,
          status: "ready" as const,
        }));
      return [...current, ...additions];
    });
    setSourceType("upload");
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(event.target.files ?? []).map((file) => ({ file })));
    event.target.value = "";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const entries = Array.from(e.dataTransfer.items ?? [])
      .map((item) => item.webkitGetAsEntry?.() as unknown as DroppedEntry | null)
      .filter((entry): entry is DroppedEntry => entry !== null);
    if (entries.length) {
      const files = (await Promise.all(entries.map((entry) => filesFromEntry(entry)))).flat();
      addFiles(files);
    } else {
      addFiles(Array.from(e.dataTransfer.files ?? []).map((file) => ({ file })));
    }
  };

  const generationRequiresUpgrade =
    Boolean(billingSummary?.monetization_enabled && !billingSummary.can_create_task);
  const handleSignOut = async () => {
    await signOut();
    window.location.href = "/sign-in";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const pendingItems = uploadItems.filter((item) => item.status === "ready" || item.status === "error");
    if (sourceType === "upload" && !pendingItems.length) return;
    if (sourceType === "youtube" && !url.trim()) return;
    if (!session?.user?.id || generationRequiresUpgrade) return;

    setIsLoading(true);
    setProgress(0);
    setError(null);
    setStatusMessage("");

    try {
      let completed = 0;
      for (const item of pendingItems) {
        setUploadItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: "uploading", error: undefined } : entry));
        setStatusMessage(`Subiendo ${completed + 1} de ${pendingItems.length}`);
        try {
          const videoUrl = await uploadVideoFile(item.file);
          const startResponse = await fetch("/api/tasks/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              source: { url: videoUrl, title: item.relativePath },
              font_options: { font_family: "THEBOLDFONT", font_size: 24, font_color: "#FFFFFF" },
              caption_template: "default",
              include_broll: false,
              processing_mode: "fast",
              output_format: "vertical",
              add_subtitles: true,
              cut_long_pauses: false,
              pause_threshold_ms: 900,
              remove_filler_words: false,
              filtered_words: [],
            }),
          });
          if (!startResponse.ok) {
            const startError = await parseApiError(startResponse, `API error: ${startResponse.status}`);
            throw new Error(formatSupportMessage(startError));
          }
          const startResult = await startResponse.json() as { task_id: string };
          setUploadItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: "queued", taskId: startResult.task_id } : entry));
          track("task_created", { source_type: "upload", processing_mode: "fast" });
        } catch (itemError) {
          setUploadItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: "error", error: itemError instanceof Error ? itemError.message : "No se pudo cargar" } : entry));
        }
        completed += 1;
        setProgress(Math.round((completed / pendingItems.length) * 100));
      }
      setStatusMessage("Carga terminada");

    } catch (error) {
      console.error('Error processing video:', error);
      setError(error instanceof Error ? error.message : 'Failed to process video. Please try again.');
    } finally {
      setIsLoading(false);
      setProgress(0);
      setStatusMessage("");
      setUrl("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  if (isPending) {
    return (
      <div className="min-h-screen bg-[#0e0e10] flex items-center justify-center p-4">
        <div className="space-y-4">
          <Skeleton className="h-4 w-32 bg-stone-800 mx-auto" />
          <Skeleton className="h-4 w-48 bg-stone-800 mx-auto" />
        </div>
      </div>
    );
  }

  if (isLandingOnlyModeEnabled || !session?.user) {
    return <LandingPage />;
  }

  return (
    <div className="min-h-screen bg-[#0e0e10] text-stone-100 flex flex-col font-sans">
      {/* Premium Sleek Header */}
      <header className="border-b border-stone-800 bg-[#0e0e10]/80 backdrop-blur-md z-30 sticky top-0">
        <div className="w-full px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <span className="flex size-7 items-center justify-center bg-[#ef3e2f] text-white" aria-hidden="true">
              <Scissors className="size-4" />
            </span>
            <h1 className="text-lg font-semibold tracking-tight text-white">Corta</h1>
          </div>

          <div className="flex items-center gap-4">
            {billingSummary?.monetization_enabled && (
              <div className="flex items-center gap-3 bg-stone-900/50 border border-stone-850 px-3 py-1.5 rounded-lg text-xs">
                <span className="text-stone-400">Plan:</span>
                <Badge className="bg-stone-800 text-stone-300 hover:bg-stone-800 rounded px-1.5 py-0.5">
                  {formatBillingPlanName(billingSummary.plan)}
                </Badge>
                {billingSummary.usage_limit && (
                  <span className="text-stone-400 font-mono">
                    {billingSummary.usage_count}/{billingSummary.usage_limit} clips
                  </span>
                )}
              </div>
            )}
            
            <Link href="/list">
              <Button variant="ghost" className="text-stone-400 hover:text-white hover:bg-stone-900 text-xs border border-stone-800/80 h-8">
                All Generations
              </Button>
            </Link>

            {isAdmin && (
              <Link href="/admin">
                <Button variant="ghost" className="text-stone-400 hover:text-white hover:bg-stone-900 text-xs border border-stone-800/80 h-8">
                  Admin
                </Button>
              </Link>
            )}

            <Button variant="ghost" size="sm" className="text-stone-400 hover:text-white text-xs h-8" onClick={handleSignOut}>
              Sign Out
            </Button>
            
            <ThemeToggle />

            <Link href="/settings">
              <Avatar className="w-8 h-8 cursor-pointer hover:ring-1 hover:ring-stone-600 transition-all">
                <AvatarImage src={session.user.image || ""} />
                <AvatarFallback className="bg-stone-800 text-stone-300 text-xs">
                  {session.user.name?.charAt(0) || "U"}
                </AvatarFallback>
              </Avatar>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Screen: Local File Upload */}
      <main className="flex-1 flex flex-col w-full h-[calc(100vh-68px)] overflow-hidden">
        <section className="flex-1 bg-[#121214] p-10 flex flex-col justify-center items-center">
          <div className="max-w-3xl w-full space-y-6">
            <div className="space-y-3 text-center">
              <div className="w-12 h-12 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center mx-auto">
                <Upload className="w-6 h-6 text-stone-400" />
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Importar videos</h2>
              <p className="text-sm text-stone-400">Arrastra varios videos o carpetas completas.</p>
            </div>

            <div
              onDragOver={handleDragOver}
              onDrop={(event) => void handleDrop(event)}
              className="flex min-h-44 w-full flex-col items-center justify-center rounded-lg border-2 border-dashed border-stone-800 bg-stone-900/20 p-6 text-center transition hover:border-stone-700 hover:bg-stone-900/30"
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="video/*"
                multiple
                className="hidden"
              />
              <input
                type="file"
                ref={(element) => {
                  folderInputRef.current = element;
                  element?.setAttribute("webkitdirectory", "");
                  element?.setAttribute("directory", "");
                }}
                onChange={handleFileChange}
                accept="video/*"
                multiple
                className="hidden"
              />
              <Upload className="mb-3 size-8 text-stone-600" />
              <p className="text-sm font-medium text-stone-300">Suelta los archivos aquí</p>
              <p className="mt-1 text-xs text-stone-600">MP4, MOV, AVI, MKV o WebM, máximo 1 GB por archivo</p>
              <div className="mt-5 flex gap-2">
                <Button type="button" variant="outline" className="border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800" onClick={() => fileInputRef.current?.click()}><Film className="size-4" />Videos</Button>
                <Button type="button" variant="outline" className="border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800" onClick={() => folderInputRef.current?.click()}><FolderOpen className="size-4" />Carpeta</Button>
              </div>
            </div>

            {uploadItems.length > 0 && (
              <div className="overflow-hidden rounded-lg border border-stone-800 bg-stone-900/30">
                <div className="flex h-11 items-center justify-between border-b border-stone-800 px-4">
                  <span className="flex items-center gap-2 text-sm font-medium"><ListVideo className="size-4 text-stone-500" />{uploadItems.length} videos</span>
                  {!isLoading && <Button type="button" size="sm" variant="ghost" className="text-xs text-stone-500 hover:text-white" onClick={() => setUploadItems([])}>Limpiar</Button>}
                </div>
                <div className="max-h-56 divide-y divide-stone-800 overflow-y-auto">
                  {uploadItems.map((item) => (
                    <div key={item.id} className="flex min-h-12 items-center gap-3 px-4 py-2">
                      {item.status === "uploading" && <Loader2 className="size-4 shrink-0 animate-spin text-amber-400" />}
                      {item.status === "queued" && <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />}
                      {item.status === "error" && <AlertCircle className="size-4 shrink-0 text-red-400" />}
                      {item.status === "ready" && <Film className="size-4 shrink-0 text-stone-600" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs text-stone-300" title={item.relativePath}>{item.relativePath}</span>
                        {item.error && <span className="mt-0.5 block truncate text-[10px] text-red-400" title={item.error}>{item.error}</span>}
                      </span>
                      <span className="shrink-0 text-[11px] text-stone-600">{(item.file.size / 1024 / 1024).toFixed(0)} MB</span>
                      {!isLoading && item.status === "ready" && <Button type="button" size="icon" variant="ghost" className="size-7 text-stone-600 hover:text-white" title="Quitar" onClick={() => setUploadItems((current) => current.filter((entry) => entry.id !== item.id))}><X className="size-4" /></Button>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {sourceType === "upload" && uploadItems.some((item) => item.status === "ready" || item.status === "error") && (
              <Button onClick={handleSubmit} disabled={isLoading || generationRequiresUpgrade} className="h-12 w-full rounded-lg bg-white text-sm font-medium text-[#0e0e10] hover:bg-stone-200">
                {isLoading ? <><Loader2 className="size-4 animate-spin" />{statusMessage} · {progress}%</> : <>Añadir a la cola <Upload className="size-4" /></>}
              </Button>
            )}

            {uploadItems.some((item) => item.status === "queued") && !isLoading && (
              <Button asChild variant="outline" className="h-11 w-full border-stone-700 bg-transparent text-stone-200"><Link href="/list">Ver cola</Link></Button>
            )}
          </div>
        </section>
      </main>

      {/* Global Status/Error Overlays */}
      {error && (
        <div className="fixed bottom-6 right-6 max-w-md bg-red-950/90 border border-red-900 text-red-200 p-4 rounded-xl shadow-2xl backdrop-blur flex gap-3 items-start z-50 animate-in fade-in slide-in-from-bottom-5">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="font-semibold text-sm text-red-300">Upload Error</h4>
            <p className="text-xs mt-1 text-red-400/90 leading-normal">{error}</p>
          </div>
        </div>
      )}
    </div>
  );
}
