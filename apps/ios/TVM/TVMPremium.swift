import Foundation

struct PremiumConfig: Equatable {
    var api: String
    var torrentio: String
    var linkHosts: [String]

    func json() -> [String: Any] {
        [
            "api": api,
            "torrentio": torrentio,
            "linkHosts": linkHosts,
        ]
    }

    func isLinkHost(_ url: String) -> Bool {
        guard let host = URL(string: url)?.host?.lowercased(), !host.isEmpty else { return false }
        return linkHosts.contains { suffix in
            host == suffix || host.hasSuffix(".\(suffix)")
        }
    }

    static func parse(_ raw: Any?) -> PremiumConfig? {
        guard let obj = raw as? [String: Any],
              let rawApi = obj["api"] as? String,
              let rawTorrentio = obj["torrentio"] as? String,
              let rawHosts = obj["linkHosts"] as? [Any] else { return nil }

        let apiTrimmed = rawApi.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(
            of: #"/+$"#, with: "", options: .regularExpression
        )
        guard let url = URL(string: apiTrimmed),
              let scheme = url.scheme?.lowercased(),
              let host = url.host?.lowercased(),
              !host.isEmpty,
              url.user == nil, url.password == nil else { return nil }
        let localHosts = ["localhost", "127.0.0.1", "[::1]"]
        guard scheme == "https" || (scheme == "http" && localHosts.contains(host)) else { return nil }

        let torrentio = rawTorrentio.trimmingCharacters(in: .whitespacesAndNewlines)
        guard torrentio.range(of: #"^[a-z0-9_-]{1,64}$"#, options: [.regularExpression, .caseInsensitive]) != nil else {
            return nil
        }

        var seen = Set<String>()
        var hosts: [String] = []
        for entry in rawHosts {
            guard let text = entry as? String else { continue }
            let cleaned = text.trimmingCharacters(in: .whitespacesAndNewlines)
                .lowercased()
                .replacingOccurrences(of: #"^\.+"#, with: "", options: .regularExpression)
            guard cleaned.contains("."),
                  cleaned.range(of: #"^[a-z0-9.-]{2,253}$"#, options: .regularExpression) != nil,
                  seen.insert(cleaned).inserted else { continue }
            hosts.append(cleaned)
        }
        guard !hosts.isEmpty else { return nil }
        return PremiumConfig(api: apiTrimmed, torrentio: torrentio, linkHosts: hosts)
    }
}

struct PremiumTorrentFile {
    var id: Int
    var name: String
    var shortName: String?
    var size: Int64 = 0
}

struct PremiumTorrent {
    var id: Int
    var hash: String
    var name: String
    var size: Int64
    var downloadFinished: Bool
    var progress: Double
    var createdAt: String?
    var files: [PremiumTorrentFile]
}

struct PremiumStream {
    var url: String
    var title: String
    var name: String
    var infoHash: String?
    var fileIdx: Int?
    var quality: Int
    var cached: Bool
    var phoneHint: Bool
    /// The whole description (torrent name, the file in a pack, size), for TVMEpisodeMatch & TVMVersions.
    var details: String = ""
    var releaseId: String? = nil
}

final class NoFollowRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

enum PremiumClientError: Error, Equatable {
    case notConfigured
    case needsAuth
    case noConfig
    case rateLimited
    case failed(String)
}

final class TVMPremium {
    private let session: URLSession
    private let redirectSession: URLSession
    private let configProvider: (() -> PremiumConfig?)?
    private let ensureConfigProvider: (() async -> PremiumConfig?)?
    private let onUnauthorized: ((String) -> Void)?

    /// Tests inject a key and/or config so XCTest does not have to hit the network.
    var testToken: String?
    var testConfig: PremiumConfig?

    private static let torrentioHosts = [
        "https://torrentio.strem.fun",
        "https://torrentio.elfhosted.com",
    ]

    init(
        session: URLSession,
        redirectSession: URLSession? = nil,
        configProvider: (() -> PremiumConfig?)? = nil,
        ensureConfigProvider: (() async -> PremiumConfig?)? = nil,
        onUnauthorized: ((String) -> Void)? = nil
    ) {
        self.session = session
        self.configProvider = configProvider
        self.ensureConfigProvider = ensureConfigProvider
        self.onUnauthorized = onUnauthorized
        if let redirectSession {
            self.redirectSession = redirectSession
        } else {
            let configuration = URLSessionConfiguration.ephemeral
            configuration.timeoutIntervalForRequest = 20
            self.redirectSession = URLSession(configuration: configuration, delegate: NoFollowRedirects(), delegateQueue: nil)
        }
    }

    /// The shared TVM Premium key delivered by the accounts service for this session.
    private var accountToken: String?
    private let accountLock = NSLock()

    /// Returns true when the key in use changed, so cached library data is stale.
    func useAccountToken(_ token: String?) -> Bool {
        let trimmed = token?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let next: String? = trimmed.isEmpty ? nil : trimmed
        accountLock.lock()
        defer { accountLock.unlock() }
        if next == accountToken { return false }
        accountToken = next
        return true
    }

    func hasAccountToken() -> Bool {
        accountLock.lock()
        defer { accountLock.unlock() }
        return accountToken != nil
    }

    func configured() -> Bool { tokenValue() != nil }

    func tokenValue() -> String? {
        accountLock.lock()
        let personal = accountToken
        accountLock.unlock()
        if let personal { return personal }
        let trimmed = testToken?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return trimmed.isEmpty ? nil : trimmed
    }

    func premiumConfig() -> PremiumConfig? {
        if let testConfig { return testConfig }
        return configProvider?()
    }

    func ensurePremiumConfig() async -> PremiumConfig? {
        if let live = premiumConfig() { return live }
        return await ensureConfigProvider?()
    }

    func status() async -> PremiumStatus {
        guard configured() else {
            return PremiumStatus(configured: false, premium: false, error: nil)
        }
        do {
            let user = try await requestJSON("/user/me") as? [String: Any]
            let plan = JSONValue.int(user?["plan"])
            let rawExpires = JSONValue.string(user?["premium_expires_at"])
            let expiresDate = rawExpires.flatMap { Self.parseISODate($0) }
            let notExpired = expiresDate == nil || expiresDate! > Date()
            let valid = user != nil && (plan ?? 0) > 0 && notExpired
            return PremiumStatus(
                configured: true,
                premium: valid,
                error: (user != nil && !valid) ? "expired" : nil
            )
        } catch PremiumClientError.needsAuth {
            return PremiumStatus(configured: true, premium: false, error: "needs-auth")
        } catch PremiumClientError.rateLimited {
            return PremiumStatus(configured: true, premium: false, error: "rate-limited")
        } catch PremiumClientError.noConfig {
            return PremiumStatus(configured: true, premium: false, error: "no-config")
        } catch {
            return PremiumStatus(configured: true, premium: false, error: "unreachable")
        }
    }

    func torrents() async throws -> [PremiumTorrent] {
        let raw = try await requestJSON("/torrents/mylist?limit=1000")
        guard let list = raw as? [[String: Any]] else { return [] }
        return list.compactMap { parseTorrent($0) }
    }

    func torrentInfo(_ id: Int) async throws -> PremiumTorrent? {
        let raw = try await requestJSON("/torrents/mylist?id=\(id)")
        if let list = raw as? [[String: Any]], let first = list.first {
            return parseTorrent(first)
        }
        if let obj = raw as? [String: Any] {
            return parseTorrent(obj)
        }
        return nil
    }

    func requestDownload(torrentId: Int, fileId: Int? = nil) async throws -> String {
        guard let token = tokenValue() else { throw PremiumClientError.notConfigured }
        var query = "token=\(JSONValue.formEncode(token))&torrent_id=\(torrentId)"
        if let fileId { query += "&file_id=\(fileId)" }
        let raw = try await requestJSON("/torrents/requestdl?\(query)")
        guard let url = raw as? String,
              url.lowercased().hasPrefix("https://") || url.lowercased().hasPrefix("http://") else {
            throw PremiumClientError.failed("TVM Premium returned an invalid download link")
        }
        return url
    }

    func createTorrent(_ hashOrMagnet: String) async throws -> Int {
        let magnet = hashOrMagnet.lowercased().hasPrefix("magnet:")
            ? hashOrMagnet
            : "magnet:?xt=urn:btih:\(hashOrMagnet)"
        let fields: [(String, String)] = [
            ("magnet", magnet),
            ("seed", "3"),
            ("allow_zip", "false"),
        ]
        guard let raw = try await requestJSON("/torrents/createtorrent", method: "POST", multipart: fields) as? [String: Any],
              let id = JSONValue.int(raw["torrent_id"]) else {
            throw PremiumClientError.failed("TVM Premium did not return a torrent id")
        }
        return id
    }

    func checkCached(_ hashes: [String]) async throws -> [String: Any] {
        guard !hashes.isEmpty else { return [:] }
        let encoded = JSONValue.formEncode(hashes.joined(separator: ","))
        let raw = try await requestJSON("/torrents/checkcached?hash=\(encoded)&format=object&list_files=true")
        return raw as? [String: Any] ?? [:]
    }

    func waitForTorrentReady(_ id: Int, attempts: Int = 10) async throws -> PremiumTorrent {
        for step in 0..<attempts {
            if let info = try await torrentInfo(id), !info.files.isEmpty, info.downloadFinished || info.progress >= 1.0 {
                return info
            }
            if step + 1 < attempts {
                try await Task.sleep(nanoseconds: 500_000_000)
            }
        }
        if let last = try await torrentInfo(id), !last.files.isEmpty {
            return last
        }
        throw PremiumClientError.failed("torrent not ready")
    }

    func resolveRedirect(_ url: String) async -> String? {
        guard let target = URL(string: url) else { return nil }
        if !isTorrentioHost(url) { return url }
        var current = target
        for _ in 0..<3 {
            var request = URLRequest(url: current)
            request.setValue("tvm-core", forHTTPHeaderField: "User-Agent")
            request.setValue("*/*", forHTTPHeaderField: "Accept")
            do {
                let (data, response) = try await redirectSession.data(for: request)
                guard let http = response as? HTTPURLResponse else { return nil }
                if let location = http.value(forHTTPHeaderField: "Location"), let next = URL(string: location, relativeTo: current) {
                    if isTorrentioHost(next.absoluteString) {
                        current = next.absoluteURL
                        continue
                    }
                    return next.absoluteURL.absoluteString
                }
                if let type = http.value(forHTTPHeaderField: "Content-Type"), type.lowercased().contains("json"),
                   let body = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                   let next = body["url"] as? String, next.hasPrefix("http") {
                    if isTorrentioHost(next) {
                        current = URL(string: next) ?? current
                        continue
                    }
                    return next
                }
                if let final = http.url, !isTorrentioHost(final.absoluteString) {
                    return final.absoluteString
                }
                return nil
            } catch {
                return nil
            }
        }
        return nil
    }

    func torrentioStreams(token: String, imdb: String, season: Int?, episode: Int?) async throws -> [PremiumStream] {
        guard let cfg = await ensurePremiumConfig() else { throw PremiumClientError.noConfig }
        let encodedKey = JSONValue.formEncode(cfg.torrentio)
        let encodedToken = JSONValue.formEncode(token)
        var paths: [String] = []
        guard let id = TVMTitle.extractImdb(imdb) else { return [] }
        if let season, let episode {
            paths = [
                "stream/series/\(id):\(season):\(episode).json",
                "stream/series/\(id):\(season):\(String(format: "%02d", episode)).json",
            ]
        } else {
            paths = ["stream/movie/\(id).json", "stream/series/\(id).json"]
        }
        var streams: [PremiumStream] = []
        var seen = Set<String>()
        for host in Self.torrentioHosts {
            for path in paths {
                guard let url = URL(string: "\(host)/\(encodedKey)=\(encodedToken)/\(path)") else { continue }
                var request = URLRequest(url: url)
                request.setValue("tvm-core", forHTTPHeaderField: "User-Agent")
                request.setValue("application/json", forHTTPHeaderField: "Accept")
                request.timeoutInterval = 20
                guard let (data, response) = try? await session.data(for: request),
                      let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode),
                      let body = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let list = body["streams"] as? [[String: Any]] else { continue }
                for raw in list {
                    guard let stream = parsePremiumStream(raw) else { continue }
                    let key = stream.url.isEmpty ? (stream.infoHash ?? "") : stream.url
                    guard !key.isEmpty, seen.insert(key).inserted else { continue }
                    streams.append(stream)
                }
                if !streams.isEmpty { break }
            }
            if !streams.isEmpty { break }
        }
        return streams.sorted { left, right in
            if left.quality != right.quality { return left.quality > right.quality }
            if left.cached != right.cached { return left.cached && !right.cached }
            return false
        }
    }

    func parsePremiumStream(_ raw: [String: Any]) -> PremiumStream? {
        let url = JSONValue.string(raw["url"]) ?? ""
        let infoHash = JSONValue.string(raw["infoHash"]) ?? JSONValue.string(raw["info_hash"])
        if url.isEmpty && (infoHash == nil || infoHash?.isEmpty == true) { return nil }
        if url.range(of: #"failed_access|videos/failed|copyright|infringement"#, options: [.regularExpression, .caseInsensitive]) != nil {
            return nil
        }
        let name = JSONValue.string(raw["name"]) ?? ""
        let titleSource = JSONValue.string(raw["title"]) ?? name
        let title = titleSource.split(separator: "\n").first.map(String.init) ?? "Stream"
        let label = "\(name) \(title)"
        if label.range(of: #"\b(cam|camrip|telesync|tsrip|hdcam|hdts)\b"#, options: [.regularExpression, .caseInsensitive]) != nil {
            return nil
        }
        let phoneHint = label.range(
            of: #"\b(mp4|m4v|mov|h264|x264|avc|aac|hls|m3u8)\b"#,
            options: [.regularExpression, .caseInsensitive]
        ) != nil
        let cached = label.range(
            of: #"⚡|\bcached\b|\[[a-z]{2,4}\+]|\b[a-z]{2}\+|\bdownloaded\b"#,
            options: [.regularExpression, .caseInsensitive]
        ) != nil
        let fileIdx = JSONValue.int(raw["fileIdx"]) ?? JSONValue.int(raw["fileidx"])
        let releaseId: String?
        if let hash = infoHash?.lowercased(), hash.range(of: #"^[a-f0-9]{40}$"#, options: .regularExpression) != nil {
            releaseId = "\(hash):\(fileIdx.map(String.init) ?? "")"
        } else {
            releaseId = nil
        }
        return PremiumStream(
            url: url,
            title: title,
            name: name,
            infoHash: infoHash,
            fileIdx: fileIdx,
            quality: qualityScore(label),
            cached: cached,
            phoneHint: phoneHint,
            details: "\(name) \(titleSource)".trimmingCharacters(in: .whitespacesAndNewlines),
            releaseId: releaseId
        )
    }

    func isDirectLink(_ url: String) -> Bool {
        if premiumConfig()?.isLinkHost(url) == true { return true }
        return url.range(
            of: #"\.(m3u8|mp4|m4v|mkv|webm|mov|avi|ts|m2ts|mpg|mpeg|wmv|mp3|m4a|aac|flac|ogg|wav)(\?|$)"#,
            options: [.regularExpression, .caseInsensitive]
        ) != nil
    }

    func isTorrentioHost(_ url: String) -> Bool {
        let host = (URL(string: url)?.host ?? "").lowercased()
        return host == "torrentio.strem.fun" || host.hasSuffix(".strem.fun") || host.contains("torrentio")
    }

    private func qualityScore(_ label: String) -> Int {
        if label.range(of: #"\b(?:2160p|4k|uhd)\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return 40 }
        if label.range(of: #"\b1080p\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return 30 }
        if label.range(of: #"\b720p\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return 15 }
        if label.range(of: #"\b480p\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return 5 }
        return 10
    }

    func streamHeight(_ label: String) -> Int {
        if label.range(of: #"\b(?:2160p|4k|uhd)\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return 2160 }
        if label.range(of: #"\b1080p\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return 1080 }
        if label.range(of: #"\b720p\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return 720 }
        if label.range(of: #"\b480p\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return 480 }
        return 1080
    }

    private func parseTorrent(_ raw: [String: Any]) -> PremiumTorrent? {
        guard let id = JSONValue.int(raw["id"]),
              let name = JSONValue.string(raw["name"]) else { return nil }
        let files = (raw["files"] as? [[String: Any]] ?? []).compactMap { file -> PremiumTorrentFile? in
            guard let fileId = JSONValue.int(file["id"]),
                  let fileName = JSONValue.string(file["name"]) ?? JSONValue.string(file["short_name"]) else { return nil }
            return PremiumTorrentFile(
                id: fileId,
                name: fileName,
                shortName: JSONValue.string(file["short_name"]),
                size: (file["size"] as? NSNumber)?.int64Value ?? 0
            )
        }
        let progress = (raw["progress"] as? Double)
            ?? (raw["progress"] as? NSNumber)?.doubleValue
            ?? Double(JSONValue.int(raw["progress"]) ?? 0)
        return PremiumTorrent(
            id: id,
            hash: JSONValue.string(raw["hash"]) ?? "",
            name: name,
            size: (raw["size"] as? NSNumber)?.int64Value ?? 0,
            downloadFinished: (raw["download_finished"] as? Bool) ?? false,
            progress: progress,
            createdAt: JSONValue.string(raw["created_at"]),
            files: files
        )
    }

    private static func parseISODate(_ value: String) -> Date? {
        let withFrac = ISO8601DateFormatter()
        withFrac.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFrac.date(from: value) { return date }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: value)
    }

    private static func formatISODate(_ date: Date) -> String {
        let fmt = ISO8601DateFormatter()
        fmt.formatOptions = [.withInternetDateTime]
        return fmt.string(from: date)
    }

    private static func parseRetryAfterSeconds(_ header: String?) -> Double? {
        guard let raw = header?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else { return nil }
        if let seconds = Double(raw), seconds.isFinite { return seconds }
        let df = DateFormatter()
        df.locale = Locale(identifier: "en_US_POSIX")
        df.dateFormat = "EEE',' dd MMM yyyy HH':'mm':'ss z"
        if let date = df.date(from: raw) {
            return max(0, date.timeIntervalSinceNow)
        }
        return nil
    }

    private func buildMultipart(boundary: String, fields: [(String, String)]) -> Data {
        var data = Data()
        for (name, value) in fields {
            data.append(Data("--\(boundary)\r\n".utf8))
            data.append(Data("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n".utf8))
            data.append(Data(value.utf8))
            data.append(Data("\r\n".utf8))
        }
        data.append(Data("--\(boundary)--\r\n".utf8))
        return data
    }

    private func requestJSON(
        _ path: String,
        method: String = "GET",
        multipart: [(String, String)]? = nil,
        retried: Bool = false
    ) async throws -> Any {
        guard let token = tokenValue() else { throw PremiumClientError.notConfigured }
        guard let cfg = await ensurePremiumConfig() else { throw PremiumClientError.noConfig }
        guard let url = URL(string: "\(cfg.api)\(path)") else {
            throw PremiumClientError.failed("bad url")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("tvm-core", forHTTPHeaderField: "User-Agent")
        if let multipart {
            let boundary = "TVM-\(UUID().uuidString)"
            request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
            request.httpBody = buildMultipart(boundary: boundary, fields: multipart)
        }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw PremiumClientError.failed("no response") }
        if http.statusCode == 429 {
            let retrySeconds = Self.parseRetryAfterSeconds(http.value(forHTTPHeaderField: "Retry-After"))
            if !retried, let retrySeconds, retrySeconds > 0, retrySeconds <= 3.0 {
                try? await Task.sleep(nanoseconds: UInt64(retrySeconds * 1_000_000_000))
                return try await requestJSON(path, method: method, multipart: multipart, retried: true)
            }
            throw PremiumClientError.rateLimited
        }
        if http.statusCode == 401 || http.statusCode == 403 {
            if http.statusCode == 401 { onUnauthorized?(token) }
            throw PremiumClientError.needsAuth
        }
        let parsed = data.isEmpty ? nil : (try? JSONSerialization.jsonObject(with: data) as? [String: Any])
        if let parsed, let success = parsed["success"] as? Bool, !success {
            let errCode = parsed["error"] as? String
            if errCode == "BAD_TOKEN" || errCode == "AUTH_ERROR" {
                onUnauthorized?(token)
                throw PremiumClientError.needsAuth
            }
            let detail = JSONValue.string(parsed["detail"]) ?? errCode ?? "TVM Premium replied \(http.statusCode)"
            throw PremiumClientError.failed(detail)
        }
        guard (200...299).contains(http.statusCode), let parsed else {
            throw PremiumClientError.failed("TVM Premium replied \(http.statusCode)")
        }
        return parsed["data"] ?? NSNull()
    }
}
