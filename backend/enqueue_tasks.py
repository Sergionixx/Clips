import asyncio
from src.database import get_db, init_db
from src.workers.job_queue import JobQueue
from sqlalchemy import text

async def main():
    await init_db()
    async for db in get_db():
        query = '''
            SELECT t.id, t.user_id, t.font_family, t.font_size, t.font_color, t.caption_template, t.processing_mode, 
                   s.url as source_url, s.type as source_type
            FROM tasks t
            JOIN sources s ON t.source_id = s.id
            WHERE t.status = 'queued'
        '''
        result = await db.execute(text(query))
        tasks = result.fetchall()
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
        break
    print("Done")

if __name__ == '__main__':
    asyncio.run(main())
