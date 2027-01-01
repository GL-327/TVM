import Foundation

/// On the Mac the page itself draws the stats and the sleep timer over the
/// film, so the engine's own overlay (made for the iPhone) has nothing to show.
final class TVMNativeVideoOverlayView {
    var onToggleStats: (() -> Void)?
    var onResumeSleep: (() -> Void)?
    var onDismissSleep: (() -> Void)?
    func setStatsVisible(_ visible: Bool, sheetOpen: Bool) {}
    func setSheetOpen(_ open: Bool) {}
    func updateSleep(choice: String, remainingText: String?, expired: Bool, sheetOpen: Bool) {}
    func updateStatsRows(_ rows: [(String, String)]) {}
}
