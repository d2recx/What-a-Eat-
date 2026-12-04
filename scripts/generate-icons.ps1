# Генерация PNG-иконок для PWA (Windows, System.Drawing).
# Запуск: powershell -ExecutionPolicy Bypass -File .\scripts\generate-icons.ps1

param(
  [string]$OutDir = (Join-Path $PSScriptRoot '..\icons')
)

Add-Type -AssemblyName System.Drawing

$OutDir = [System.IO.Path]::GetFullPath($OutDir)
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function New-RoundedPath {
  param(
    [float]$X,
    [float]$Y,
    [float]$W,
    [float]$H,
    [float]$R
  )

  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $R * 2

  $path.AddArc($X, $Y, $d, $d, 180, 90)
  $path.AddArc($X + $W - $d, $Y, $d, $d, 270, 90)
  $path.AddArc($X + $W - $d, $Y + $H - $d, $d, $d, 0, 90)
  $path.AddArc($X, $Y + $H - $d, $d, $d, 90, 90)
  $path.CloseFigure()

  return $path
}

function New-AppIcon {
  param(
    [int]$Size,
    [bool]$FullBleed,
    [string]$FileName
  )

  $scale = $Size / 512.0
  $bitmap = New-Object -TypeName System.Drawing.Bitmap -ArgumentList @($Size, $Size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $rect = [System.Drawing.RectangleF]::new(0, 0, [float]$Size, [float]$Size)
  $background = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.Color]::FromArgb(58, 110, 95),
    [System.Drawing.Color]::FromArgb(31, 68, 57),
    45.0
  )

  if ($FullBleed) {
    $graphics.FillRectangle($background, $rect)
  }
  else {
    $path = New-RoundedPath -X 0 -Y 0 -W $Size -H $Size -R (112 * $scale)
    $graphics.FillPath($background, $path)
    $path.Dispose()
  }
  $background.Dispose()

  $plateBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 248, 236))
  $graphics.FillEllipse($plateBrush, 124 * $scale, 124 * $scale, 264 * $scale, 264 * $scale)
  $plateBrush.Dispose()

  $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(234, 220, 199), (6 * $scale))
  $graphics.DrawEllipse($ringPen, 156 * $scale, 156 * $scale, 200 * $scale, 200 * $scale)
  $ringPen.Dispose()

  $yolkBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(224, 100, 58))
  $graphics.FillEllipse($yolkBrush, 210 * $scale, 210 * $scale, 92 * $scale, 92 * $scale)
  $yolkBrush.Dispose()

  $highlightBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(247, 160, 125))
  $graphics.FillEllipse($highlightBrush, 232 * $scale, 226 * $scale, 28 * $scale, 18 * $scale)
  $highlightBrush.Dispose()

  $utensilPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 248, 236), (14 * $scale))
  $utensilPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $utensilPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $utensilPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round

  $graphics.DrawLine($utensilPen, 68 * $scale, 150 * $scale, 68 * $scale, 230 * $scale)
  $graphics.DrawLine($utensilPen, 80 * $scale, 150 * $scale, 80 * $scale, 235 * $scale)
  $graphics.DrawLine($utensilPen, 92 * $scale, 150 * $scale, 92 * $scale, 230 * $scale)
  $graphics.DrawLine($utensilPen, 68 * $scale, 228 * $scale, 92 * $scale, 228 * $scale)
  $graphics.DrawLine($utensilPen, 80 * $scale, 228 * $scale, 80 * $scale, 390 * $scale)
  $graphics.DrawLine($utensilPen, 432 * $scale, 200 * $scale, 432 * $scale, 390 * $scale)

  $spoonBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 248, 236))
  $graphics.FillEllipse($spoonBrush, 414 * $scale, 150 * $scale, 36 * $scale, 52 * $scale)
  $spoonBrush.Dispose()

  $utensilPen.Dispose()
  $graphics.Dispose()

  $path = Join-Path $OutDir $FileName
  $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()

  Write-Host "Создано: $path"
}

New-AppIcon -Size 192 -FullBleed $false -FileName 'icon-192.png'
New-AppIcon -Size 512 -FullBleed $false -FileName 'icon-512.png'
New-AppIcon -Size 512 -FullBleed $true -FileName 'maskable-512.png'
New-AppIcon -Size 180 -FullBleed $true -FileName 'apple-touch-icon.png'
