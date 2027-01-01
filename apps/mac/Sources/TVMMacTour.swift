import AppKit
import VLCKit

/// GitHub's Mac has nobody in front of it, so the build's own check
/// (smoke/tour.sh) hands the app a list of steps in TVM_MAC_TOUR: wait for
/// something on the page, run a script, press a key, have a picture taken.
/// Does nothing in everyday use.
enum TVMMacTour {
    private static let keys: [String: (UInt16, String)] = [
        "space": (49, " "), "escape": (53, "\u{1b}"), "return": (36, "\r"), "m": (46, "m"), "f": (3, "f"), "i": (34, "i"), "[": (33, "["), "]": (30, "]"),
        "left": (123, "\u{F702}"), "right": (124, "\u{F703}"), "down": (125, "\u{F701}"), "up": (126, "\u{F700}"),
    ]

    static func start(_ host: TVMMacWebHost) {
        guard let path = ProcessInfo.processInfo.environment["TVM_MAC_TOUR"],
              let data = FileManager.default.contents(atPath: path),
              let steps = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return }
        let folder = URL(fileURLWithPath: path).deletingLastPathComponent()
        VLCLibrary.shared().debugLogging = true
        VLCLibrary.shared().debugLoggingLevel = 4
        VLCLibrary.shared().setDebugLoggingToFile(folder.appendingPathComponent("vlc.log").path)
        Task { @MainActor in
            for step in steps { await take(step, host, folder) }
            note("done", folder)
            NSApp.terminate(nil)
        }
    }

    @MainActor private static func take(_ step: [String: Any], _ host: TVMMacWebHost, _ folder: URL) async {
        let limit = step["for"] as? Double ?? 20
        if let wanted = step["until"] as? String {
            let started = Date()
            var met = false
            while !met, Date().timeIntervalSince(started) < limit {
                met = await ask("Boolean(\(wanted))", host) == "1"
                if !met { try? await Task.sleep(nanoseconds: 300_000_000) }
            }
            note("\(met ? "ok     " : "MISSED ")\(step["name"] as? String ?? wanted) (\(Int(Date().timeIntervalSince(started))) s)", folder)
        }
        if let script = step["js"] as? String {
            let answer = await ask(script, host)
            if let name = step["name"] as? String { note("\(name): \(answer)", folder) }
        }
        if let key = step["key"] as? String, let (code, text) = keys[key], let window = host.window {
            for type in [NSEvent.EventType.keyDown, .keyUp] {
                if let event = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                                windowNumber: window.windowNumber, context: nil, characters: text,
                                                charactersIgnoringModifiers: text, isARepeat: false, keyCode: code) { window.sendEvent(event) }
            }
        }
        if let pause = step["wait"] as? Double { try? await Task.sleep(nanoseconds: UInt64(pause * 1_000_000_000)) }
        if let name = step["shot"] as? String {
            let wish = folder.appendingPathComponent("\(name).want")
            try? Data().write(to: wish)
            for _ in 0..<100 where FileManager.default.fileExists(atPath: wish.path) { try? await Task.sleep(nanoseconds: 100_000_000) }
        }
    }

    @MainActor private static func ask(_ script: String, _ host: TVMMacWebHost) async -> String {
        await withCheckedContinuation { done in
            host.webView.evaluateJavaScript("(function(){try{return \(script)}catch(e){return 'error: '+e.message}})()") { value, error in
                done.resume(returning: value.map { "\($0)" } ?? error?.localizedDescription ?? "nothing")
            }
        }
    }

    private static func note(_ line: String, _ folder: URL) {
        let file = folder.appendingPathComponent("tour.log")
        let old = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
        try? (old + line + "\n").write(to: file, atomically: true, encoding: .utf8)
    }
}
