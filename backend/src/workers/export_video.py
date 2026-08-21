from __future__ import annotations

import asyncio
import json
import logging
import subprocess
from pathlib import Path
from typing import Any, Dict

from ..caption_templates import get_template
from ..export_paths import editor_export_path
from ..observability import set_trace_id

logger = logging.getLogger(__name__)


def _run(command: list[str]) -> None:
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or "FFmpeg export failed")


def _probe_size(video_path: Path) -> tuple[int, int]:
    result = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height", "-of", "csv=s=x:p=0",
            str(video_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    width, height = result.stdout.strip().split("x", 1)
    return int(width), int(height)


def _ass_time(seconds: float) -> str:
    seconds = max(0.0, seconds)
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    remainder = seconds - hours * 3600 - minutes * 60
    return f"{hours}:{minutes:02d}:{remainder:05.2f}"


def _ass_color(value: str, alpha: str = "00") -> str:
    color = (value or "#FFFFFF").strip().lstrip("#")
    if len(color) not in (6, 8):
        color = "FFFFFF"
    color = color[:6]
    red, green, blue = color[0:2], color[2:4], color[4:6]
    return f"&H{alpha}{blue}{green}{red}&"


def _escape_ass_text(value: str) -> str:
    return (
        value.replace("\\", r"\\")
        .replace("{", r"\{")
        .replace("}", r"\}")
        .replace("\n", r"\N")
    )


def _escape_filter_path(path: Path) -> str:
    return str(path).replace("\\", "/").replace(":", r"\:").replace("'", r"\'")


def build_editor_ass(
    output_path: Path,
    subtitles: list[dict[str, Any]],
    *,
    trim_start: float,
    trim_end: float,
    width: int,
    height: int,
    subtitle_x: int,
    subtitle_y: int,
    subtitle_size: int,
    font_family: str,
    caption_template: str,
) -> int:
    """Write the exact subtitle track shared by video and transparent exports."""
    template = get_template(caption_template)
    font = font_family or str(template.get("font_family", "THEBOLDFONT"))
    font_size = max(18, min(120, int(subtitle_size)))
    primary = _ass_color(str(template.get("font_color", "#FFFFFF")))
    outline = _ass_color(str(template.get("stroke_color", "#000000")))
    outline_width = max(0, min(8, int(template.get("stroke_width", 3))))
    background = bool(template.get("background") or template.get("word_box"))
    border_style = 3 if background else 1
    back_color = _ass_color(
        str(template.get("background_color") or template.get("word_box_color") or "#000000"),
        "66" if background else "FF",
    )
    bold = 1 if template.get("uppercase") or caption_template == "default" else 0
    x = round(width * max(0, min(100, subtitle_x)) / 100)
    y = round(height * max(0, min(100, subtitle_y)) / 100)

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {width}
PlayResY: {height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Editor,{font},{font_size},{primary},{primary},{outline},{back_color},{bold},0,0,0,100,100,0,0,{border_style},{outline_width},1,5,30,30,20,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    events: list[str] = []
    for subtitle in subtitles:
        start = max(float(subtitle.get("start", 0)), trim_start)
        end = min(float(subtitle.get("end", 0)), trim_end)
        text = str(subtitle.get("text", "")).strip()
        if not text or end <= start:
            continue
        if template.get("uppercase"):
            text = text.upper()
        events.append(
            "Dialogue: 0,"
            f"{_ass_time(start - trim_start)},{_ass_time(end - trim_start)},"
            f"Editor,,0,0,0,,{{\\pos({x},{y})}}{_escape_ass_text(text)}"
        )

    output_path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")
    return len(events)


def _render_video(
    input_path: Path,
    output_path: Path,
    ass_path: Path,
    trim_start: float,
    duration: float,
    fonts_dir: Path | None,
    burn_subtitles: bool,
) -> None:
    command = [
        "ffmpeg", "-y", "-ss", f"{trim_start:.3f}", "-i", str(input_path),
        "-t", f"{duration:.3f}",
    ]
    if burn_subtitles:
        subtitle_filter = f"ass='{_escape_filter_path(ass_path)}'"
        if fonts_dir and fonts_dir.exists():
            subtitle_filter += f":fontsdir='{_escape_filter_path(fonts_dir)}'"
        command.extend(["-vf", subtitle_filter])
    command.extend(
        [
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
            "-movflags", "+faststart", str(output_path),
        ]
    )
    _run(command)


def _render_transparent_captions(
    output_path: Path,
    ass_path: Path,
    duration: float,
    width: int,
    height: int,
    fonts_dir: Path | None,
) -> None:
    subtitle_filter = f"ass='{_escape_filter_path(ass_path)}':alpha=1"
    if fonts_dir and fonts_dir.exists():
        subtitle_filter += f":fontsdir='{_escape_filter_path(fonts_dir)}'"
    _run(
        [
            "ffmpeg", "-y", "-f", "lavfi", "-i",
            f"color=c=black@0.0:s={width}x{height}:r=30:d={duration:.3f},format=rgba",
            "-vf", f"{subtitle_filter},format=yuva420p", "-an",
            "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0",
            "-metadata:s:v:0", "alpha_mode=1", "-crf", "24", "-b:v", "0",
            str(output_path),
        ]
    )


async def export_video_task(
    ctx: Dict[str, Any],
    task_id: str,
    clip_id: str,
    caption_text: str = "",
    subtitle_size: int = 52,
    subtitle_x: int = 50,
    subtitle_y: int = 78,
    trim_start: float = 0.0,
    trim_end: float = 0.0,
    user_id: str = "",
    custom_subtitles: list | None = None,
    video_segments: list | None = None,
    font_family: str = "TikTokSans-Regular",
    output_format: str = "video",
    caption_template: str = "default",
    burn_subtitles: bool = True,
) -> Dict[str, Any]:
    from ..database import AsyncSessionLocal
    from ..services.task_service import TaskService
    from ..video_utils import ass_fonts_dir

    del user_id, video_segments
    set_trace_id(f"export-{clip_id}")
    redis_client = ctx["redis"]
    job_id = ctx.get("job_id", f"export_{clip_id}_{output_format}")

    async def update_status(
        status: str,
        progress: int = 0,
        error: str | None = None,
        url: str | None = None,
    ) -> None:
        await redis_client.set(
            f"export_status:{job_id}",
            json.dumps(
                {
                    "status": status, "progress": progress, "error": error,
                    "output_url": url, "task_id": task_id, "clip_id": clip_id,
                    "format": output_format,
                }
            ),
            ex=86400,
        )

    await update_status("processing", 5)
    ass_path: Path | None = None
    try:
        async with AsyncSessionLocal() as db:
            task_service = TaskService(db)
            clip = await task_service.clip_repo.get_clip_by_id(db, clip_id)
            if not clip or clip.get("task_id") != task_id:
                raise ValueError("Clip not found")

            input_path = await task_service.get_editor_source_path(task_id, clip_id)
            if not input_path.exists():
                raise FileNotFoundError("Clean editor source not found")

            width, height = await asyncio.to_thread(_probe_size, input_path)
            clip_duration = float(clip.get("duration") or 0)
            safe_start = max(0.0, min(float(trim_start), max(0.0, clip_duration - 0.1)))
            requested_end = float(trim_end) if float(trim_end) > 0 else clip_duration
            safe_end = max(safe_start + 0.1, min(requested_end, clip_duration))
            duration = safe_end - safe_start

            subtitles = custom_subtitles or []
            if not subtitles and caption_text.strip():
                subtitles = [{"start": safe_start, "end": safe_end, "text": caption_text}]

            output_path = editor_export_path(task_id, clip_id, output_format)
            output_dir = output_path.parent
            output_dir.mkdir(parents=True, exist_ok=True)
            ass_path = output_dir / f"editor_{job_id}.ass"
            await asyncio.to_thread(
                build_editor_ass, ass_path, subtitles,
                trim_start=safe_start, trim_end=safe_end, width=width, height=height,
                subtitle_x=subtitle_x, subtitle_y=subtitle_y, subtitle_size=subtitle_size,
                font_family=font_family, caption_template=caption_template,
            )
            await update_status("processing", 35)

            fonts_dir = ass_fonts_dir(font_family)
            if output_format == "captions":
                await asyncio.to_thread(
                    _render_transparent_captions, output_path, ass_path, duration,
                    width, height, fonts_dir,
                )
            else:
                output_format = "video"
                await asyncio.to_thread(
                    _render_video, input_path, output_path, ass_path, safe_start,
                    duration, fonts_dir, burn_subtitles,
                )

            await update_status("processing", 95)
            url = (
                f"/api/tasks/{task_id}/clips/{clip_id}/export/download"
                f"?format={output_format}"
            )
            await update_status("completed", 100, url=url)
            return {"status": "success", "output_path": str(output_path)}
    except Exception as exc:
        logger.error("Export failed for clip %s: %s", clip_id, exc, exc_info=True)
        await update_status("error", error=str(exc))
        raise
    finally:
        if ass_path:
            ass_path.unlink(missing_ok=True)
