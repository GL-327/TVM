import AppKit
import VLCKit

/// Small pictures of a film for the timeline, taken by a second, silent VLC.
/// One at a time: while one is being taken, only the newest wish is kept.
final class TVMMacStills: NSObject, VLCMediaThumbnailerDelegate {
    var duration: Double = 0
    private let url: URL
    private var working: (thumbnailer: VLCMediaThumbnailer, reply: (String?) -> Void)?
    private var waiting: (seconds: Double, reply: (String?) -> Void)?

    init(url: URL) { self.url = url }

    func take(at seconds: Double, reply: @escaping (String?) -> Void) {
        guard duration > 1 else { reply(nil); return }
        if working != nil {
            waiting?.reply(nil)
            waiting = (seconds, reply)
            return
        }
        let thumbnailer = VLCMediaThumbnailer(media: VLCMedia(url: url), andDelegate: self)
        thumbnailer.thumbnailWidth = 320
        thumbnailer.thumbnailHeight = 180
        thumbnailer.snapshotPosition = Float(min(0.999, max(0.0001, seconds / duration)))
        working = (thumbnailer, reply)
        thumbnailer.fetchThumbnail()
    }

    func stop() {
        waiting?.reply(nil); waiting = nil
        working?.reply(nil); working = nil
    }

    private func finish(_ picture: String?) {
        working?.reply(picture)
        working = nil
        if let next = waiting { waiting = nil; take(at: next.seconds, reply: next.reply) }
    }

    func mediaThumbnailerDidTimeOut(_ mediaThumbnailer: VLCMediaThumbnailer) {
        guard mediaThumbnailer === working?.thumbnailer else { return }
        finish(nil)
    }

    func mediaThumbnailer(_ mediaThumbnailer: VLCMediaThumbnailer, didFinishThumbnail thumbnail: CGImage) {
        guard mediaThumbnailer === working?.thumbnailer else { return }
        let data = NSBitmapImageRep(cgImage: thumbnail).representation(using: .jpeg, properties: [.compressionFactor: 0.75])
        finish(data.map { "data:image/jpeg;base64,\($0.base64EncodedString())" })
    }
}
