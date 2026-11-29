#pragma once

// TVM Premium: runtime config cached from the accounts service, account status,
// library torrents and download links.
//
// Keys are never stored on this device. The key comes only from the accounts
// service (GET /v1/me/premium-key) at runtime, and any legacy key files left on
// disk by older versions are deleted. Network calls go through a Transport so
// tests replay canned answers against fake hosts.

#include <ctime>
#include <functional>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

#include "core/http.h"
#include "core/paths.h"
#include "core/util.h"

namespace tvm::premium {

using Transport = http::Transport;

// Runtime provider config delivered by /v1/config ("premium" block) and cached on disk.
struct Config {
    std::string api;
    std::string torrentio;
    std::vector<std::string> linkHosts;

    bool valid() const { return !api.empty() && !torrentio.empty(); }
    bool operator==(const Config&) const = default;
};

// Parses either the "premium" object itself or a full /v1/config object containing "premium".
std::optional<Config> ParseConfig(const nlohmann::json& json);
std::optional<Config> ReadConfig(const paths::fs::path& dataDir);
void SaveConfig(const paths::fs::path& dataDir, const Config& config);

// Deletes any legacy device-saved key files left by older app versions.
void PurgeLegacyDeviceKeys(const paths::fs::path& dataDir);

// True when `url` is an http(s) URL whose host equals or is a subdomain of any entry in `linkHosts`.
bool IsPremiumLinkHost(const std::string& url, const std::vector<std::string>& linkHosts);

// True when an ISO-8601 UTC timestamp is at or before `now`. Empty or unparseable returns false.
bool IsExpired(const std::string& isoUtc, std::time_t now = std::time(nullptr));

// Why a request to TVM Premium did not give an answer.
enum class Failure {
    NotConfigured,
    NotReady,
    NeedsAuth,
    Expired,
    RateLimited,
    Failed,
};

class RequestError : public std::runtime_error {
public:
    RequestError(Failure failure, const std::string& what, int retryAfterSeconds = 0)
        : std::runtime_error(what), failure_(failure), retryAfterSeconds_(retryAfterSeconds) {}
    Failure failure() const { return failure_; }
    int retryAfterSeconds() const { return retryAfterSeconds_; }

private:
    Failure failure_;
    int retryAfterSeconds_;
};

// The status as the app uses it. `error` is "" when active, or one of:
// "needs-auth", "expired", "rate-limited", "not-ready", "unreachable".
struct Status {
    bool configured = false;
    bool premium = false;
    std::string error;

    bool operator==(const Status&) const = default;
};

struct TorrentFile {
    int id = 0;
    std::string name;
    std::string shortName;
    double size = 0.0;

    bool operator==(const TorrentFile&) const = default;
};

struct Torrent {
    std::string id;
    std::string hash;
    std::string name;
    double size = 0.0;
    bool downloadFinished = false;
    double progress = 0.0;
    std::string createdAt;
    std::vector<TorrentFile> files;

    bool operator==(const Torrent&) const = default;
};

struct ClientOptions {
    paths::fs::path dataDir;
    // Key delivered by the accounts service (GET /v1/me/premium-key), never read from disk.
    std::string token;
    Transport transport = http::Send;
    std::optional<Config> config;
};

class Client {
public:
    explicit Client(ClientOptions options);

    // The key supplied from the accounts service, or nothing when TVM Premium is off for this account.
    std::optional<std::string> Token() const;

    // The active runtime config: explicit override if given, else cached on disk.
    std::optional<Config> GetConfig() const;

    // Account status. Makes one request, and never throws.
    Status GetStatus() const;

    // All torrents in the viewer's library (`GET {api}/torrents/mylist?limit=1000`).
    std::vector<Torrent> Torrents() const;

    // Files and details of one torrent (`GET {api}/torrents/mylist?id=<id>`).
    Torrent GetTorrentInfo(const std::string& id) const;

    // Requests a direct CDN download URL for a file (`GET {api}/torrents/requestdl`).
    std::string RequestDownload(const std::string& torrentId, int fileId) const;

    // Adds a magnet link (`POST {api}/torrents/createtorrent`). Returns the new torrent id.
    std::string CreateTorrent(const std::string& magnet) const;

    // Checks which infohashes are cached (`GET {api}/torrents/checkcached`).
    nlohmann::json CheckCached(const std::vector<std::string>& hashes) const;

private:
    // One request with Bearer auth; unpacks the `{success, error, detail, data}` envelope.
    nlohmann::json SendJson(const std::string& path, const http::Options& options = {}) const;

    paths::fs::path dataDir_;
    std::string token_;
    Transport transport_;
    std::optional<Config> config_;
};

}  // namespace tvm::premium
