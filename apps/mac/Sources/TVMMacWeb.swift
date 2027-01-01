import AppKit
import MediaPlayer
import WebKit

/// The page over the film: VLC draws underneath, and the page (see-through
/// while something plays) keeps its own controls on top, as on the iPhone.
final class TVMMacWebHost: NSView, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply {
    let origin: URL
    let webView: WKWebView
    var onPageReady: (() -> Void)?
    var onFailure: ((String) -> Void)?
    private let picture = NSView()
    private let downloads: TVMMacDownloads
    private var engine: TVMVideoEngine?
    private var playing: (title: String, live: Bool)?
    private var stills: TVMMacStills?
    private var awake: NSObjectProtocol?
    private var lastOpened: (url: URL, at: Date)?
    private var ready = false

    var isPlaying: Bool { engine != nil }

    init(origin: URL) {
        self.origin = origin
        downloads = TVMMacDownloads(origin: origin)
        let configuration = WKWebViewConfiguration()
        configuration.applicationNameForUserAgent = "Version/18.0 Safari/605.1.15 TVM-Mac"
        configuration.mediaTypesRequiringUserActionForPlayback = []
        // Full screen is the window's (tvm-mac.js), so the film stays under the page.
        configuration.preferences.setValue(false, forKey: "fullScreenEnabled")
        for (name, kind) in [("tvm-mac", "js")] {
            guard let url = Bundle.main.url(forResource: name, withExtension: kind),
                  let text = try? String(contentsOf: url, encoding: .utf8) else { continue }
            configuration.userContentController.addUserScript(WKUserScript(source: text, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init(frame: .zero)
        configuration.userContentController.add(self, name: "tvmPlayer")
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "tvmMac")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsMagnification = false
        webView.allowsBackForwardNavigationGestures = false
        // See-through where the page is, and awake when another window covers it.
        for key in ["drawsBackground", "windowOcclusionDetectionEnabled"] {
            let setter = NSSelectorFromString("_set\(key.prefix(1).uppercased())\(key.dropFirst()):")
            if webView.responds(to: setter) { webView.setValue(false, forKey: key) }
        }
        wantsLayer = true
        layer?.backgroundColor = TVMMacApp.background.cgColor
        picture.wantsLayer = true
        picture.layer?.backgroundColor = NSColor.black.cgColor
        picture.isHidden = true
        for view in [picture, webView] {
            view.frame = bounds
            view.autoresizingMask = [.width, .height]
            addSubview(view)
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func load() { webView.load(URLRequest(url: origin)) }
    func reload() { endFilm(); webView.load(URLRequest(url: origin)) }

    func close() {
        endFilm()
        webView.stopLoading()
        webView.configuration.userContentController.removeAllScriptMessageHandlers()
        webView.navigationDelegate = nil
        webView.uiDelegate = nil
    }

    // MARK: To the page

    func run(_ script: String) { webView.evaluateJavaScript(script, completionHandler: nil) }
    func back() { run("window.dispatchEvent(new Event('tvm:navigate-back'));") }
    func media(_ intent: String) { run("window.dispatchEvent(new CustomEvent('tvm:media-intent',{detail:\(Self.quoted(intent))}));") }
    /// Settings, Search or a refresh, as the page does them (MacShell.tsx).
    func open(_ what: String) { run("window.dispatchEvent(new CustomEvent('tvm:mac-open',{detail:\(Self.quoted(what))}));") }
    func notch(at point: NSPoint, up: Bool) { run("window.__tvmMac&&window.__tvmMac.notch(\(Int(point.x)),\(Int(point.y)),\(up ? 1 : -1));") }
    func seek(to seconds: Double) { engine?.command("seek", data: ["seconds": seconds]) }
    func fullScreenChanged(_ on: Bool) { run("window.__tvmMac&&window.__tvmMac.fullscreen(\(on));") }

    static func quoted(_ text: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [text]), let json = String(data: data, encoding: .utf8) else { return "\"\"" }
        return String(json.dropFirst().dropLast())
    }

    // MARK: The film

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "tvmPlayer", trusted(message), let data = message.body as? [String: Any],
              let id = data["id"] as? String, let command = data["command"] as? String else { return }
        guard command == "open" else {
            if engine?.sessionID == id { engine?.command(command, data: data) }
            return
        }
        guard let raw = data["url"] as? String, let url = URL(string: raw),
              ["http", "https"].contains(url.scheme?.lowercased() ?? ""), url.host != nil else {
            publish(["id": id, "command": "error", "message": "Could not open the player. Go back and try again."])
            return
        }
        endFilm()
        let start = data["startAt"] as? Double ?? 0
        let live = data["live"] as? Bool ?? false
        let next = TVMVideoEngine(id: id, url: url, startAt: start.isFinite ? max(0, start) : 0, live: live,
                                  initialVolume: data["initialVolume"] as? Double ?? 1,
                                  initialMuted: data["initialMuted"] as? Bool ?? false,
                                  audioLanguage: data["audioLanguage"] as? String ?? "eng",
                                  subtitleStyle: data["subtitleStyle"] as? [String: Any] ?? [:])
        next.onEvent = { [weak self] in self?.heard($0) }
        next.onFinish = { [weak self, weak next] in
            guard let self, let next, self.engine === next else { return }
            self.clearFilm()
        }
        engine = next
        playing = (data["title"] as? String ?? "TVM", live)
        stills = live ? nil : TVMMacStills(url: url)
        next.view.frame = picture.bounds
        next.view.autoresizingMask = [.width, .height]
        picture.addSubview(next.view)
        picture.isHidden = false
        next.start()
        // Only a playlist has them; asking a plain broadcast would take a second connection from the viewer's provider.
        if live, data["playlist"] as? Bool == true { listQualities(of: url, for: id) }
    }

    private func heard(_ event: [String: Any]) {
        publish(event)
        guard event["command"] as? String == "state", let playing else { return }
        let paused = event["paused"] as? Bool ?? true
        // The screen stays on while a film runs, and may sleep while it is paused.
        if !paused, awake == nil {
            awake = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleDisplaySleepDisabled], reason: "TVM is playing")
        } else if paused { rest() }
        let centre = MPNowPlayingInfoCenter.default()
        stills?.duration = event["duration"] as? Double ?? 0
        centre.nowPlayingInfo = [
            MPMediaItemPropertyTitle: playing.title,
            MPNowPlayingInfoPropertyIsLiveStream: playing.live,
            MPMediaItemPropertyPlaybackDuration: event["duration"] as? Double ?? 0,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: event["position"] as? Double ?? 0,
            MPNowPlayingInfoPropertyPlaybackRate: paused ? 0.0 : 1.0,
        ]
        centre.playbackState = paused ? .paused : .playing
    }

    /// The heights a channel's playlist offers, for the page's Quality menu.
    private func listQualities(of url: URL, for id: String) {
        Task { @MainActor [weak self] in
            let request = URLRequest(url: url, timeoutInterval: 10)
            guard let (bytes, _) = try? await URLSession.shared.bytes(for: request) else { return }
            var lines: [String] = []
            do {
                for try await line in bytes.lines {
                    // Anything but a playlist (a plain broadcast never ends) is left at its first line.
                    if lines.isEmpty, !line.hasPrefix("#EXTM3U") { return }
                    lines.append(line)
                    if lines.count > 400 { break }
                }
            } catch { return }
            let heights = lines.filter { $0.hasPrefix("#EXT-X-STREAM-INF") }.compactMap { line -> Int? in
                guard let size = line.range(of: #"RESOLUTION=\d+x\d+"#, options: .regularExpression) else { return nil }
                return Int(line[size].split(separator: "x").last ?? "")
            }
            guard let self, self.engine?.sessionID == id, !heights.isEmpty else { return }
            self.publish(["id": id, "command": "qualities", "heights": Array(Set(heights)).sorted(by: >)])
        }
    }

    private func rest() {
        if let awake { ProcessInfo.processInfo.endActivity(awake) }
        awake = nil
    }

    private func endFilm() {
        guard let engine else { return }
        engine.onFinish = nil
        engine.shutdown()
        clearFilm()
    }

    private func clearFilm() {
        engine = nil
        playing = nil
        stills?.stop()
        stills = nil
        picture.subviews.forEach { $0.removeFromSuperview() }
        picture.isHidden = true
        rest()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        MPNowPlayingInfoCenter.default().playbackState = .stopped
    }

    private func publish(_ data: [String: Any]) {
        guard let json = try? JSONSerialization.data(withJSONObject: data), let text = String(data: json, encoding: .utf8) else { return }
        run("window.dispatchEvent(new CustomEvent('tvm:native-player',{detail:\(text)}));")
    }

    // MARK: The rest of the bridge (tvm-mac.js)

    private func trusted(_ message: WKScriptMessage) -> Bool {
        message.frameInfo.isMainFrame && message.frameInfo.request.url.map(isOurs) == true
    }

    private func isOurs(_ url: URL) -> Bool { url.scheme == origin.scheme && url.host == origin.host && url.port == origin.port }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard trusted(message), let data = message.body as? [String: Any], let command = data["command"] as? String else {
            replyHandler(nil, "refused"); return
        }
        switch command {
        case "fullscreen":
            let on = data["on"] as? Bool ?? false
            if let window, window.styleMask.contains(.fullScreen) != on { window.toggleFullScreen(nil) }
            replyHandler(true, nil)
        case "still":
            guard let stills, engine?.sessionID == data["id"] as? String, let seconds = data["seconds"] as? Double else { replyHandler(nil, nil); return }
            stills.take(at: seconds) { replyHandler($0, nil) }
        case "quit":
            replyHandler(true, nil)
            NSApp.terminate(nil)
        case "downloads":
            downloads.handle(data, window: window) { replyHandler($0, nil) }
        default: replyHandler(nil, "unknown")
        }
    }

    // MARK: Where the page may go

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if isOurs(url) || url.absoluteString == "about:blank" || action.targetFrame?.isMainFrame == false { decisionHandler(.allow); return }
        openOutside(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        // A new window (a streaming service, the donation page) opens in the viewer's browser, as on Windows.
        if let url = action.request.url { openOutside(url) }
        return nil
    }

    private func openOutside(_ url: URL) {
        guard ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? "") else { return }
        if let last = lastOpened, last.url == url, Date().timeIntervalSince(last.at) < 1 { return }
        lastOpened = (url, Date())
        NSWorkspace.shared.open(url)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        fullScreenChanged(window?.styleMask.contains(.fullScreen) == true)
        guard !ready else { return }
        ready = true
        onPageReady?()
        TVMMacTour.start(self)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard (error as NSError).code != NSURLErrorCancelled, !ready else { return }
        onFailure?("TVM could not open its first page. Choose Retry.")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { reload() }

    // MARK: The page's own questions

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.runModal()
        completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        completionHandler(panel.runModal() == .OK ? panel.urls : nil)
    }
}
