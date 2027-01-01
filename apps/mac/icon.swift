// The Mac's own icon shape from the shared artwork: swift icon.swift <tvm-icon.png> <out.iconset>
import AppKit

let arguments = CommandLine.arguments
let art = NSImage(contentsOfFile: arguments[1])!
let folder = URL(fileURLWithPath: arguments[2], isDirectory: true)
try! FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
for (points, scale) in [(16, 1), (16, 2), (32, 1), (32, 2), (128, 1), (128, 2), (256, 1), (256, 2), (512, 1), (512, 2)] {
    let pixels = points * scale
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8, samplesPerPixel: 4,
                                  hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    NSGraphicsContext.current!.imageInterpolation = .high
    let unit = CGFloat(pixels) / 1024
    let square = NSRect(x: 100 * unit, y: 100 * unit, width: 824 * unit, height: 824 * unit)
    NSBezierPath(roundedRect: square, xRadius: 185 * unit, yRadius: 185 * unit).addClip()
    art.draw(in: square)
    NSGraphicsContext.current!.flushGraphics()
    let name = "icon_\(points)x\(points)\(scale == 2 ? "@2x" : "").png"
    try! bitmap.representation(using: .png, properties: [:])!.write(to: folder.appendingPathComponent(name))
}
