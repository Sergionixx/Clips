$TARGET_DIRS = @(
    "G:\Mi unidad\memoria clips\PS5\CREATE\Video Clips\SpeedRunners",
    "G:\Mi unidad\memoria clips\PS5\CREATE\Video Clips\Splitgate",
    "G:\Mi unidad\memoria clips\PS5\CREATE\Video Clips\Human Fall Flat"
)
$BACKEND_URL = "http://localhost:8000"
$USER_ID = "KGxGFEfDJanzz1wAnH7o3Pie2cSOQgY0"
$LOG_FILE = "C:\Users\sergi\.gemini\antigravity\scratch\supoclip\processed_videos.txt"

# Ensure the log file exists
if (-not (Test-Path $LOG_FILE)) {
    New-Item -Path $LOG_FILE -ItemType File -Force | Out-Null
}

$processed = Get-Content $LOG_FILE
if ($null -eq $processed) { $processed = @() }

$files = @()
foreach ($dir in $TARGET_DIRS) {
    if (Test-Path $dir) {
        $files += Get-ChildItem -Path $dir -Recurse -Include *.mp4,*.webm
    }
}

if ($files.Count -eq 0) { 
    Write-Host "No files found in target directories"
    exit 
}

Write-Host "Found $($files.Count) videos in total."

foreach ($file in $files) {
    if ($processed -contains $file.FullName) {
        Write-Host "Saltando video ya procesado: $($file.Name)"
        continue
    }

    Write-Host "Subiendo $($file.Name)..."
    
    # Upload video
    $uploadJson = curl.exe -s -F "video=@$($file.FullName)" -H "x-supoclip-user-id: $USER_ID" "$BACKEND_URL/upload"
    $uploadObj = $uploadJson | ConvertFrom-Json
    
    if (-not $uploadObj.video_path) {
        Write-Host "Fallo al subir $($file.Name): $uploadJson"
        continue
    }
    
    $videoPath = $uploadObj.video_path
    Write-Host "Subido a $videoPath. Encolando tarea..."
    
    # Create the task
    $payloadObj = @{
        source = @{ 
            url = $videoPath
            title = $file.Name
        }
        font_options = @{ font_family = "THEBOLDFONT"; font_size = 24; font_color = "#FFFFFF" }
        add_subtitles = $true
    }
    $payloadJson = $payloadObj | ConvertTo-Json -Depth 5
    
    try {
        $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($payloadJson)
        $taskJson = Invoke-RestMethod -Uri "$BACKEND_URL/tasks/" -Method Post -Headers @{"Content-Type"="application/json; charset=utf-8"; "x-supoclip-user-id"=$USER_ID} -Body $bodyBytes
        Write-Host "Tarea encolada con éxito: $($file.Name)."
        
        # Log as processed
        Add-Content -Path $LOG_FILE -Value $file.FullName
        $processed += $file.FullName
    } catch {
        Write-Host "Fallo al encolar tarea para $($file.Name): $_"
    }
    Write-Host "-------------------------------------------"
}

Write-Host "¡Escaneo de la carpeta completado!"
