// Draws the app icons. Run from the project folder: swift tools/make-icons.swift
import AppKit

func icon(_ size: Int, _ path: String) {
    let s = CGFloat(size)
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8,
        samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    NSColor(srgbRed: 0.055, green: 0.36, blue: 0.31, alpha: 1).setFill()
    NSRect(x: 0, y: 0, width: s, height: s).fill()
    let text = NSAttributedString(string: "75", attributes: [
        .font: NSFont.systemFont(ofSize: s * 0.46, weight: .heavy), .foregroundColor: NSColor.white, .kern: -s * 0.015])
    let t = text.size()
    text.draw(at: NSPoint(x: (s - t.width) / 2, y: s * 0.54 - t.height / 2))
    let bar = NSBezierPath(roundedRect: NSRect(x: s * 0.27, y: s * 0.24, width: s * 0.46, height: s * 0.05), xRadius: s * 0.025, yRadius: s * 0.025)
    NSColor(srgbRed: 0.49, green: 0.89, blue: 0.76, alpha: 1).setFill()
    bar.fill()
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}
icon(180, "icons/apple-touch-icon.png")
icon(192, "icons/icon-192.png")
icon(512, "icons/icon-512.png")
