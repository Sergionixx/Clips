import asyncio
import os
import sys
from pathlib import Path
from sqlalchemy import select

# Add src to python path so we can import modules
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from src.database import AsyncSessionLocal
from src.models import Task, Clip

async def main():
    async with AsyncSessionLocal() as db:
        print("Buscando clips completados...")
        
        # Get all clips that are completed
        stmt = select(Clip).where(Clip.status == "completed")
        result = await db.execute(stmt)
        clips = result.scalars().all()
        
        if not clips:
            print("No hay clips completados para resetear.")
            return
            
        print(f"Se encontraron {len(clips)} clips completados. Reseteando...")
        
        count = 0
        for clip in clips:
            # Eliminar archivo de video renderizado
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
            clip.status = "pending"
            count += 1
            
        await db.commit()
        print(f"\n¡Éxito! Se han reseteado {count} clips a estado 'pending'.")

if __name__ == "__main__":
    asyncio.run(main())
