// CI: gives GitHub's Mac the largest screen it offers, up to 1920 across.
import CoreGraphics
let screen = CGMainDisplayID()
let modes = (CGDisplayCopyAllDisplayModes(screen, nil) as? [CGDisplayMode] ?? []).filter { $0.width <= 1920 }
if let best = modes.max(by: { $0.width * $0.height < $1.width * $1.height }) {
    var change: CGDisplayConfigRef?
    CGBeginDisplayConfiguration(&change)
    CGConfigureDisplayWithDisplayMode(change, screen, best, nil)
    print("screen \(best.width) x \(best.height):", CGCompleteDisplayConfiguration(change, .forSession) == .success)
}
