from pathlib import Path
import json
import shutil
import subprocess

import pytest

from src.workers.export_video import _render_transparent_captions, build_editor_ass


def test_build_editor_ass_applies_trim_and_position(tmp_path: Path):
    output_path = tmp_path / "captions.ass"

    event_count = build_editor_ass(
        output_path,
        [
            {"start": 0.0, "end": 1.0, "text": "outside"},
            {"start": 2.0, "end": 4.5, "text": "hello world"},
            {"start": 5.0, "end": 8.0, "text": "last line"},
        ],
        trim_start=2.0,
        trim_end=6.0,
        width=1080,
        height=1920,
        subtitle_x=25,
        subtitle_y=75,
        subtitle_size=52,
        font_family="TikTokSans-Regular",
        caption_template="karaoke_resaltado_progresivo",
    )

    contents = output_path.read_text(encoding="utf-8")
    assert event_count == 2
    assert "outside" not in contents
    assert r"\pos(270,1440)" in contents
    assert "0:00:00.00,0:00:02.50" in contents
    assert "0:00:03.00,0:00:04.00" in contents


def test_build_editor_ass_uses_boxed_template(tmp_path: Path):
    output_path = tmp_path / "boxed.ass"

    build_editor_ass(
        output_path,
        [{"start": 0, "end": 1, "text": "boxed"}],
        trim_start=0,
        trim_end=1,
        width=720,
        height=1280,
        subtitle_x=50,
        subtitle_y=50,
        subtitle_size=48,
        font_family="TikTokSans-Regular",
        caption_template="maquina_escribir_color",
    )

    style_line = next(
        line for line in output_path.read_text(encoding="utf-8").splitlines()
        if line.startswith("Style: Editor")
    )
    assert ",3,2,1,5," in style_line


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is required")
def test_transparent_caption_export_has_alpha_channel(tmp_path: Path):
    ass_path = tmp_path / "captions.ass"
    output_path = tmp_path / "captions.webm"
    build_editor_ass(
        ass_path,
        [{"start": 0, "end": 0.5, "text": "alpha"}],
        trim_start=0,
        trim_end=0.5,
        width=320,
        height=180,
        subtitle_x=50,
        subtitle_y=50,
        subtitle_size=28,
        font_family="Arial",
        caption_template="default",
    )

    _render_transparent_captions(output_path, ass_path, 0.5, 320, 180, None)

    result = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream_tags=alpha_mode", "-of", "json",
            str(output_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    metadata = json.loads(result.stdout)
    assert output_path.stat().st_size > 0
    assert metadata["streams"][0]["tags"]["ALPHA_MODE"] == "1"

    alpha = subprocess.run(
        [
            "ffmpeg", "-v", "error", "-c:v", "libvpx-vp9", "-i", str(output_path),
            "-vf", "alphaextract", "-frames:v", "1", "-f", "rawvideo", "-",
        ],
        capture_output=True,
        check=True,
    ).stdout
    assert min(alpha) == 0
    assert max(alpha) == 255
