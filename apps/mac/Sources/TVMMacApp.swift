import AppKit
import MediaPlayer

/// TVM's window on a Mac: the shared screens for a computer, Core behind them
/// (TVMMacCore) and the films drawn by VLC underneath (TVMVideoEngine).
final class TVMMacApp: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuItemValidation {
    private let core = TVMMacCore()
    private var window: NSWindow!
    private var host: TVMMacWebHost?
    private var notice: NSView?
    private var monitor: Any?
    private var wheel: Any?

    static let background = NSColor(srgbRed: 5 / 255, green: 11 / 255, blue: 20 / 255, alpha: 1)

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        NSWindow.allowsAutomaticWindowTabbing = false
        buildMenu()
        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1440, height: 860)
        let size = NSSize(width: min(1440, screen.width * 0.9), height: min(900, screen.height * 0.9))
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "TVM"
        window.titlebarAppearsTransparent = true
        window.backgroundColor = Self.background
        window.minSize = NSSize(width: 480, height: 400)
        window.collectionBehavior = [.fullScreenPrimary]
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("TVM")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        // The extra buttons of a mouse, and the three-finger swipe, go back as they do in a browser.
        monitor = NSEvent.addLocalMonitorForEvents(matching: [.otherMouseUp, .swipe]) { [weak self] event in
            if event.type == .swipe ? event.deltaX > 0 : event.buttonNumber == 3 { self?.goBack(nil); return nil }
            return event
        }
        // A mouse's wheel turns the sound over a film, one step for each notch however slowly it is turned.
        wheel = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { [weak self] event in
            guard !event.hasPreciseScrollingDeltas, event.scrollingDeltaY != 0, let host = self?.host, host.isPlaying,
                  event.window === self?.window else { return event }
            host.notch(at: host.webView.convert(event.locationInWindow, from: nil), up: event.scrollingDeltaY > 0)
            return nil
        }
        connectMediaKeys()
        open()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        host?.close()
        core.stop()
    }

    private func open() {
        show(message: nil)
        Task { @MainActor in
            do {
                try await core.start()
                let host = TVMMacWebHost(origin: core.origin)
                self.host = host
                host.onPageReady = { [weak self] in self?.notice?.removeFromSuperview(); self?.notice = nil }
                host.onFailure = { [weak self] in self?.show(message: $0) }
                host.frame = window.contentView!.bounds
                host.autoresizingMask = [.width, .height]
                window.contentView!.addSubview(host, positioned: .below, relativeTo: notice)
                window.makeFirstResponder(host.webView)
                host.load()
            } catch {
                show(message: error.localizedDescription)
            }
        }
    }

    /// The plain screen before the page is up: a spinner, or what went wrong and a way on.
    private func show(message: String?) {
        notice?.removeFromSuperview()
        let cover = NSView(frame: window.contentView!.bounds)
        cover.autoresizingMask = [.width, .height]
        cover.wantsLayer = true
        cover.layer?.backgroundColor = Self.background.cgColor
        let stack = NSStackView()
        stack.orientation = .vertical
        stack.spacing = 18
        stack.translatesAutoresizingMaskIntoConstraints = false
        if let message {
            let label = NSTextField(wrappingLabelWithString: message)
            label.alignment = .center
            label.font = .systemFont(ofSize: 15)
            label.preferredMaxLayoutWidth = 420
            stack.addArrangedSubview(label)
            let retry = NSButton(title: "Retry", target: self, action: #selector(retry(_:)))
            retry.keyEquivalent = "\r"
            stack.addArrangedSubview(retry)
        } else {
            let wheel = NSProgressIndicator()
            wheel.style = .spinning
            wheel.controlSize = .regular
            wheel.startAnimation(nil)
            stack.addArrangedSubview(wheel)
        }
        cover.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: cover.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: cover.centerYAnchor),
        ])
        window.contentView!.addSubview(cover)
        notice = cover
    }

    @objc private func retry(_ sender: Any?) {
        host?.close(); host?.removeFromSuperview(); host = nil
        open()
    }

    // MARK: The window

    func windowDidEnterFullScreen(_ notification: Notification) { host?.fullScreenChanged(true) }
    func windowDidExitFullScreen(_ notification: Notification) { host?.fullScreenChanged(false) }

    // MARK: Menus

    private func buildMenu() {
        let main = NSMenu()
        func menu(_ title: String, _ items: [NSMenuItem]) {
            let holder = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            let sub = NSMenu(title: title)
            items.forEach(sub.addItem)
            holder.submenu = sub
            main.addItem(holder)
            if title == "Window" { NSApp.windowsMenu = sub }
        }
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command, target: AnyObject? = nil) -> NSMenuItem {
            let made = NSMenuItem(title: title, action: action, keyEquivalent: key)
            made.keyEquivalentModifierMask = modifiers
            made.target = target
            return made
        }
        menu("TVM", [
            item("About TVM", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            .separator(),
            item("Settings…", #selector(openSettings(_:)), ",", target: self),
            .separator(),
            item("Hide TVM", #selector(NSApplication.hide(_:)), "h"),
            item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("Show All", #selector(NSApplication.unhideAllApplications(_:))),
            .separator(),
            item("Quit TVM", #selector(NSApplication.terminate(_:)), "q"),
        ])
        menu("Edit", [
            item("Undo", Selector(("undo:")), "z"),
            item("Redo", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("Cut", #selector(NSText.cut(_:)), "x"),
            item("Copy", #selector(NSText.copy(_:)), "c"),
            item("Paste", #selector(NSText.paste(_:)), "v"),
            item("Select All", #selector(NSText.selectAll(_:)), "a"),
        ])
        menu("View", [
            item("Back", #selector(goBack(_:)), "[", target: self),
            item("Search", #selector(openSearch(_:)), "f", target: self),
            item("Reload", #selector(reload(_:)), "r", target: self),
            .separator(),
            item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ])
        menu("Playback", [
            item("Play or Pause", #selector(intent(_:)), "p", target: self),
            item("Back 10 Seconds", #selector(intent(_:)), target: self),
            item("Forward 10 Seconds", #selector(intent(_:)), target: self),
            .separator(),
            item("Louder", #selector(intent(_:)), target: self),
            item("Quieter", #selector(intent(_:)), target: self),
            item("Mute", #selector(intent(_:)), target: self),
        ])
        menu("Window", [
            item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Zoom", #selector(NSWindow.performZoom(_:))),
            item("Close", #selector(NSWindow.performClose(_:)), "w"),
        ])
        NSApp.mainMenu = main
    }

    private static let intents = [
        "Play or Pause": "playPause", "Back 10 Seconds": "rewind", "Forward 10 Seconds": "fastForward",
        "Louder": "volumeUp", "Quieter": "volumeDown", "Mute": "mute",
    ]

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        if item.action == #selector(intent(_:)) { return host?.isPlaying == true }
        if [#selector(openSettings(_:)), #selector(openSearch(_:)), #selector(reload(_:))].contains(item.action) { return host != nil && host?.isPlaying == false }
        return true
    }

    @objc private func intent(_ sender: NSMenuItem) { if let name = Self.intents[sender.title] { host?.media(name) } }
    @objc private func goBack(_ sender: Any?) { host?.back() }
    @objc private func reload(_ sender: Any?) { host?.open("refresh") }
    @objc private func openSettings(_ sender: Any?) { host?.open("settings") }
    @objc private func openSearch(_ sender: Any?) { host?.open("search") }

    // MARK: The play keys

    /// The Mac's play, skip and headphone buttons (and Control Centre) drive the film.
    private func connectMediaKeys() {
        let centre = MPRemoteCommandCenter.shared()
        func on(_ command: MPRemoteCommand, _ name: String) {
            command.addTarget { [weak self] _ in
                guard let host = self?.host, host.isPlaying else { return .noActionableNowPlayingItem }
                host.media(name)
                return .success
            }
        }
        on(centre.togglePlayPauseCommand, "playPause")
        on(centre.playCommand, "play")
        on(centre.pauseCommand, "pause")
        on(centre.nextTrackCommand, "fastForward")
        on(centre.previousTrackCommand, "rewind")
        centre.skipForwardCommand.preferredIntervals = [10]
        centre.skipBackwardCommand.preferredIntervals = [10]
        on(centre.skipForwardCommand, "fastForward")
        on(centre.skipBackwardCommand, "rewind")
        centre.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let host = self?.host, host.isPlaying, let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            host.seek(to: event.positionTime)
            return .success
        }
    }
}
