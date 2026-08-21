from __future__ import annotations

import argparse
import asyncio
import hashlib
import time
from pathlib import Path
from types import SimpleNamespace

from sqlalchemy import text

from .clip_cleanup import normalize_clip_cleanup_settings
from .database import AsyncSessionLocal, init_db
from .services.task_service import TaskService
from .workers.job_queue import JobQueue


VIDEO_EXTENSIONS = {".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v"}


def _file_fingerprint(path: Path) -> str:
    """Identify duplicate uploads without hashing an entire large video."""
    size = path.stat().st_size
    digest = hashlib.blake2b(digest_size=16)
    digest.update(str(size).encode("ascii"))
    with path.open("rb") as handle:
        digest.update(handle.read(1024 * 1024))
        if size > 1024 * 1024:
            handle.seek(max(0, size - 1024 * 1024))
            digest.update(handle.read(1024 * 1024))
    return digest.hexdigest()


async def _enqueue(task_id: str, url: str, user_id: str) -> None:
    await JobQueue.enqueue_processing_job(
        "process_video_task", "fast", task_id, url, "upload", user_id,
        "THEBOLDFONT", 24, "#FFFFFF", "default", "fast", "vertical", True,
        normalize_clip_cleanup_settings(False, 900, False, []),
        _job_id=f"process_{task_id}_{int(time.time() * 1000)}",
    )


async def import_folder(directory: Path, user_email: str, retry_errors: bool) -> None:
    await init_db()
    files = sorted(
        (path for path in directory.rglob("*") if path.suffix.lower() in VIDEO_EXTENSIONS),
        key=lambda path: (path.stat().st_size, path.name.lower()),
    )
    if not files:
        raise RuntimeError(f"No videos found in {directory}")

    async with AsyncSessionLocal() as db:
        result = await db.execute(
            text("SELECT id FROM users WHERE lower(email) = lower(:email)"),
            {"email": user_email},
        )
        user_id = result.scalar_one_or_none()
        if not user_id:
            raise RuntimeError(f"User not found: {user_email}")

        result = await db.execute(
            text(
                "SELECT t.id, s.url, t.status FROM sources s JOIN tasks t ON t.source_id = s.id "
                "WHERE t.user_id = :user_id"
            ),
            {"user_id": user_id},
        )
        existing = {row.url: row for row in result.fetchall()}
        existing_by_fingerprint = {}
        for row in existing.values():
            if not isinstance(row.url, str) or not row.url.startswith("upload://"):
                continue
            existing_path = directory / Path(row.url.removeprefix("upload://")).name
            if existing_path.exists():
                existing_by_fingerprint[_file_fingerprint(existing_path)] = row
        task_service = TaskService(db)
        created = 0
        retried = 0

        for path in files:
            url = f"upload://{path.name}"
            fingerprint = _file_fingerprint(path)
            previous = existing.get(url) or existing_by_fingerprint.get(fingerprint)
            if previous and retry_errors and previous.status == "error":
                await db.execute(
                    text("UPDATE tasks SET status='queued', progress=0, progress_message=NULL, error_code=NULL WHERE id=:task_id"),
                    {"task_id": previous.id},
                )
                await db.commit()
                await _enqueue(previous.id, previous.url, user_id)
                retried += 1
                print(f"REQUEUED {path.name} {previous.id}")
                continue
            if previous:
                print(f"SKIP {path.name}")
                continue

            task_id = await task_service.create_task_with_source(
                user_id=user_id,
                url=url,
                title=path.name,
                font_family="THEBOLDFONT",
                font_size=24,
                font_color="#FFFFFF",
                caption_template="default",
                processing_mode="fast",
            )
            await _enqueue(task_id, url, user_id)
            created_row = SimpleNamespace(id=task_id, url=url, status="queued")
            existing[url] = created_row
            existing_by_fingerprint[fingerprint] = created_row
            created += 1
            print(f"QUEUED {path.name} {task_id}")

        print(f"DONE created={created} retried={retried} discovered={len(files)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Queue a local video folder by size.")
    parser.add_argument("directory", type=Path)
    parser.add_argument("--user-email", required=True)
    parser.add_argument("--retry-errors", action="store_true")
    args = parser.parse_args()
    asyncio.run(import_folder(args.directory, args.user_email, args.retry_errors))


if __name__ == "__main__":
    main()
