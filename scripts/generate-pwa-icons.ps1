$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$generator = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

public static class PoruchIconGenerator {
    private static bool IsBackground(Color color) {
        return color.R >= 240 && color.G >= 240 && color.B >= 240;
    }

    public static Bitmap Create(string sourcePath, int outputSize) {
        using (var source = new Bitmap(sourcePath)) {
            // The supplied logo is 1448x1086 RGB PNG. This square crop is centered
            // on the people/pin mark in the header and contains no wordmark.
            const int cropX = 62, cropY = 298, cropSize = 478;
            if (cropX + cropSize > source.Width || cropY + cropSize > source.Height)
                throw new InvalidOperationException("Logo dimensions changed; recheck the mark crop before generating icons.");

            using (var crop = source.Clone(new Rectangle(cropX, cropY, cropSize, cropSize), PixelFormat.Format32bppArgb)) {
                var visited = new bool[cropSize * cropSize];
                var queue = new Queue<int>();
                Action<int> enqueueBackground = index => {
                    if (index < 0 || index >= visited.Length || visited[index]) return;
                    visited[index] = true;
                    int x = index % cropSize, y = index / cropSize;
                    if (IsBackground(crop.GetPixel(x, y))) queue.Enqueue(index);
                };

                for (int x = 0; x < cropSize; x++) {
                    enqueueBackground(x);
                    enqueueBackground((cropSize - 1) * cropSize + x);
                }
                for (int y = 0; y < cropSize; y++) {
                    enqueueBackground(y * cropSize);
                    enqueueBackground(y * cropSize + cropSize - 1);
                }

                while (queue.Count > 0) {
                    int index = queue.Dequeue();
                    int x = index % cropSize, y = index / cropSize;
                    crop.SetPixel(x, y, Color.FromArgb(15, 76, 76));
                    if (x > 0) enqueueBackground(index - 1);
                    if (x + 1 < cropSize) enqueueBackground(index + 1);
                    if (y > 0) enqueueBackground(index - cropSize);
                    if (y + 1 < cropSize) enqueueBackground(index + cropSize);
                }

                // The wordmark starts just beyond the symbol. Exclude its first
                // letter from this square crop while keeping the mark centered.
                for (int y = 0; y < cropSize; y++) {
                    for (int x = 0; x < cropSize; x++) {
                        if (cropX + x >= 480) crop.SetPixel(x, y, Color.FromArgb(15, 76, 76));
                    }
                }

                var output = new Bitmap(outputSize, outputSize, PixelFormat.Format32bppArgb);
                using (var graphics = Graphics.FromImage(output)) {
                    graphics.Clear(Color.FromArgb(15, 76, 76));
                    graphics.CompositingMode = CompositingMode.SourceCopy;
                    graphics.CompositingQuality = CompositingQuality.HighQuality;
                    graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    graphics.DrawImage(crop, new Rectangle(0, 0, outputSize, outputSize), new Rectangle(0, 0, cropSize, cropSize), GraphicsUnit.Pixel);
                }
                return output;
            }
        }
    }
}
'@

if (-not ('PoruchIconGenerator' -as [type])) { Add-Type -TypeDefinition $generator -ReferencedAssemblies System.Drawing }
$repo = Split-Path -Parent $PSScriptRoot
$source = Join-Path $repo 'public/poruch-logo.png'
$icons = Join-Path $repo 'public/icons'
$outputs = @(
    @{ Name = 'icon-192-v2.png'; Size = 192 },
    @{ Name = 'icon-512-v2.png'; Size = 512 },
    @{ Name = 'icon-512-maskable-v2.png'; Size = 512 },
    @{ Name = 'apple-touch-icon-v2.png'; Size = 180 },
    @{ Name = 'favicon-v2.png'; Size = 96 }
)

foreach ($entry in $outputs) {
    $bitmap = [PoruchIconGenerator]::Create($source, $entry.Size)
    try { $bitmap.Save((Join-Path $icons $entry.Name), [System.Drawing.Imaging.ImageFormat]::Png) }
    finally { $bitmap.Dispose() }
    Write-Output ("Generated {0} ({1}x{1}) from public/poruch-logo.png" -f $entry.Name, $entry.Size)
}
