"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AlertCircle, Loader2, Upload, ArrowRight, Film } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { signOut, useSession } from "@/lib/auth-client";
import { formatBillingPlanName } from "@/lib/billing-plans";
import { track } from "@/lib/datafast";
import { formatSupportMessage, parseApiError } from "@/lib/api-error";
import Link from "next/link";
import Image from "next/image";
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

const extractYouTubeVideoId = (value: string): string | null => {
  const input = value.trim();
  if (!input) return null;

  try {
    const parsed = new URL(input);
    const host = parsed.hostname.replace(/^www\./, "");

    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id && id.length === 11 ? id : null;
    }

    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      const fromSearch = parsed.searchParams.get("v");
      if (fromSearch && fromSearch.length === 11) {
        return fromSearch;
      }

      const pathParts = parsed.pathname.split("/").filter(Boolean);
      const embedId = pathParts[0] === "embed" ? pathParts[1] : null;
      if (embedId && embedId.length === 11) {
        return embedId;
      }
    }
  } catch {
    return null;
  }

  return null;
};

const getYouTubeThumbnailUrl = (value: string): string | null => {
  const videoId = extractYouTubeVideoId(value);
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null;
};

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
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { data: session, isPending } = useSession();
  const isAdmin = Boolean((session?.user as { is_admin?: boolean } | undefined)?.is_admin);

  // Billing and UI states
  const [billingSummary, setBillingSummary] = useState<BillingSummary | null>(null);
  const youtubeThumbnailUrl = sourceType === "youtube" ? getYouTubeThumbnailUrl(url) : null;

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

  const fileRef = useRef<File | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    fileRef.current = file;
    setFileName(file ? file.name : null);
    setSourceType("upload");
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0] || null;
    if (file && file.type.startsWith("video/")) {
      fileRef.current = file;
      setFileName(file.name);
      setSourceType("upload");
    }
  };

  const generationRequiresUpgrade =
    Boolean(billingSummary?.monetization_enabled && !billingSummary.can_create_task);
  const generationGateMessage =
    billingSummary?.reason || "Choose a paid plan to process videos.";

  const handleSignOut = async () => {
    await signOut();
    window.location.href = "/sign-in";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (sourceType === "upload" && !fileRef.current) return;
    if (sourceType === "youtube" && !url.trim()) return;
    if (!session?.user?.id || generationRequiresUpgrade) return;

    setIsLoading(true);
    setProgress(0);
    setError(null);
    setStatusMessage("");

    try {
      let videoUrl = url;

      // If uploading file, upload it first
      if (sourceType === "upload" && fileRef.current) {
        setStatusMessage("Uploading video file...");
        setProgress(5);
        videoUrl = await uploadVideoFile(fileRef.current);
      }

      // Start the task with defaults (customizations are done in editor)
      const startResponse = await fetch("/api/tasks/create", {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: {
            url: videoUrl,
            title: fileRef.current?.name || null
          },
          font_options: {
            font_family: "THEBOLDFONT",
            font_size: 24,
            font_color: "#FFFFFF"
          },
          caption_template: "default",
          include_broll: false,
          processing_mode: "fast",
          output_format: "vertical",
          add_subtitles: false,
          cut_long_pauses: false,
          pause_threshold_ms: 900,
          remove_filler_words: false,
          filtered_words: [],
        }),
      });

      if (!startResponse.ok) {
        const startError = await parseApiError(
          startResponse,
          `API error: ${startResponse.status}`
        );
        throw new Error(formatSupportMessage(startError));
      }

      const startResult = await startResponse.json();
      const taskIdFromStart = startResult.task_id;
      track("task_created", {
        source_type: sourceType,
        caption_template: "default",
        include_broll: false,
        output_format: "vertical",
        add_subtitles: false,
        cut_long_pauses: false,
        pause_threshold_ms: 900,
        remove_filler_words: false,
        filtered_words: [],
        processing_mode: "fast",
      });
      
      // Redirect immediately to the task page
      window.location.href = `/tasks/${taskIdFromStart}`;

    } catch (error) {
      console.error('Error processing video:', error);
      setError(error instanceof Error ? error.message : 'Failed to process video. Please try again.');
    } finally {
      setIsLoading(false);
      setProgress(0);
      setStatusMessage("");
      setFileName(null);
      fileRef.current = null;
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
            <Image
              src="/logo.png"
              alt="SupoClip"
              width={24}
              height={24}
              className="rounded-md border border-stone-800"
            />
            <h1 className="text-lg font-semibold tracking-tight text-white">SupoClip</h1>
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
          <div className="max-w-md w-full space-y-8">
            <div className="space-y-3 text-center">
              <div className="w-12 h-12 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center mx-auto">
                <Upload className="w-6 h-6 text-stone-400" />
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Upload Local Video</h2>
              <p className="text-sm text-stone-400">Drag and drop a video file or click to select from your computer.</p>
            </div>

            <div
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`w-full aspect-video border-2 border-dashed rounded-xl flex flex-col items-center justify-center p-6 text-center cursor-pointer transition-all duration-300 bg-stone-900/20 ${
                fileName ? "border-stone-500 bg-stone-900/40" : "border-stone-800 hover:border-stone-700 hover:bg-stone-900/30"
              }`}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="video/*"
                className="hidden"
              />
              
              {fileName ? (
                <div className="space-y-3">
                  <Film className="w-10 h-10 text-stone-400 mx-auto" />
                  <div>
                    <p className="text-sm font-semibold text-white truncate max-w-xs">{fileName}</p>
                    <p className="text-xs text-stone-500">Video File Selected</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload className="w-8 h-8 text-stone-600 mx-auto" />
                  <p className="text-sm text-stone-300">Click or Drag video here</p>
                  <p className="text-xs text-stone-600 font-medium">MP4, MOV or AVI files up to 1GB</p>
                </div>
              )}
            </div>

            {sourceType === "upload" && fileName && (
              <Button
                onClick={handleSubmit}
                disabled={isLoading || generationRequiresUpgrade}
                className="w-full h-12 bg-white hover:bg-stone-200 text-[#0e0e10] font-medium rounded-lg text-sm transition-all"
              >
                {isLoading ? (
                  <div className="flex items-center gap-2 justify-center">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{statusMessage || "Uploading..."}</span>
                  </div>
                ) : (
                  <span className="flex items-center justify-center gap-2">
                    Upload & Extract Clips <ArrowRight className="w-4 h-4" />
                  </span>
                )}
              </Button>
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
