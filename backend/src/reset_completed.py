import asyncio
import os
import sys
from pathlib import Path
from sqlalchemy import select

# Add src to python path so we can import modules
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from src.database import AsyncSessionLocal
from src.models import Task, GeneratedClip
from sqlalchemy.orm import selectinload

async def main():
    async with AsyncSessionLocal() as db:
        print("Buscando tareas completadas...")
        
        # Get all tasks that are completed, loading their clips
        stmt = select(Task).options(selectinload(Task.generated_clips)).where(Task.status == "completed")
        result = await db.execute(stmt)
        tasks = result.scalars().all()
        
        if not tasks:
            print("No hay tareas completadas para resetear.")
            return
            
        print(f"Se encontraron {len(tasks)} tareas completadas.")
        
        # Keep the first 2 tasks for testing
        tasks_to_reset = tasks[2:]
        tasks_kept = tasks[:2]
        
        print(f"Dejando {len(tasks_kept)} tareas para pruebas.")
        print(f"Reseteando las otras {len(tasks_to_reset)} tareas...")
        
        count = 0
        for task in tasks_to_reset:
            # Eliminar archivos de video renderizados de sus clips
            for clip in task.generated_clips:
                if clip.file_path:
                    try:
                        file_path = Path(clip.file_path)
                        if file_path.exists():
                            file_path.unlink()
                            print(f"Eliminado: {file_path.name}")
                        
                        # Eliminar export_*.mp4 si existe
                        export_path = file_path.parent / f"{file_path.stem}_export.mp4"
                        if export_path.exists():
                            export_path.unlink()
                            print(f"Eliminado: {export_path.name}")
                            
                    except Exception as e:
                        print(f"Error eliminando archivo {clip.file_path}: {e}")
            
            # Cambiar estado a pending
            task.status = "pending"
            count += 1
            
        await db.commit()
        print(f"\n¡Éxito! Se han reseteado {count} tareas a estado 'pending'.")

if __name__ == "__main__":
    asyncio.run(main())
