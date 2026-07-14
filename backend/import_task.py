import asyncio
import sys
from src.database import get_db, init_db
from src.services.task_service import TaskService

async def add_task(filename, user_id):
    await init_db()
    async for db in get_db():
        ts = TaskService(db)
        task_id = await ts.create_task_with_source(
            user_id=user_id,
            url=f"upload://{filename}",
            title=filename,
            processing_mode="fast"
        )
        print(f"Task created successfully: {task_id}")
        break

if __name__ == '__main__':
    asyncio.run(add_task(sys.argv[1], sys.argv[2]))
