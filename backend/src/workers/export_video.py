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
    output_format: str = "vertical",
    caption_template: str = "default",
) -> Dict[str, Any]:
    from ..database import AsyncSessionLocal
    from ..services.task_service import TaskService
    from ..services.video_service import VideoService
    from ..video_utils import (
        create_optimized_clip,
        write_ass_file,
        build_assemblyai_ass_subtitles,
        ffprobe_video_size,
        round_to_even,
        render_reframed_clip_ffmpeg,
        ass_fonts_dir,
    )
    
    set_trace_id(f"export-{clip_id}")
    logger.info(f"Worker starting export for clip {clip_id} with format {output_format}")

    redis_client = ctx["redis"]
    job_id = ctx.get("job_id", f"export_{clip_id}_{output_format}")
    
    async def update_status(status: str, progress: int = 0, error: str = None, url: str = None):
        payload = {
            "status": status,
            "progress": progress,
            "error": error,
            "output_url": url,
            "task_id": task_id,
            "clip_id": clip_id,
            "format": output_format,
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
            output_filename = f"{clip['filename'].replace('.mp4', '')}_export_{output_format}.mp4"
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
            stitched_raw_path = output_dir / f"stitched_raw_{job_id}.mp4"
            
            with open(concat_list_path, "w", encoding="utf-8") as f:
                for seg in video_segments:
                    seg_start = clip_start_sec + float(seg["startOffset"])
                    seg_end = clip_start_sec + float(seg["endOffset"])
                    f.write(f"file '{source_video_path.absolute().as_posix()}'\n")
                    f.write(f"inpoint {seg_start:.3f}\n")
                    f.write(f"outpoint {seg_end:.3f}\n")
                    
            await update_status("processing", 25)

            # Stitch segments using copy codec (no re-encode, super fast)
            stitch_cmd = [
                "ffmpeg", "-y", "-f", "concat", "-safe", "0",
                "-i", str(concat_list_path),
                "-c", "copy",
                str(stitched_raw_path)
            ]
            logger.info(f"Stitching segments: {' '.join(stitch_cmd)}")
            subprocess.run(stitch_cmd, check=True, capture_output=True)
            
            await update_status("processing", 40)
            
            # 2. Generate ASS file for the stitched video
            ass_path = output_dir / f"subtitles_{job_id}.ass"
            
            keep_ranges = []
            for seg in video_segments:
                seg_start = clip_start_sec + float(seg["startOffset"])
                seg_end = clip_start_sec + float(seg["endOffset"])
                keep_ranges.append((seg_start, seg_end))
                
            # Compute target dimensions
            if output_format == "original":
                src_w, src_h = ffprobe_video_size(source_video_path)
                target_width, target_height = round_to_even(src_w), round_to_even(src_h)
            elif output_format == "square":
                target_width, target_height = 1080, 1080
            else:
                target_width, target_height = 1080, 1920

            build_assemblyai_ass_subtitles(
                video_path=source_video_path,
                clip_start=clip_start_sec,
                clip_end=clip_start_sec, # Both ignored because keep_ranges is provided
                video_width=target_width,
                video_height=target_height,
                output_ass_path=ass_path,
                font_family=font_family,
                font_size=subtitle_size,
                caption_template=caption_template,
                keep_ranges=keep_ranges,
                subtitle_x=subtitle_x,
                subtitle_y=subtitle_y,
            )
                
            await update_status("processing", 60)
            
            # 3. Reframe and Burn subtitles in one pass
            fonts_dir = ass_fonts_dir(font_family)
            framed_ok, _, _ = render_reframed_clip_ffmpeg(
                stitched_raw_path,
                output_path,
                output_format,
                subtitle_ass_path=ass_path,
                fonts_dir=fonts_dir,
            )
            if not framed_ok:
                raise RuntimeError("ffmpeg reframe render failed")
            
            await update_status("processing", 95)
            
            # Cleanup temp files
            try:
                concat_list_path.unlink(missing_ok=True)
                stitched_raw_path.unlink(missing_ok=True)
                ass_path.unlink(missing_ok=True)
            except Exception as e:
                logger.warning(f"Failed to cleanup temp files: {e}")
            
            url = f"/api/tasks/{task_id}/clips/{clip_id}/export/download?format={output_format}"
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
