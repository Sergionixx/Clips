import asyncio
import os
from pathlib import Path
from src.database import get_db, init_db
from src.services.task_service import TaskService
from src.workers.job_queue import JobQueue
from sqlalchemy import text

async def bulk_import():
    await init_db()
    upload_dir = Path("/app/uploads/uploads")
    if not upload_dir.exists():
        print(f"Directory {upload_dir} not found")
        return
        
    mp4_files = list(upload_dir.glob("*.mp4"))
    print(f"Found {len(mp4_files)} mp4 files in {upload_dir}")
    
    # We assume user_id is the admin user id. Let's fetch one from DB.
    async for db in get_db():
        result = await db.execute(text("SELECT id FROM users LIMIT 1"))
        user = result.fetchone()
        if not user:
            print("No user found in DB!")
            return
        user_id = user.id
        
        ts = TaskService(db)
        
        # Get existing URLs
        result = await db.execute(text("SELECT s.url FROM sources s JOIN tasks t ON s.id = t.source_id"))
        existing_urls = {row.url for row in result.fetchall() if row.url}
        
        new_tasks = []
        for file in mp4_files:
            url = f"upload://{file.name}"
            if url in existing_urls:
                print(f"Skipping {file.name}, already imported.")
                continue
                
            print(f"Importing {file.name}...")
            task_id = await ts.create_task_with_source(
                user_id=user_id,
                url=url,
                title=file.name,
                processing_mode="fast"
            )
            new_tasks.append(task_id)
            print(f"Created task: {task_id}")
            
        print(f"Created {len(new_tasks)} new tasks.")
        
        # Enqueue queued tasks
        query = '''
            SELECT t.id, t.user_id, t.font_family, t.font_size, t.font_color, t.caption_template, t.processing_mode, 
                   s.url as source_url, s.type as source_type
            FROM tasks t
            JOIN sources s ON t.source_id = s.id
            WHERE t.status = 'queued'
        '''
        result = await db.execute(text(query))
        tasks = result.fetchall()
        
        enqueued_count = 0
        for task in tasks:
            print(f"Enqueueing {task.id}...")
            await JobQueue.enqueue_processing_job(
                "process_video_task",
                task.processing_mode or "fast",
                task.id,
                task.source_url,
                task.source_type,
                task.user_id,
                task.font_family or "THEBOLDFONT",
                task.font_size or 24,
                task.font_color or "#FFFFFF",
                task.caption_template or "default",
                False
            )
            enqueued_count += 1
            
        print(f"Enqueued {enqueued_count} tasks. Done.")
        break

if __name__ == '__main__':
    asyncio.run(bulk_import())
