import Darwin
import Foundation

/// The same Core the Windows app runs, started hidden beside the window.
///
/// It ships inside the app with its own copy of Node (Contents/Resources:
/// bin/node, core, ui), keeps its data in ~/Library/Application Support/TVM,
/// listens on this Mac only, and is stopped when TVM quits. Core updates
/// itself from the same feed as on Windows: it exits, and is started again here.
final class TVMMacCore {
    enum Failure: LocalizedError {
        case missing, busy, silent
        var errorDescription: String? {
            switch self {
            case .missing: return "Part of TVM is missing. Download it again and replace this copy."
            case .busy: return "Another program is using the ports TVM needs. Close it, then choose Retry."
            case .silent: return "TVM could not start. Choose Retry, or restart this Mac."
            }
        }
    }

    static let ports = 7345...7349
    private(set) var origin = URL(string: "http://127.0.0.1:7345")!
    let dataDirectory: URL
    private var pid: pid_t = 0
    private var port = 7345
    private var stopping = false
    private var exits: [Date] = []
    private var watcher: DispatchSourceProcess?
    private let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 2
        configuration.connectionProxyDictionary = [:]
        return URLSession(configuration: configuration)
    }()

    init() {
        if let chosen = ProcessInfo.processInfo.environment["TVM_DATA_DIR"], chosen.hasPrefix("/") {
            dataDirectory = URL(fileURLWithPath: chosen, isDirectory: true)
        } else {
            dataDirectory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
                .appendingPathComponent("TVM", isDirectory: true)
        }
    }

    private var pidFile: URL { dataDirectory.appendingPathComponent("mac-core.pid") }

    /// Starts Core, or finds the one already using this data, and waits until it answers.
    func start() async throws {
        try FileManager.default.createDirectory(at: dataDirectory, withIntermediateDirectories: true)
        let marker = try runtimeMarker()
        // One left behind by a TVM that was forced to quit.
        if let left = (try? String(contentsOf: pidFile, encoding: .utf8)).flatMap({ pid_t($0.trimmingCharacters(in: .whitespacesAndNewlines)) }),
           left > 1, Self.isNode(left) {
            kill(-left, SIGTERM)
            for _ in 0..<20 where kill(left, 0) == 0 { try? await Task.sleep(nanoseconds: 100_000_000) }
        }
        try? FileManager.default.removeItem(at: pidFile)
        for candidate in Self.ports {
            port = candidate
            origin = URL(string: "http://127.0.0.1:\(candidate)")!
            if await answers(marker) { return }
            if Self.taken(candidate) { continue }
            try launch()
            for _ in 0..<80 {
                if await answers(marker) { return }
                try? await Task.sleep(nanoseconds: 250_000_000)
            }
            stop()
            stopping = false
            throw Failure.silent
        }
        throw Failure.busy
    }

    func stop() {
        stopping = true
        watcher?.cancel(); watcher = nil
        guard pid > 0 else { return }
        // The whole group: an updated Core runs as a child of the one in the app.
        kill(-pid, SIGTERM)
        var status: Int32 = 0
        for _ in 0..<30 {
            if waitpid(pid, &status, WNOHANG) != 0 { break }
            usleep(100_000)
        }
        kill(-pid, SIGKILL)
        pid = 0
        try? FileManager.default.removeItem(at: pidFile)
    }

    // MARK: The process

    private func launch() throws {
        guard let resources = Bundle.main.resourceURL else { throw Failure.missing }
        let node = resources.appendingPathComponent("bin/node")
        let entry = resources.appendingPathComponent("core/index.js")
        guard FileManager.default.isExecutableFile(atPath: node.path), FileManager.default.fileExists(atPath: entry.path) else { throw Failure.missing }

        var environment = ProcessInfo.processInfo.environment
        environment["TVM_CORE_BIND"] = "127.0.0.1"
        environment["TVM_CORE_PORT"] = String(port)
        environment["TVM_DATA_DIR"] = dataDirectory.path
        environment["TVM_UI_DIST"] = resources.appendingPathComponent("ui").path
        environment["TVM_ENV"] = "production"
        // This app starts Core again after it updates itself.
        environment["TVM_SUPERVISED"] = "1"
        // Core leaves with the app even when the app is forced to quit (core-watch.mjs).
        environment["TVM_MAC_APP_PID"] = String(getpid())
        environment["NODE_OPTIONS"] = "--import=\(resources.appendingPathComponent("core-watch.mjs").absoluteString)"

        var attributes: posix_spawnattr_t?
        posix_spawnattr_init(&attributes)
        defer { posix_spawnattr_destroy(&attributes) }
        posix_spawnattr_setflags(&attributes, Int16(POSIX_SPAWN_SETPGROUP | POSIX_SPAWN_CLOEXEC_DEFAULT))
        posix_spawnattr_setpgroup(&attributes, 0)
        var files: posix_spawn_file_actions_t?
        posix_spawn_file_actions_init(&files)
        defer { posix_spawn_file_actions_destroy(&files) }
        let log = dataDirectory.appendingPathComponent("mac-core.log").path
        posix_spawn_file_actions_addopen(&files, 0, "/dev/null", O_RDONLY, 0)
        posix_spawn_file_actions_addopen(&files, 1, log, O_WRONLY | O_CREAT | O_TRUNC, 0o600)
        posix_spawn_file_actions_adddup2(&files, 1, 2)

        let words: [String] = [node.path, entry.path]
        let arguments: [UnsafeMutablePointer<CChar>?] = words.map { strdup($0) } + [nil]
        let variables: [UnsafeMutablePointer<CChar>?] = environment.map { strdup("\($0.key)=\($0.value)") } + [nil]
        defer { (arguments + variables).forEach { free($0) } }
        var child: pid_t = 0
        guard posix_spawn(&child, node.path, &files, &attributes, arguments, variables) == 0 else { throw Failure.silent }
        pid = child
        try? String(child).write(to: pidFile, atomically: true, encoding: .utf8)

        let source = DispatchSource.makeProcessSource(identifier: child, eventMask: .exit, queue: .main)
        source.setEventHandler { [weak self] in self?.exited(child) }
        source.resume()
        watcher = source
    }

    private func exited(_ child: pid_t) {
        var status: Int32 = 0
        waitpid(child, &status, WNOHANG)
        guard child == pid, !stopping else { return }
        pid = 0
        let now = Date()
        exits = exits.filter { now.timeIntervalSince($0) < 60 } + [now]
        guard exits.count <= 5 else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
            guard let self, !self.stopping, self.pid == 0 else { return }
            try? self.launch()
        }
    }

    // MARK: Is it ours?

    /// Core tells us which data folder it uses by this marker, as on Windows,
    /// so a password is never sent to some other program on the same port.
    private func runtimeMarker() throws -> String {
        let file = dataDirectory.appendingPathComponent("native-runtime-id")
        if let held = try? String(contentsOf: file, encoding: .utf8), held.count == 32 { return held }
        let fresh = Data((0..<24).map { _ in UInt8.random(in: .min ... .max) }).base64EncodedString()
        try fresh.write(to: file, atomically: true, encoding: .utf8)
        return fresh
    }

    private func answers(_ marker: String) async -> Bool {
        guard let (data, response) = try? await session.data(from: origin.appendingPathComponent("api/desktop/runtime")),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let body = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return false }
        return body["protocol"] as? Int == 1 && body["instanceId"] as? String == marker
    }

    private static func taken(_ port: Int) -> Bool {
        let handle = socket(AF_INET, SOCK_STREAM, 0)
        guard handle >= 0 else { return true }
        defer { close(handle) }
        var address = sockaddr_in()
        address.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        address.sin_family = sa_family_t(AF_INET)
        address.sin_port = in_port_t(port).bigEndian
        address.sin_addr.s_addr = inet_addr("127.0.0.1")
        return withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(handle, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) }
        } == 0
    }

    private static func isNode(_ pid: pid_t) -> Bool {
        var path = [CChar](repeating: 0, count: 4096)
        guard proc_pidpath(pid, &path, UInt32(path.count)) > 0 else { return false }
        return String(cString: path).hasSuffix("/bin/node")
    }
}
