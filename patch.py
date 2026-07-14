# -*- coding: utf-8 -*-
import sys

file_path = r'C:\Users\sergi\.gemini\antigravity\scratch\supoclip\frontend\src\app\tasks\[id]\page.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Insert getTaskErrorDetails
insert_str = """  const getTaskErrorDetails = () => {
    const message = (task?.progress_message || error || "").trim();
    const code = task?.error_code || "";

    if (code === "quota_error" || /insufficient_quota|rate limit/i.test(message)) {
      return {
        title: "Se acabó la cuota",
        body: "La tarea se detuvo porque la API no tenía cuota disponible. Hay que cambiar la llave o esperar a que haya crédito.",
      };
    }
    if (code === "transcription_error" || /transcript|transcription/i.test(message)) {
      return {
        title: "Falló la transcripción",
        body: message || "La tarea se detuvo durante la transcripción del audio.",
      };
    }
    if (code === "download_error" || /download|youtube/i.test(message)) {
      return {
        title: "Falló la descarga",
        body: message || "La tarea se detuvo al bajar el video de origen.",
      };
    }
    if (code === "analysis_error" || /analysis/i.test(message)) {
      return {
        title: "Falló el análisis",
        body: message || "La tarea se detuvo al analizar el contenido.",
      };
    }
    return {
      title: "Error de procesamiento",
      body: message || "Ocurrió un error inesperado al procesar el video.",
    };
  };

  const getSourceFileName = () => {"""
content = content.replace('  const getSourceFileName = () => {', insert_str)

# 2. Update error UI
old_ui = """              <p className="text-gray-600 mb-4">There was an error processing your video. Please try again.</p>
              <Link href="/">"""

new_ui = """              <div className="mb-4 space-y-2">
                <p className="text-muted-foreground">There was an error processing your video.</p>
                <Alert className="border-red-200 bg-red-50 text-red-900 text-left">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    <div className="font-medium">{getTaskErrorDetails().title}</div>
                    <div className="text-sm text-red-800">{getTaskErrorDetails().body}</div>
                  </AlertDescription>
                </Alert>
                {task?.source_url && (
                  <div className="mt-4 p-3 bg-muted rounded-md border border-border/50 text-sm text-left flex justify-between items-center">
                    <div>
                      <span className="text-muted-foreground mr-2">Video original:</span>
                      {task.source_url.startsWith("http") ? (
                        <a href={task.source_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline font-medium break-all">
                          {task.source_url}
                        </a>
                      ) : (
                        <a href={`/api/uploads/${getSourceFileName()}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline font-medium break-all">
                          {getSourceFileName()}
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <Link href="/">"""

content = content.replace(old_ui, new_ui)

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(content)
