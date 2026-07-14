import logging
import asyncio
from typing import Dict, Any, List
import json
from pathlib import Path
import os
import re
import subprocess
import time

from ..observability import set_trace_id

logger = logging.getLogger(__name__)

def timestamp_to_seconds(ts: str) -> float:
    # "00:00:15.000" or similar
    parts = ts.split(":")
    if len(parts) == 3:
        h, m, s = parts
        return float(h) * 3600 + float(m) * 60 + float(s)
    return float(ts)

async def export_video_task(
    ctx: Dict[str, Any],
    task_id: str,
    clip_id: str,
    caption_text: str,
    subtitle_size: int = 24,
    subtitle_x: int = 50,
    subtitle_y: int = 70,
    trim_start: float = 0.0,
    trim_end: float = 15.0,
    user_id: str = "",
    custom_subtitles: list = None,
    video_segments: list = None,
    font_family: str = "TikTokSans-Regular",
) -> Dict[str, Any]:
    from ..database import AsyncSessionLocal
    from ..services.task_service import TaskService
    from ..services.video_service import VideoService
    from ..video_utils import create_optimized_clip, write_ass_file
    
    set_trace_id(f"export-{clip_id}")
    logger.info(f"Worker starting export for clip {clip_id}")

    redis_client = ctx["redis"]
    job_id = ctx.get("job_id", f"export_{clip_id}")
    
    async def update_status(status: str, progress: int = 0, error: str = None, url: str = None):
        payload = {
            "status": status,
            "progress": progress,
            "error": error,
            "output_url": url,
            "task_id": task_id,
            "clip_id": clip_id,
        }
        await redis_client.set(f"export_status:{job_id}", json.dumps(payload), ex=86400)

    await update_status("processing", 5)

    try:
        async with AsyncSessionLocal() as db:
            task_service = TaskService(db)
            task = await task_service.get_task_by_id(db, task_id)
            if not task:
                raise ValueError(f"Task {task_id} not found")
                
            clip = await task_service.clip_repo.get_clip_by_id(db, clip_id)
            if not clip:
                raise ValueError(f"Clip {clip_id} not found")
            
            source_url = task.get("source_url")
            if not source_url:
                raise ValueError("Source URL not found for task")
                
            video_service = VideoService()
            source_video_path = video_service.resolve_local_video_path(source_url)
            
            if not source_video_path or not source_video_path.exists():
                raise FileNotFoundError(f"Source video not found: {source_video_path}")
                
            output_dir = Path(clip["file_path"]).parent
            output_filename = f"{clip['filename'].replace('.mp4', '')}_export.mp4"
            output_path = output_dir / output_filename
            
            clip_start_sec = timestamp_to_seconds(clip["start_time"])
            
            await update_status("processing", 15)
            
            # 1. Create a stitched video from source using video_segments
            if not video_segments:
                # Fallback to single segment if not provided
                video_segments = [{
                    "startOffset": trim_start,
                    "endOffset": trim_end,
                    "duration": trim_end - trim_start
                }]
                
            concat_list_path = output_dir / f"concat_{job_id}.txt"
            
            with open(concat_list_path, "w", encoding="utf-8") as f:
                for seg in video_segments:
                    seg_start = clip_start_sec + float(seg["startOffset"])
                    seg_end = clip_start_sec + float(seg["endOffset"])
                    f.write(f"file '{source_video_path.absolute().as_posix()}'\n")
                    f.write(f"inpoint {seg_start:.3f}\n")
                    f.write(f"outpoint {seg_end:.3f}\n")
                    
            await update_status("processing", 30)
            
            # 2. Generate ASS file for the stitched video
            ass_path = output_dir / f"subtitles_{job_id}.ass"
            
            # Escape path for FFmpeg filter (needs forward slashes, and colon escaped on windows)
            # Example: C:/path/to/subtitles.ass -> C\:/path/to/subtitles.ass
            safe_ass_path = ass_path.absolute().as_posix().replace(":", "\\:")
            
            # Standard ASS Header
            ass_content = [
                "[Script Info]",
                "ScriptType: v4.00+",
                "PlayResX: 1080",
                "PlayResY: 1920",
                "",
                "[V4+ Styles]",
                "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV",
                f"Style: Default,{font_family},{subtitle_size * 2},&H00FFFFFF,&H00000000,&H80000000,-1,3,8,0,5,0,0,0",
                "",
                "[Events]",
                "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
            ]
            
            def format_ass_time(seconds: float) -> str:
                h = int(seconds // 3600)
                m = int((seconds % 3600) // 60)
                s = seconds % 60
                return f"{h}:{m:02d}:{s:05.2f}"
                
            if custom_subtitles:
                for chunk in custom_subtitles:
                    start_s = float(chunk["start"])
                    end_s = float(chunk["end"])
                    text = chunk.get("text", "").strip()
                    if not text: continue
                    text = text.replace("\n", "\\N")
                    x_pos = int(1080 * (subtitle_x / 100))
                    y_pos = int(1920 * (subtitle_y / 100))
                    ass_content.append(f"Dialogue: 0,{format_ass_time(start_s)},{format_ass_time(end_s)},Default,,0,0,0,,{{\\pos({x_pos},{y_pos})}}{text}")
            
            with open(ass_path, "w", encoding="utf-8") as f:
                f.write("\n".join(ass_content))
                
            await update_status("processing", 50)
            
            # 3. Concatenate and Burn subtitles in a single ffmpeg pass
            ffmpeg_cmd = [
                "ffmpeg", "-y", "-f", "concat", "-safe", "0", 
                "-i", str(concat_list_path),
                "-vf", f"ass='{safe_ass_path}'",
                "-c:v", "libx264", "-preset", "fast", "-crf", "22",
                "-c:a", "aac", "-b:a", "192k",
                str(output_path)
            ]
            
            logger.info(f"Running FFmpeg: {' '.join(ffmpeg_cmd)}")
            subprocess.run(ffmpeg_cmd, check=True, capture_output=True)
            
            await update_status("processing", 95)
            
            # Cleanup temp files
            try:
                concat_list_path.unlink(missing_ok=True)
                ass_path.unlink(missing_ok=True)
            except Exception as e:
                logger.warning(f"Failed to cleanup temp files: {e}")
            
            url = f"/api/tasks/{task_id}/clips/{clip_id}/export/download"
            await update_status("completed", 100, url=url)
            
            return {"status": "success", "output_path": str(output_path)}
            
    except subprocess.CalledProcessError as e:
        logger.error(f"FFmpeg failed: {e.stderr.decode('utf-8', errors='ignore')}", exc_info=True)
        await update_status("error", error=f"Video encoding failed: {e.stderr.decode('utf-8', errors='ignore')}")
        raise
    except Exception as e:
        logger.error(f"Export failed: {e}", exc_info=True)
        await update_status("error", error=str(e))
        raise
