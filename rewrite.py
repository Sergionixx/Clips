import re

file_path = 'c:/Users/sergi/.gemini/antigravity/scratch/supoclip/frontend/src/app/tasks/[id]/edit/page.tsx'

with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Imports
content = re.sub(
    r'import \{[^}]+\} from "lucide-react";',
    'import { ArrowLeft, Clapperboard, Download, Scissors } from "lucide-react";',
    content
)

# 2. Remove VideoFx interface and DEFAULT_VIDEO_FX
content = re.sub(r'interface VideoFx \{[\s\S]*?\}\n', '', content)
content = re.sub(r'const DEFAULT_VIDEO_FX: VideoFx = \{[\s\S]*?\};\n', '', content)

# 3. States
content = re.sub(
    r'const \[trimRange, setTrimRange\] = useState<\[number, number\]>\(\[0, 1\]\);[\s\S]*?const \[isPlaying, setIsPlaying\] = useState\(false\);',
    '''const [trimRange, setTrimRange] = useState<[number, number]>([0, 1]);
  const [splitTime, setSplitTime] = useState(1);
  const [captionText, setCaptionText] = useState("");
  const [subtitleSize, setSubtitleSize] = useState(52);
  const [subtitleY, setSubtitleY] = useState(78);
  const [isDragging, setIsDragging] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);''',
    content
)
content = re.sub(r'const \[exportPreset, setExportPreset\] = useState\("tiktok"\);\n', '', content)

# 4. UseEffects cleanups
content = re.sub(r'const videoStyle = useMemo\([\s\S]*?\[videoFx\]\n  \);\n', '', content)
content = re.sub(r'setHighlightWords\(\[\]\);\n', '', content)
content = re.sub(r'setVideoFx\(DEFAULT_VIDEO_FX\);\n', '', content)
content = re.sub(r'useEffect\(\(\) => \{\n    const video = videoRef\.current;\n[\s\S]*?\}, \[volume, isMuted, playbackRate\]\);\n', '', content)

# 5. handleUpdateCaptions
content = re.sub(
    r'body: JSON\.stringify\(\{\n\s*caption_text: captionText,\n\s*position: captionPosition,\n\s*highlight_words: highlightWords,\n\s*\}\)',
    'body: JSON.stringify({\n          caption_text: captionText,\n        })',
    content
)

# 6. handleExport
content = re.sub(
    r'const outputSize = EXPORT_DIMENSIONS\[exportPreset as keyof typeof EXPORT_DIMENSIONS\] \|\| EXPORT_DIMENSIONS\.tiktok;',
    'const outputSize = { width: 1080, height: 1920 };',
    content
)
content = re.sub(r'const highlightSet = new Set\(highlightWords\);\n', '', content)
content = re.sub(r'ctx\.filter = `brightness[\s\S]*?ctx\.restore\(\);\n', '', content)
content = re.sub(
    r'let cursorX = outputSize\.width / 2 - textWidth / 2;\n\s*for \(const word of subtitleAtTime\) \{[\s\S]*?\}',
    '''let cursorX = outputSize.width / 2 - textWidth / 2;
              for (const word of subtitleAtTime) {
                ctx.fillStyle = "#ffffff";
                ctx.fillText(word, cursorX + ctx.measureText(word).width / 2, y);
                cursorX += ctx.measureText(`${word} `).width;
              }''',
    content
)
content = re.sub(
    r'link\.download = `\$\{selectedClip\.filename\.replace\(/\\\\\.mp4\$/i, ""\)\}_\$\{exportPreset\}_browser\.mp4`;',
    r'link.download = `${selectedClip.filename.replace(/\\\\.mp4$/i, "")}_export_browser.mp4`;',
    content
)

# 7. Remove toggleHighlightedWord
content = re.sub(r'const toggleHighlightedWord = \(word: string\) => \{[\s\S]*?\};\n', '', content)

# 8. Add Drag Handlers
content = re.sub(
    r'const resetPreviewAdjustments = \(\) => \{[\s\S]*?\};\n',
    '''const handlePointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const container = e.currentTarget.parentElement;
    if (container) {
      const rect = container.getBoundingClientRect();
      const relativeY = e.clientY - rect.top;
      let percentY = (relativeY / rect.height) * 100;
      percentY = Math.min(Math.max(percentY, 5), 95);
      setSubtitleY(percentY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    setIsDragging(false);
  };
''',
    content
)

# 9. Replace `return (` completely with the new 2 column layout
layout_code = '''  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <div className="border-b bg-white shrink-0">
        <div className="max-w-[1600px] mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <Link href={`/tasks/${params.id}`}>
                <Button variant="ghost" size="sm">
                  <ArrowLeft className="w-4 h-4" />
                  Back to Task
                </Button>
              </Link>
              <Badge variant="outline">Studio Editor</Badge>
            </div>
            <h1 className="text-2xl font-bold text-black">{task?.source_title || "Clip Editor"}</h1>
          </div>
          <Button onClick={handleExport} disabled={!selectedClip || isSaving}>
            <Download className="w-4 h-4 mr-2" />
            {exportProgress !== null ? `Exporting ${exportProgress}%` : "Export Selected"}
          </Button>
        </div>
      </div>

      <div className="flex-1 max-w-[1600px] w-full mx-auto p-4 flex flex-col xl:flex-row gap-5 overflow-hidden">
        {error && (
          <div className="w-full xl:col-span-12">
            <Alert><AlertDescription>{error}</AlertDescription></Alert>
          </div>
        )}

        {!task ? (
          <div className="w-full xl:col-span-12">
            <Alert><AlertDescription>Task not found.</AlertDescription></Alert>
          </div>
        ) : task.status !== "completed" ? (
          <Card className="w-full xl:col-span-12">
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-lg font-semibold">This editor is available once processing completes.</p>
              <p className="text-gray-600">Current status: {task.status}</p>
              <Link href={`/tasks/${task.id}`}>
                <Button variant="outline">Return to Task</Button>
              </Link>
            </CardContent>
          </Card>
        ) : clips.length === 0 ? (
          <Card className="w-full xl:col-span-12">
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-lg font-semibold">No clips to edit yet.</p>
              <Link href={`/tasks/${task.id}`}>
                <Button variant="outline">Return to Task</Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="w-full xl:w-[45%] flex flex-col bg-black rounded-xl overflow-hidden relative shadow-md shrink-0 h-auto self-start">
              {selectedClip ? (
                <>
                  <video
                    ref={videoRef}
                    key={selectedClip.id}
                    src={getClipUrl(selectedClip.video_url)}
                    controls
                    onTimeUpdate={handleTimeUpdate}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    className="w-full max-h-[80vh] object-contain"
                  />

                  {captionText && (
                    <div
                      className={`absolute left-1/2 -translate-x-1/2 flex items-center justify-center select-none ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
                      style={{
                        top: `${subtitleY}%`,
                        transform: 'translate(-50%, -50%)',
                        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
                        fontWeight: 700,
                        fontSize: `${subtitleSize / 2.5}px`,
                        lineHeight: 1,
                        backgroundColor: 'rgba(0,0,0,0.7)',
                        padding: '10px 16px',
                        borderRadius: '16px',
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
                          <span key={`${word}-${index}`} style={{ color: "#ffffff", marginRight: index === activeSubtitleWords.length - 1 ? 0 : '0.25em' }}>
                            {word}
                          </span>
                        ))
                      ) : (
                        <span style={{ color: '#ffffff' }}>Subtitle preview</span>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-center justify-center h-64 text-sm text-gray-400">Select a clip to start editing.</div>
              )}
            </div>

            <div className="flex-1 flex flex-col gap-4 overflow-y-auto min-h-0 bg-white border rounded-xl shadow-sm">
              <div className="p-4 flex flex-col h-full gap-4">
                
                <div className="flex items-center justify-between border-b pb-3">
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <Clapperboard className="w-5 h-5" />
                    Clip Selection
                  </h2>
                  {mergeSelection.length >= 2 && (
                    <Button variant="outline" size="sm" onClick={handleMerge} disabled={isSaving}>
                      Merge Selected ({mergeSelection.length})
                    </Button>
                  )}
                </div>

                <div className="flex gap-2 overflow-x-auto pb-2 shrink-0">
                  {clips.map((clip) => {
                    const isActive = clip.id === selectedClipId;
                    const isSelectedForMerge = mergeSelection.includes(clip.id);
                    return (
                      <button
                        key={clip.id}
                        type="button"
                        onClick={() => setSelectedClipId(clip.id)}
                        className={`text-left rounded-lg border p-2.5 transition shrink-0 min-w-[120px] ${
                          isActive ? "border-black bg-gray-50 ring-1 ring-black" : "border-gray-200 hover:border-gray-400"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <div>
                            <p className="font-medium text-sm text-black">Clip {clip.clip_order}</p>
                            <p className="text-xs text-gray-500">{formatDuration(clip.duration)}</p>
                          </div>
                          <input type="checkbox" checked={isSelectedForMerge} onChange={(e) => { e.stopPropagation(); toggleMergeSelection(clip.id); }} />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedClip && (
                  <div className="border rounded-lg p-3 space-y-3 bg-gray-50/50 shrink-0">
                    <div className="flex justify-between items-center text-sm font-medium">
                      <span>Timeline</span>
                      <div className="flex gap-2">
                        <Button onClick={() => void handleSplit(currentTime)} disabled={isSaving} size="sm" variant="outline">
                          <Scissors className="w-3.5 h-3.5 mr-1" /> Split at Playhead
                        </Button>
                        <Button onClick={handleTrim} disabled={isSaving} size="sm" variant="secondary">
                          <Scissors className="w-3.5 h-3.5 mr-1" /> Apply Trim
                        </Button>
                      </div>
                    </div>
                    <Timeline
                      duration={selectedClip.duration}
                      currentTime={currentTime}
                      trimRange={trimRange}
                      wordTimings={wordTimings}
                      onSeek={seekTo}
                      onTrimChange={handleTrimRangeChange}
                      onSplitAtPlayhead={() => handleSplit(currentTime)}
                    />
                  </div>
                )}

                {selectedClip && (
                  <div className="space-y-3 flex-1 flex flex-col min-h-[200px]">
                    <div className="font-medium text-sm">Subtitles & Text</div>
                    <textarea
                      value={captionText}
                      onChange={(e) => setCaptionText(e.target.value)}
                      placeholder="Edit subtitle script"
                      className="w-full flex-1 rounded-md border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 resize-none"
                    />

                    <div className="space-y-2 shrink-0">
                      <div className="flex items-center justify-between text-xs text-gray-600">
                        <span>Subtitle Size</span>
                        <span>{subtitleSize}</span>
                      </div>
                      <Slider min={28} max={88} step={1} value={[subtitleSize]} onValueChange={(v) => setSubtitleSize(v[0] || 52)} />
                    </div>

                    <Button onClick={handleUpdateCaptions} disabled={isSaving || !selectedClip} className="w-full shrink-0">
                      Save Subtitle Changes
                    </Button>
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
'''
content = re.sub(r'  return \([\s\S]*', layout_code, content)

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(content)
