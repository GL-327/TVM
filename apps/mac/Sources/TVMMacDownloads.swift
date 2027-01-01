import AppKit

/// What TVMDownloads (shared with the iPhone) keeps its list in.
final class TVMStore {
    private let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("TVM", isDirectory: true)
    func readJSON(_ name: String) -> Any? {
        (try? Data(contentsOf: folder.appendingPathComponent(name))).flatMap { try? JSONSerialization.jsonObject(with: $0) }
    }
    func writeJSON(_ name: String, _ value: Any) {
        guard let data = try? JSONSerialization.data(withJSONObject: value) else { return }
        try? data.write(to: folder.appendingPathComponent(name), options: .atomic)
    }
}

/// Films and episodes saved into a folder the viewer picks. Core finds the
/// file (as for the Windows app); the iPhone's queue fetches it.
final class TVMMacDownloads {
    private static let folderKey = "downloadFolder"
    private let origin: URL
    private let store = TVMStore()
    private var queue: TVMDownloads?
    private var headers: [String: String] = [:]

    init(origin: URL) {
        self.origin = origin
        if let path = UserDefaults.standard.string(forKey: Self.folderKey), FileManager.default.fileExists(atPath: path) {
            use(URL(fileURLWithPath: path, isDirectory: true))
        }
    }

    private func use(_ folder: URL) {
        TVMDownloads.folderName = folder.path
        queue = TVMDownloads(store: store, folder: folder) { [weak self] id, language, height in
            await self?.resolve(id, language, height) ?? .failure(Self.problem("Downloads stopped."))
        }
    }

    private static func problem(_ text: String) -> NSError { NSError(domain: "TVMDownloads", code: 1, userInfo: [NSLocalizedDescriptionKey: text]) }

    private func resolve(_ id: String, _ language: String, _ height: Int) async -> Result<(url: String, filename: String), Error> {
        var request = URLRequest(url: origin.appendingPathComponent("api/downloads/resolve"), timeoutInterval: 60)
        request.httpMethod = "POST"
        for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["id": id, "preferences": ["language": language, "maxHeight": height]])
        guard let (data, _) = try? await URLSession.shared.data(for: request),
              let body = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return .failure(Self.problem("TVM could not look for this file. Try again.")) }
        guard let url = body["url"] as? String, let name = body["filename"] as? String else {
            return .failure(Self.problem(body["error"] as? String ?? "No downloadable file was found."))
        }
        return .success((url, name))
    }

    /// The page's /api/downloads calls, sent here by tvm-mac.js. Answers {status, body}.
    func handle(_ data: [String: Any], window: NSWindow?, reply: @escaping ([String: Any]) -> Void) {
        let path = data["path"] as? String ?? ""
        let method = data["method"] as? String ?? "GET"
        let body = data["body"] as? [String: Any] ?? [:]
        func ok(_ value: [String: Any]) { reply(["status": 200, "body": value]) }
        func refuse(_ text: String) { reply(["status": 409, "body": ["error": text]]) }
        if let sent = data["headers"] as? [String: String] {
            headers = sent.filter { ["authorization", "x-tvm-profile", "x-tvm-account"].contains($0.key.lowercased()) }
        }
        switch (method, path) {
        case ("GET", "/api/downloads/folder"):
            ok(["name": queue.map { $0.folder.path as Any } ?? NSNull()])
        case ("POST", "/api/downloads/folder"):
            let busy = (queue?.list()["jobs"] as? [[String: Any]] ?? []).contains { TVMDownloads.active.contains($0["state"] as? String ?? "") }
            if busy { refuse("Wait for the downloads to finish before you change the folder."); return }
            let panel = NSOpenPanel()
            panel.canChooseFiles = false
            panel.canChooseDirectories = true
            panel.canCreateDirectories = true
            panel.prompt = "Save here"
            panel.message = "Choose where TVM saves films and episodes."
            let finish: (NSApplication.ModalResponse) -> Void = { [weak self] response in
                guard response == .OK, let folder = panel.url else { ok(["cancelled": true]); return }
                UserDefaults.standard.set(folder.path, forKey: Self.folderKey)
                self?.use(folder)
                ok(["name": folder.path])
            }
            if let window { panel.beginSheetModal(for: window, completionHandler: finish) } else { finish(panel.runModal()) }
        case ("GET", "/api/downloads"):
            ok(queue?.list() ?? ["jobs": [Any]()])
        case ("POST", "/api/downloads"):
            guard let queue else { refuse("Choose a download folder first."); return }
            let preferences = body["preferences"] as? [String: Any] ?? [:]
            let items = (body["items"] as? [[String: Any]] ?? []).compactMap { item -> (id: String, title: String)? in
                guard let id = item["id"] as? String else { return nil }
                return (id, item["title"] as? String ?? "TVM video")
            }
            do { ok(try queue.enqueue(items, language: preferences["language"] as? String ?? "en", maxHeight: preferences["maxHeight"] as? Int ?? 1080)) }
            catch { refuse(error.localizedDescription) }
        case ("POST", _) where path.hasSuffix("/show"):
            let id = String(path.dropFirst("/api/downloads/".count).dropLast("/show".count))
            let job = (queue?.list()["jobs"] as? [[String: Any]] ?? []).first { $0["id"] as? String == id }
            guard let file = job?["path"] as? String, FileManager.default.fileExists(atPath: file) else { refuse("That file isn't there any more."); return }
            NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: file)])
            ok(["ok": true])
        default:
            guard method == "POST", path.hasPrefix("/api/downloads/"), path.hasSuffix("/cancel") else { reply(["status": 404, "body": ["error": "not_found"]]); return }
            queue?.cancel(String(path.dropFirst("/api/downloads/".count).dropLast("/cancel".count)))
            ok(["ok": true])
        }
    }
}
