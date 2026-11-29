#include "catalog/premium.h"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <ctime>

#include "core/js.h"
#include "core/secrets.h"

namespace tvm::premium {

namespace {

std::string Lower(std::string text) {
    for (char& c : text) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return text;
}

std::string Upper(std::string text) {
    for (char& c : text) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
    return text;
}

std::string StripTrailingSlash(std::string value) {
    while (!value.empty() && value.back() == '/') value.pop_back();
    return value;
}

std::string StringOf(const nlohmann::json& object, const char* key) {
    const auto found = object.find(key);
    return found != object.end() && found->is_string() ? found->get<std::string>() : "";
}

std::string IdOf(const nlohmann::json& object, const char* key) {
    const auto found = object.find(key);
    if (found == object.end()) return "";
    if (found->is_string()) return found->get<std::string>();
    if (found->is_number_integer()) return std::to_string(found->get<long long>());
    return "";
}

double NumberOf(const nlohmann::json& object, const char* key) {
    const auto found = object.find(key);
    return found != object.end() && found->is_number() ? found->get<double>() : 0.0;
}

int IntOf(const nlohmann::json& object, const char* key) {
    const auto found = object.find(key);
    if (found == object.end() || !found->is_number()) return 0;
    return found->get<int>();
}

bool BoolOf(const nlohmann::json& object, const char* key) {
    const auto found = object.find(key);
    return found != object.end() && found->is_boolean() && found->get<bool>();
}

int ParseRetryAfter(const std::string& raw) {
    const std::string trimmed = util::Trim(raw);
    if (trimmed.empty()) return 0;
    char* end = nullptr;
    const long value = std::strtol(trimmed.c_str(), &end, 10);
    if (end == trimmed.c_str() || value <= 0) return 0;
    return static_cast<int>(std::min(value, 3600L));
}

bool IsAuthErrorCode(const std::string& code) {
    const std::string upper = Upper(util::Trim(code));
    return upper == "BAD_TOKEN" || upper == "AUTH_ERROR" || upper == "INVALID_TOKEN";
}

Torrent TorrentFrom(const nlohmann::json& entry) {
    Torrent torrent;
    if (!entry.is_object()) return torrent;
    torrent.id = IdOf(entry, "id");
    torrent.hash = StringOf(entry, "hash");
    torrent.name = StringOf(entry, "name");
    torrent.size = NumberOf(entry, "size");
    torrent.downloadFinished = BoolOf(entry, "download_finished");
    torrent.progress = NumberOf(entry, "progress");
    torrent.createdAt = StringOf(entry, "created_at");
    const auto files = entry.find("files");
    if (files != entry.end() && files->is_array()) {
        for (const nlohmann::json& f : *files) {
            if (!f.is_object()) continue;
            TorrentFile file;
            file.id = IntOf(f, "id");
            file.name = StringOf(f, "name");
            file.shortName = StringOf(f, "short_name");
            file.size = NumberOf(f, "size");
            torrent.files.push_back(std::move(file));
        }
    }
    return torrent;
}

std::string ExtractHost(const std::string& url) {
    const std::size_t scheme = url.find("://");
    if (scheme == std::string::npos) return {};
    const std::string prefix = Lower(url.substr(0, scheme));
    if (prefix != "http" && prefix != "https") return {};
    const std::size_t start = scheme + 3;
    const std::size_t end = url.find_first_of("/?#", start);
    std::string authority = end == std::string::npos ? url.substr(start) : url.substr(start, end - start);
    const std::size_t at = authority.rfind('@');
    if (at != std::string::npos) authority = authority.substr(at + 1);
    const std::size_t colon = authority.rfind(':');
    if (colon != std::string::npos && authority.find(']') == std::string::npos) {
        authority = authority.substr(0, colon);
    }
    return Lower(util::Trim(authority));
}

}  // namespace

std::optional<Config> ParseConfig(const nlohmann::json& json) {
    if (!json.is_object()) return std::nullopt;
    const nlohmann::json* block = &json;
    if (const auto nested = json.find("premium"); nested != json.end() && nested->is_object()) {
        block = &(*nested);
    }
    Config config;
    config.api = StripTrailingSlash(util::Trim(StringOf(*block, "api")));
    config.torrentio = util::Trim(StringOf(*block, "torrentio"));
    if (const auto hosts = block->find("linkHosts"); hosts != block->end() && hosts->is_array()) {
        for (const nlohmann::json& host : *hosts) {
            if (!host.is_string()) continue;
            std::string h = Lower(util::Trim(host.get<std::string>()));
            while (!h.empty() && h.front() == '.') h.erase(h.begin());
            if (!h.empty()) config.linkHosts.push_back(std::move(h));
        }
    }
    if (!config.valid()) return std::nullopt;
    return config;
}

std::optional<Config> ReadConfig(const paths::fs::path& dataDir) {
    const std::optional<std::string> text = util::ReadTextFile(paths::PremiumConfigPath(dataDir));
    if (!text) return std::nullopt;
    const nlohmann::json parsed = nlohmann::json::parse(*text, nullptr, false);
    if (parsed.is_discarded()) return std::nullopt;
    return ParseConfig(parsed);
}

void SaveConfig(const paths::fs::path& dataDir, const Config& config) {
    if (!config.valid()) return;
    nlohmann::json out = {
        {"api", StripTrailingSlash(util::Trim(config.api))},
        {"torrentio", util::Trim(config.torrentio)},
        {"linkHosts", config.linkHosts},
    };
    util::WriteFileAtomically(paths::PremiumConfigPath(dataDir), out.dump(2));
}

void PurgeLegacyDeviceKeys(const paths::fs::path& dataDir) {
    if (dataDir.empty()) return;
    const paths::fs::path secretsDir = paths::SecretsDir(dataDir);
    secrets::DeleteSecret(secretsDir / L"premium-key");
    secrets::DeleteSecret(secretsDir / L"rd-token");
}

bool IsPremiumLinkHost(const std::string& url, const std::vector<std::string>& linkHosts) {
    const std::string host = ExtractHost(url);
    if (host.empty()) return false;
    for (const std::string& raw : linkHosts) {
        std::string suffix = Lower(util::Trim(raw));
        while (!suffix.empty() && suffix.front() == '.') suffix.erase(suffix.begin());
        if (suffix.empty()) continue;
        if (host == suffix) return true;
        if (host.size() > suffix.size() + 1 &&
            host[host.size() - suffix.size() - 1] == '.' &&
            host.compare(host.size() - suffix.size(), suffix.size(), suffix) == 0) {
            return true;
        }
    }
    return false;
}

bool IsExpired(const std::string& isoUtc, std::time_t now) {
    const std::string trimmed = util::Trim(isoUtc);
    if (trimmed.size() < 10 || trimmed[4] != '-' || trimmed[7] != '-') return false;
    auto digits = [&](std::size_t pos, std::size_t len, int& out) -> bool {
        if (pos + len > trimmed.size()) return false;
        int v = 0;
        for (std::size_t i = 0; i < len; ++i) {
            const char c = trimmed[pos + i];
            if (c < '0' || c > '9') return false;
            v = v * 10 + (c - '0');
        }
        out = v;
        return true;
    };
    int year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0;
    if (!digits(0, 4, year) || !digits(5, 2, month) || !digits(8, 2, day)) return false;
    if (trimmed.size() >= 19 && (trimmed[10] == 'T' || trimmed[10] == ' ') && trimmed[13] == ':' && trimmed[16] == ':') {
        if (!digits(11, 2, hour) || !digits(14, 2, minute) || !digits(17, 2, second)) {
            hour = minute = second = 0;
        }
    }
    if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31) return false;
    std::tm tm{};
    tm.tm_year = year - 1900;
    tm.tm_mon = month - 1;
    tm.tm_mday = day;
    tm.tm_hour = hour;
    tm.tm_min = minute;
    tm.tm_sec = second;
    const std::time_t expiry = _mkgmtime(&tm);
    if (expiry == static_cast<std::time_t>(-1)) return false;
    return now >= expiry;
}

Client::Client(ClientOptions options)
    : dataDir_(std::move(options.dataDir)),
      token_(util::Trim(options.token)),
      transport_(std::move(options.transport)),
      config_(std::move(options.config)) {
    PurgeLegacyDeviceKeys(dataDir_);
}

std::optional<std::string> Client::Token() const {
    if (token_.empty()) return std::nullopt;
    return token_;
}

std::optional<Config> Client::GetConfig() const {
    if (config_.has_value() && config_->valid()) return config_;
    return ReadConfig(dataDir_);
}

Status Client::GetStatus() const {
    Status status;
    status.configured = Token().has_value();
    if (!status.configured) return status;

    try {
        const nlohmann::json data = SendJson("/user/me");
        int plan = 0;
        std::string expiresAt;
        if (data.is_object()) {
            plan = IntOf(data, "plan");
            expiresAt = StringOf(data, "premium_expires_at");
        }
        const bool expired = !expiresAt.empty() && IsExpired(expiresAt);
        status.premium = plan > 0 && !expired;
        if (!status.premium) status.error = "expired";
    } catch (const RequestError& error) {
        switch (error.failure()) {
            case Failure::NotReady: status.error = "not-ready"; break;
            case Failure::NeedsAuth: status.error = "needs-auth"; break;
            case Failure::Expired: status.error = "expired"; break;
            case Failure::RateLimited: status.error = "rate-limited"; break;
            default: status.error = "unreachable"; break;
        }
    }
    return status;
}

std::vector<Torrent> Client::Torrents() const {
    const nlohmann::json data = SendJson("/torrents/mylist?limit=1000");
    std::vector<Torrent> collected;
    if (!data.is_array()) return collected;
    for (const nlohmann::json& entry : data) {
        collected.push_back(TorrentFrom(entry));
    }
    return collected;
}

Torrent Client::GetTorrentInfo(const std::string& id) const {
    const nlohmann::json data = SendJson("/torrents/mylist?id=" + js::EncodeUriComponent(id));
    if (data.is_object()) return TorrentFrom(data);
    if (data.is_array() && !data.empty() && data[0].is_object()) return TorrentFrom(data[0]);
    throw RequestError(Failure::Failed, "TVM Premium did not return torrent details");
}

std::string Client::RequestDownload(const std::string& torrentId, int fileId) const {
    const std::optional<std::string> token = Token();
    if (!token) throw RequestError(Failure::NotConfigured, "not-configured");
    std::string path = "/torrents/requestdl?token=" + js::EncodeUriComponent(*token) +
                       "&torrent_id=" + js::EncodeUriComponent(torrentId) +
                       "&file_id=" + std::to_string(fileId);
    const nlohmann::json data = SendJson(path);
    if (!data.is_string() || data.get<std::string>().empty()) {
        throw RequestError(Failure::Failed, "TVM Premium did not return a playable link");
    }
    return data.get<std::string>();
}

std::string Client::CreateTorrent(const std::string& magnet) const {
    constexpr char kBoundary[] = "----TVMPremiumBoundary7MA4YWxkTrZu0gW";
    std::string body;
    auto addField = [&](const char* name, const std::string& value) {
        body += "--";
        body += kBoundary;
        body += "\r\nContent-Disposition: form-data; name=\"";
        body += name;
        body += "\"\r\n\r\n";
        body += value;
        body += "\r\n";
    };
    addField("magnet", magnet);
    addField("seed", "3");
    addField("allow_zip", "false");
    body += "--";
    body += kBoundary;
    body += "--\r\n";

    http::Options options;
    options.method = "POST";
    options.headers.emplace_back("Content-Type", std::string("multipart/form-data; boundary=") + kBoundary);
    options.body = std::move(body);
    const nlohmann::json data = SendJson("/torrents/createtorrent", options);
    const std::string id = data.is_object() ? IdOf(data, "torrent_id") : "";
    if (id.empty()) throw RequestError(Failure::Failed, "TVM Premium did not return a torrent id");
    return id;
}

nlohmann::json Client::CheckCached(const std::vector<std::string>& hashes) const {
    if (hashes.empty()) return nlohmann::json::object();
    std::string joined;
    for (const std::string& hash : hashes) {
        if (!joined.empty()) joined += ",";
        joined += js::EncodeUriComponent(hash);
    }
    return SendJson("/torrents/checkcached?hash=" + joined + "&format=object&list_files=true");
}

nlohmann::json Client::SendJson(const std::string& path, const http::Options& options) const {
    const std::optional<std::string> token = Token();
    if (!token) throw RequestError(Failure::NotConfigured, "not-configured");
    const std::optional<Config> config = GetConfig();
    if (!config || !config->valid()) {
        throw RequestError(Failure::NotReady, "Can't reach TVM to set up TVM Premium.");
    }

    http::Options request = options;
    request.headers.emplace_back("Authorization", "Bearer " + *token);
    const std::optional<http::Response> response = transport_(config->api + path, request);
    if (!response) throw RequestError(Failure::Failed, "TVM Premium could not be reached");
    if (response->status == 429) {
        throw RequestError(Failure::RateLimited, "TVM Premium is busy. Try again in a minute.",
                           ParseRetryAfter(response->retryAfter));
    }
    if (response->status == 401 || response->status == 403) {
        throw RequestError(Failure::NeedsAuth, "Your TVM Premium key isn't working.");
    }

    const nlohmann::json envelope = nlohmann::json::parse(response->body, nullptr, false);
    if (envelope.is_discarded() || !envelope.is_object()) {
        if (!response->ok()) {
            throw RequestError(Failure::Failed, "TVM Premium replied " + std::to_string(response->status));
        }
        throw RequestError(Failure::Failed, "TVM Premium sent an unreadable answer");
    }

    const std::string errCode = StringOf(envelope, "error");
    if (IsAuthErrorCode(errCode)) {
        throw RequestError(Failure::NeedsAuth, "Your TVM Premium key isn't working.");
    }
    const bool success = envelope.contains("success") ? BoolOf(envelope, "success") : response->ok();
    if (!response->ok() || !success) {
        const std::string detail = StringOf(envelope, "detail");
        throw RequestError(Failure::Failed, !detail.empty() ? detail : (!errCode.empty() ? errCode : "TVM Premium request failed"));
    }

    const auto data = envelope.find("data");
    return data != envelope.end() ? *data : nlohmann::json(nullptr);
}

}  // namespace tvm::premium
