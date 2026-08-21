import os
from pathlib import Path


EXPORT_ROOT = Path(os.getenv("EXPORT_DIR", "/app/clips/exports"))


def editor_export_path(task_id: str, clip_id: str, output_format: str) -> Path:
    extension = ".webm" if output_format == "captions" else ".mp4"
    safe_format = "captions" if output_format == "captions" else "video"
    return EXPORT_ROOT / task_id / clip_id / f"export_{safe_format}{extension}"
