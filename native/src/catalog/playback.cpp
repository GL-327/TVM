#include "catalog/playback.h"

#include <algorithm>
#include <cstdio>
#include <cctype>
#include <map>
#include <regex>
#include <set>
#include <sstream>
#include <windows.h>
#include <shlwapi.h>

#include "catalog/catalog_service.h"
#include "catalog/premium.h"
#include "catalog/title.h"
#include "core/util.h"

namespace tvm::playback {

std::string VersionLabel(const nlohmann::json& version) {
    if (!version.is_object()) return {};
    const auto text = [&](const char* key) {
        const auto field = version.find(key);
        return field != version.end() && field->is_string() ? field->get<std::string>() : std::string();
    };
    if (const auto label = text("label"); !label.empty()) return label;
    std::string result;
    const auto append = [&](const std::string& part) {
        if (part.empty()) return;
        if (!result.empty()) result += " · ";
        result += part;
    };
    const auto height = version.find("height");
    if (height != version.end() && height->is_number_integer() && *height > 0) {
        const int pixels = height->get<int>();
        append(pixels >= 2000 ? "4K" : std::to_string(pixels) + "p");
    }
    const auto hdr = text("hdr");
    if (hdr == "dv") append("Dolby Vision");
    if (hdr == "hdr10+") append("HDR10+");
    if (hdr == "hdr10") append("HDR10");
    if (hdr == "hlg") append("HLG");
    const auto source = text("source");
    if (source == "remux") append("REMUX");
    if (source == "bluray") append("Blu-ray");
    if (source == "web-dl") append("WEB-DL");
    if (source == "webrip") append("WEBRip");
    if (source == "hdtv") append("HDTV");
    if (const auto bitrate = version.find("bitrateMbps"); bitrate != version.end() && bitrate->is_number() && *bitrate > 0) {
        char formatted[32]{};
        std::snprintf(formatted, sizeof(formatted), "%.3g Mb/s", bitrate->get<double>());
        append(formatted);
    }
    return result.empty() ? "Version" : result;
}

std::string PlaybackTransport(const std::string& url, const std::string& engine, const std::string& transport) {
    if (url.find("/api/stream/hls/") != std::string::npos) return "Core HLS";
    if (transport == "hls" || url.find(".m3u8") != std::string::npos) return "Upstream HLS";
    if (url.find("/api/stream/direct/") != std::string::npos) return "Core direct proxy";
    if (engine == "native" && transport == "file") return "Original file";
    return "Direct source";
}

namespace {

constexpr char kTorrentioBase[] = "https://torrentio.strem.fun";
constexpr char kTorrentioAgent[] = "tvm-core";
constexpr unsigned kTorrentioTimeoutMs = 14000;
constexpr int kMaxResolveHops = 3;

bool Matches(const std::string& text, const char* pattern) {
    return std::regex_search(text, std::regex(pattern, std::regex::ECMAScript | std::regex::icase));
}

int QualityScore(const std::string& label) {
    if (Matches(label, R"(\b2160p|4k|uhd\b)")) return 40;
    if (Matches(label, R"(\b1440p\b)")) return 35;
    if (Matches(label, R"(\b1080p\b)")) return 30;
    if (Matches(label, R"(\b720p\b)")) return 15;
    if (Matches(label, R"(\b480p\b)")) return 5;
    return 10;
}

std::string JsonText(const nlohmann::json& raw, const char* key) {
    const auto found = raw.find(key);
    return found != raw.end() && found->is_string() ? found->get<std::string>() : std::string();
}

std::string Lower(std::string text) {
    std::transform(text.begin(), text.end(), text.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return text;
}

// The file name at the end of an address, without its query.
std::string FileNameOf(const std::string& url) {
    std::string path = url.substr(0, url.find_first_of("?#"));
    const std::size_t slash = path.find_last_of('/');
    return slash == std::string::npos ? path : path.substr(slash + 1);
}

// "Title · S1 E2" for an episode file, else the file's title, as the Node core names a stream.
std::string StreamTitle(const std::string& filename, const std::string& fallback) {
    const catalog::title::ParsedName parsed = catalog::title::ParseFilename(filename);
    std::string name = parsed.title.empty() ? fallback : parsed.title;
    if (const std::optional<catalog::title::Episode> episode = catalog::title::ParseEpisode(filename)) {
        name += " \xC2\xB7 S" + std::to_string(episode->season) + " E" + std::to_string(episode->episode);
    }
    return name.empty() ? fallback : name;
}

}  // namespace

std::string TitleFromFilename(const std::string& filename, const std::string& fallback) {
    // Percent escapes become their bytes, so a URL-encoded name reads as words before it is parsed.
    std::string decoded;
    decoded.reserve(filename.size());
    const auto hex = [](char c) -> int {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    };
    for (std::size_t i = 0; i < filename.size(); ++i) {
        if (filename[i] == '%' && i + 2 < filename.size() && hex(filename[i + 1]) >= 0 && hex(filename[i + 2]) >= 0) {
            decoded.push_back(static_cast<char>(hex(filename[i + 1]) * 16 + hex(filename[i + 2])));
            i += 2;
        } else {
            decoded.push_back(filename[i]);
        }
    }
    const catalog::title::ParsedName parsed = catalog::title::ParseFilename(decoded);
    const std::string title = util::Trim(parsed.title);
    return title.empty() ? fallback : title;
}

std::optional<PlayId> ParsePlayId(const std::string& id) {
    static const std::regex kPattern(R"(^(tt\d+)(?::(\d+):(\d+))?$)", std::regex::ECMAScript | std::regex::icase);
    std::smatch match;
    const std::string trimmed = util::Trim(id);
    if (!std::regex_match(trimmed, match, kPattern)) return std::nullopt;
    PlayId play;
    play.imdb = Lower(match[1].str());
    if (match[2].matched && match[3].matched) {
        play.season = std::stoi(match[2].str());
        play.episode = std::stoi(match[3].str());
        if (*play.episode < 1) return std::nullopt;
    }
    return play;
}

std::vector<std::string> TorrentioStreamPaths(const std::string& imdb, std::optional<int> season,
                                              std::optional<int> episode) {
    const std::string id = imdb.rfind("tt", 0) == 0 ? imdb : "tt" + imdb;
    if (season.has_value() && episode.has_value()) {
        const std::string s = std::to_string(*season);
        const std::string e = std::to_string(*episode);
        return {"stream/series/" + id + ":" + s + ":" + e + ".json",
                "stream/series/" + id + ":" + s + ":" + (e.size() < 2 ? "0" + e : e) + ".json"};
    }
    return {"stream/movie/" + id + ".json", "stream/series/" + id + ".json"};
}

std::optional<PremiumStream> ParsePremiumStream(const nlohmann::json& raw) {
    if (!raw.is_object()) return std::nullopt;
    const std::string url = JsonText(raw, "url");
    if (!Matches(url, R"(^https?:\/\/)") || Matches(url, R"(failed_access|videos\/failed|copyright|infringement)")) {
        return std::nullopt;
    }
    const std::string name = JsonText(raw, "name");
    std::string title = JsonText(raw, "title");
    if (title.empty()) title = name.empty() ? "Stream" : name;
    title = title.substr(0, title.find('\n'));
    if (Matches(title, R"(\b(cam|camrip|telesync|tsrip|hdcam|hdts)\b)")) return std::nullopt;

    const std::string label = name + " " + title;
    PremiumStream stream;
    stream.url = url;
    stream.title = title;
    stream.quality = QualityScore(label);
    // The lightning sign or [XX+] is Torrentio's mark for a cached file.
    stream.cached = label.find("\xE2\x9A\xA1") != std::string::npos ||
                    Matches(label, R"(\bcached\b|\bdownloaded\b|\[[a-z]{2}\+\])");
    stream.description = name + " " + JsonText(raw, "title");
    return stream;
}

int ScreenClass(int physicalHeight) {
    for (const int step : {720, 1080, 1440, 2160}) if (physicalHeight <= step) return step;
    return 2160;
}

std::optional<HlsSelection> SelectHls(const std::string& master, const std::string& url, int maxHeight) {
    if (master.rfind("#EXTM3U", 0) != 0 || master.find("#EXT-X-STREAM-INF:") == std::string::npos) return std::nullopt;
    const auto absolute = [&](const std::string& relative) {
        wchar_t combined[32768]{};
        DWORD count = static_cast<DWORD>(std::size(combined));
        if (FAILED(UrlCombineW(util::ToWide(url).c_str(), util::ToWide(relative).c_str(), combined, &count, 0))) return std::string();
        const auto result = util::ToUtf8(combined);
        return http::IsWebUrl(result) ? result : std::string();
    };
    struct Variant { std::string tag, uri; int height; };
    std::vector<Variant> variants;
    std::vector<std::string> retained;
    std::istringstream input(master);
    std::string line, pending;
    const std::regex resolution(R"((?:^|,)RESOLUTION=\d+x(\d+)(?:,|$))");
    const std::regex uri(R"hls(URI="([^"]+)")hls");
    while (std::getline(input, line)) {
        line = util::Trim(line);
        if (line.empty()) continue;
        if (line.rfind("#EXT-X-STREAM-INF:", 0) == 0) { pending = line; continue; }
        if (!pending.empty() && line.front() != '#') {
            std::smatch match;
            int height = 0;
            const auto attributes = pending.substr(pending.find(':') + 1);
            if (std::regex_search(attributes, match, resolution)) {
                try { height = std::stoi(match[1]); } catch (...) { return std::nullopt; }
            }
            const auto address = absolute(line);
            if (address.empty()) return std::nullopt;
            variants.push_back({pending, address, height}); pending.clear();
        } else {
            // An I-frame list is optional and may exceed the display cap; ordinary picture/audio remain intact.
            if (line.rfind("#EXT-X-I-FRAME-STREAM-INF:", 0) == 0) continue;
            std::smatch match;
            if (std::regex_search(line, match, uri)) {
                const auto address = absolute(match[1]);
                if (address.empty()) return std::nullopt;
                line.replace(static_cast<std::size_t>(match.position(1)), static_cast<std::size_t>(match.length(1)), address);
            }
            retained.push_back(line);
        }
    }
    HlsSelection result;
    for (const auto& variant : variants) if (variant.height > 0) result.heights.push_back(variant.height);
    std::sort(result.heights.begin(), result.heights.end());
    result.heights.erase(std::unique(result.heights.begin(), result.heights.end()), result.heights.end());
    if (result.heights.empty()) return std::nullopt;
    result.height = result.heights.front();
    for (int height : result.heights) if (height <= maxHeight) result.height = height;
    for (const auto& tag : retained) result.master += tag + '\n';
    for (const auto& variant : variants) if (variant.height == result.height) result.master += variant.tag + '\n' + variant.uri + '\n';
    return result;
}

int StreamHeight(const std::string& label) {
    if (Matches(label, R"(\b2160p|4k|uhd\b)")) return 2160;
    if (Matches(label, R"(\b1440p\b)")) return 1440;
    if (Matches(label, R"(\b1080p\b)")) return 1080;
    if (Matches(label, R"(\b720p\b)")) return 720;
    if (Matches(label, R"(\b480p\b)")) return 480;
    return 1080;
}

std::string StreamTags(const std::string& text) {
    std::vector<std::string> tags;
    if (Matches(text, R"(\bremux\b)")) tags.push_back("Remux");
    else if (Matches(text, R"(\bblu-?ray\b|\bbdrip\b|\bbrrip\b)")) tags.push_back("BluRay");
    else if (Matches(text, R"(\bweb-?dl\b)")) tags.push_back("WEB-DL");
    else if (Matches(text, R"(\bweb-?rip\b|\bweb\b)")) tags.push_back("WEB");
    else if (Matches(text, R"(\bhdtv\b)")) tags.push_back("HDTV");
    else if (Matches(text, R"(\bdvd(rip)?\b)")) tags.push_back("DVD");
    if (Matches(text, R"(\bdolby.?vision\b|\bdv\b|\bdovi\b)")) tags.push_back("Dolby Vision");
    else if (Matches(text, R"(\bhdr10\+|\bhdr10plus\b)")) tags.push_back("HDR10+");
    else if (Matches(text, R"(\bhdr(10)?\b)")) tags.push_back("HDR");
    std::smatch size;
    static const std::regex kSize(R"((\d+(?:[.,]\d+)?)\s*(GB|MB|TB)\b)", std::regex::ECMAScript | std::regex::icase);
    if (std::regex_search(text, size, kSize)) {
        std::string unit = size[2].str();
        for (char& c : unit) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
        std::string number = size[1].str();
        std::replace(number.begin(), number.end(), ',', '.');
        tags.push_back(number + " " + unit);
    }
    std::string joined;
    for (const std::string& tag : tags) joined += (joined.empty() ? "" : " \xC2\xB7 ") + tag;
    return joined;
}

std::vector<PremiumStream> RankPremiumStreams(std::vector<PremiumStream> streams) {
    // A cached low resolution file should not win over a 4K source the viewer chose, so
    // the cache only breaks ties at one resolution. The sort is stable, as JavaScript's is.
    std::stable_sort(streams.begin(), streams.end(), [](const PremiumStream& left, const PremiumStream& right) {
        if (left.quality != right.quality) return left.quality > right.quality;
        return left.cached && !right.cached;
    });
    return streams;
}

std::vector<PremiumStream> CapStreamsToHeight(const std::vector<PremiumStream>& streams, int maxHeight) {
    std::vector<PremiumStream> capped;
    for (const PremiumStream& stream : streams) {
        const std::string& label = stream.description.empty() ? stream.title : stream.description;
        if (StreamHeight(label) <= maxHeight) capped.push_back(stream);
    }
    if (!capped.empty()) return capped;
    for (const PremiumStream& stream : streams) {
        if (stream.quality <= 15) capped.push_back(stream);
    }
    return capped;
}

bool IsTorrentioHost(const std::string& url) {
    static const std::regex kHost(R"(^https?:\/\/torrentio\.strem\.fun(?:[:\/?#]|$))",
                                  std::regex::ECMAScript | std::regex::icase);
    return std::regex_search(url, kHost);
}

bool IsLikelyDirectPlayUrl(const std::string& url, const std::vector<std::string>& linkHosts) {
    if (!Matches(url, R"(^https?:\/\/)")) return false;
    if (!linkHosts.empty() && premium::IsPremiumLinkHost(url, linkHosts)) return true;
    return Matches(url, R"(\.(m3u8|mp4|m4v|mkv|webm|mov)(\?|$))");
}

namespace {

struct LanguageMarks {
    const char* code;
    // Country flags, as two capital letters, and the words release names use for the language.
    std::vector<std::string> flags;
    std::vector<std::string> words;
};

const std::vector<LanguageMarks>& AllLanguageMarks() {
    static const std::vector<LanguageMarks> marks = {
        {"en", {"GB", "US", "AU", "NZ", "IE"}, {"eng", "english"}},
        {"ja", {"JP"}, {"jap", "japanese", "jpn"}},
        {"fr", {"FR"}, {"fre", "french", "vff", "vfq", "vf2", "vfi", "truefrench", "fra"}},
        {"de", {"DE", "AT"}, {"ger", "german", "deu"}},
        {"es", {"ES", "MX", "AR"}, {"spa", "spanish", "latino", "castellano", "esp"}},
        {"it", {"IT"}, {"ita", "italian"}},
        {"pt", {"PT", "BR"}, {"por", "portuguese", "dublado"}},
        {"ko", {"KR"}, {"kor", "korean"}},
        {"hi", {"IN"}, {"hin", "hindi"}},
        {"ru", {"RU"}, {"rus", "russian"}},
        {"uk", {"UA"}, {"ukr", "ukrainian"}},
        {"pl", {"PL"}, {"pol", "polish", "lektor"}},
        {"zh", {"CN", "TW", "HK"}, {"chi", "chinese", "mandarin"}},
        {"ar", {"SA", "AE", "EG"}, {"ara", "arabic"}},
        {"tr", {"TR"}, {"tur", "turkish"}},
        {"nl", {"NL", "BE"}, {"dut", "dutch"}},
        {"sv", {"SE"}, {"swe", "swedish"}},
        {"th", {"TH"}, {"tha", "thai"}},
    };
    return marks;
}

// The flags in a name: each pair of regional indicator letters, U+1F1E6 to U+1F1FF, as its two capitals.
std::vector<std::string> FlagsIn(const std::string& text) {
    std::vector<std::string> flags;
    std::string pending;
    const auto byte = [&](std::size_t at) { return static_cast<unsigned char>(text[at]); };
    for (std::size_t i = 0; i < text.size(); ++i) {
        if (i + 3 < text.size() && byte(i) == 0xF0 && byte(i + 1) == 0x9F && byte(i + 2) == 0x87 && byte(i + 3) >= 0xA6 &&
            byte(i + 3) <= 0xBF) {
            pending += static_cast<char>('A' + (byte(i + 3) - 0xA6));
            i += 3;
            if (pending.size() == 2) {
                flags.push_back(pending);
                pending.clear();
            }
        } else {
            pending.clear();
        }
    }
    return flags;
}

// Whether a lower-case name has a word on its own, between non-letters, as release names separate them.
bool HasWord(const std::string& lower, const std::string& word) {
    for (std::size_t at = lower.find(word); at != std::string::npos; at = lower.find(word, at + 1)) {
        const bool before = at == 0 || !std::isalpha(static_cast<unsigned char>(lower[at - 1]));
        const std::size_t end = at + word.size();
        const bool after = end >= lower.size() || !std::isalpha(static_cast<unsigned char>(lower[end]));
        if (before && after) return true;
    }
    return false;
}

}  // namespace

int LanguageFit(const std::string& description, const std::string& language) {
    if (language.empty()) return 0;
    std::string lower = description;
    for (char& c : lower) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    // "Multi-sub" is subtitles, not audio, so it is read as subtitles before MULTi is looked for.
    for (const char* subs : {"multi-subs", "multi-sub", "multi.subs", "multi.sub", "multisubs", "multisub", "multi subs", "multi sub"}) {
        for (std::size_t at = lower.find(subs); at != std::string::npos; at = lower.find(subs)) lower.replace(at, std::string(subs).size(), "subs");
    }
    const std::vector<std::string> flags = FlagsIn(description);
    bool wanted = false;
    bool other = false;
    for (const LanguageMarks& marks : AllLanguageMarks()) {
        bool speaks = std::any_of(marks.words.begin(), marks.words.end(), [&](const std::string& word) { return HasWord(lower, word); });
        for (const std::string& flag : marks.flags) {
            if (std::find(flags.begin(), flags.end(), flag) != flags.end()) speaks = true;
        }
        if (!speaks) continue;
        if (language == marks.code) wanted = true;
        else other = true;
    }
    // A flag the table does not name is still another language.
    for (const std::string& flag : flags) {
        const bool known = std::any_of(AllLanguageMarks().begin(), AllLanguageMarks().end(), [&](const LanguageMarks& marks) {
            return std::find(marks.flags.begin(), marks.flags.end(), flag) != marks.flags.end();
        });
        if (!known) other = true;
    }
    // MULTi and dual-audio releases carry more than one track, and their first is often a dub.
    if (HasWord(lower, "multi") || HasWord(lower, "dual")) other = true;
    // Torrentio flags only the languages that are not English, so an unmarked name is English.
    if (language == "en" && !other) return 0;
    if (wanted && !other) return 0;
    if (wanted) return 1;
    return -1;
}

std::vector<PremiumStream> KeepLanguage(const std::vector<PremiumStream>& streams, const std::string& language) {
    if (language.empty()) return streams;
    std::vector<std::pair<int, PremiumStream>> fitted;
    for (const PremiumStream& stream : streams) {
        const int fit = LanguageFit(stream.description.empty() ? stream.title : stream.description, language);
        // Only a release in that language alone: a multilingual file that also has it can open on another track.
        if (fit == 0) fitted.emplace_back(fit, stream);
    }
    std::stable_sort(fitted.begin(), fitted.end(), [](const auto& left, const auto& right) { return left.first < right.first; });
    std::vector<PremiumStream> kept;
    for (auto& entry : fitted) kept.push_back(std::move(entry.second));
    return kept;
}

std::string ErrorMessage(const std::string& reason) {
    static const std::map<std::string, std::string> kMessages = {
        {"not-in-library", "No playable stream was found. It may not be cached on TVM Premium yet."},
        {"empty", "Torrentio returned no streams for this title. Try another episode, or retry later."},
        {"unsupported",
         "This file could not be opened. TVM Premium may have returned a broken link, or the format is not playable."},
        {"needs-auth", "Your TVM Premium key isn't working."},
        {"expired", "TVM Premium has run out."},
        {"rate-limited", "TVM Premium is busy. Try again in a minute."},
        {"not-ready", "Can't reach TVM to set up TVM Premium."},
        {"not-configured", "TVM Premium is off for this account."},
        {"timeout", "Finding a playable stream took too long. Press Retry, or Back to choose another title."},
        {"internal", "Playback failed inside TVM. Retry, or check that core is running."},
        {"no-language", "No source in the chosen audio language was found for this title. Try another language or quality."},
    };
    const auto found = kMessages.find(reason);
    if (found != kMessages.end()) return found->second;
    const std::string trimmed = util::Trim(reason);
    return trimmed.empty() ? kMessages.at("internal") : trimmed;
}

Resolver::Resolver(premium::Client& premium, catalog::CatalogService& catalog, http::Transport transport)
    : premium_(premium), catalog_(catalog), transport_(std::move(transport)) {}

std::optional<std::string> Resolver::ResolveTorrentioUrl(const std::string& url, int hops) const {
    if (!IsTorrentioHost(url)) return url;
    if (hops >= kMaxResolveHops) return std::nullopt;

    http::Options options;
    options.userAgent = kTorrentioAgent;
    options.timeoutMs = kTorrentioTimeoutMs;
    options.followRedirects = false;
    // A resolve answers with a redirect or a little JSON. Anything large is not an answer.
    options.maxBytes = 1024 * 1024;
    const std::optional<http::Response> response = transport_(url, options);
    if (!response.has_value()) return std::nullopt;

    if (!response->location.empty()) {
        std::string next = response->location;
        // A relative Location is on the same host.
        if (next.front() == '/') next = std::string(kTorrentioBase) + next;
        if (IsTorrentioHost(next)) return ResolveTorrentioUrl(next, hops + 1);
        return http::IsWebUrl(next) ? std::optional<std::string>(next) : std::nullopt;
    }
    if (Lower(response->contentType).find("json") == std::string::npos) return std::nullopt;
    const nlohmann::json body = nlohmann::json::parse(response->body, nullptr, false);
    const std::string target = body.is_object() ? JsonText(body, "url") : std::string();
    if (!Matches(target, R"(^https?:\/\/)")) return std::nullopt;
    return IsTorrentioHost(target) ? ResolveTorrentioUrl(target, hops + 1) : std::optional<std::string>(target);
}

std::vector<PremiumStream> Resolver::FetchTorrentioStreams(const std::string& token, const PlayId& id) const {
    const std::optional<premium::Config> config = premium_.GetConfig();
    if (!config || !config->valid()) return {};
    const std::string base =
        std::string(kTorrentioBase) + "/" + util::FormEncode(config->torrentio) + "=" + util::FormEncode(token);
    std::set<std::string> seen;
    std::vector<PremiumStream> streams;
    for (const std::string& path : TorrentioStreamPaths(id.imdb, id.season, id.episode)) {
        http::Options options;
        options.userAgent = kTorrentioAgent;
        options.accept = "application/json";
        options.timeoutMs = kTorrentioTimeoutMs;
        const std::optional<http::Response> response = transport_(base + "/" + path, options);
        if (!response.has_value() || !response->ok()) continue;
        const nlohmann::json body = nlohmann::json::parse(response->body, nullptr, false);
        if (!body.is_object() || !body.contains("streams") || !body["streams"].is_array()) continue;
        for (const nlohmann::json& raw : body["streams"]) {
            std::optional<PremiumStream> stream = ParsePremiumStream(raw);
            if (!stream.has_value() || !seen.insert(stream->url).second) continue;
            streams.push_back(std::move(*stream));
        }
        if (!streams.empty()) break;
    }
    return streams;
}

Resolution Resolver::PlayFromLink(const std::string& link, const std::string& fallbackTitle) const {
    Resolution result;
    if (!catalog::title::IsHttpUrl(link)) {
        result.reason = "unsupported";
        return result;
    }
    const std::optional<premium::Config> config = premium_.GetConfig();
    const std::vector<std::string> hosts = config ? config->linkHosts : std::vector<std::string>{};
    if (IsLikelyDirectPlayUrl(link, hosts)) {
        result.url = link;
        result.title = StreamTitle(FileNameOf(link), fallbackTitle);
        return result;
    }
    result.reason = "unsupported";
    return result;
}

Resolution Resolver::PlayFromTorrentio(PlayId id, const ResolveInput& input) const {
    Resolution last;
    last.reason = "empty";
    const std::optional<std::string> token = premium_.Token();
    if (!token.has_value() || token->empty()) {
        last.reason = "not-configured";
        return last;
    }
    const std::optional<premium::Config> config = premium_.GetConfig();
    if (!config || !config->valid()) {
        last.reason = "not-ready";
        return last;
    }
    // A series opened without an episode plays its first one, as the Node core does.
    if (!id.season.has_value() || !id.episode.has_value()) {
        try {
            const std::optional<catalog::TitleMeta> meta = catalog_.Meta(id.imdb);
            if (meta.has_value() && meta->item.kind == "series" && !meta->children.empty()) {
                const catalog::MediaItem& first = meta->children.front();
                if (!id.season.has_value()) id.season = first.season;
                if (!id.episode.has_value()) id.episode = first.episode;
            }
        } catch (const std::exception&) {
            // Without the episodes the title is asked for as a movie, then as a series.
        }
    }

    const std::vector<PremiumStream> streams = FetchTorrentioStreams(*token, id);
    const std::vector<PremiumStream> capped = CapStreamsToHeight(RankPremiumStreams(streams), input.maxHeight);
    // A language asked for is a must: a stream in another language is never played or saved instead.
    const std::vector<PremiumStream> ranked = KeepLanguage(capped, input.language);
    if (!input.language.empty() && ranked.empty() && !capped.empty()) {
        last.reason = "no-language";
        return last;
    }

    // The quality menu offers the best twelve streams, best first, so it stays a short list.
    constexpr std::size_t kChoiceLimit = 12;
    std::vector<StreamChoice> choices;
    std::vector<std::size_t> choiceOf(ranked.size(), 0);
    for (std::size_t i = 0; i < ranked.size() && i < kChoiceLimit; ++i) {
        const PremiumStream& stream = ranked[i];
        const int height = StreamHeight(stream.description.empty() ? stream.title : stream.description);
        StreamChoice choice;
        choice.height = height;
        choice.cached = stream.cached;
        // The menu reads "1080p" then a few words on the release, never Torrentio's raw name.
        choice.label = height >= 2160 ? std::string("4K") : std::to_string(height) + "p";
        choice.detail = StreamTags(stream.description.empty() ? stream.title : stream.description);
        if (!stream.cached) choice.detail += (choice.detail.empty() ? "" : " \xC2\xB7 ") + std::string("Not cached");
        choice.url = stream.url;
        choiceOf[i] = choices.size();
        choices.push_back(std::move(choice));
    }

    for (std::size_t i = 0; i < ranked.size() && i < kPlayableStreamLimit; ++i) {
        const std::optional<std::string> resolved = ResolveTorrentioUrl(ranked[i].url);
        if (!resolved.has_value() || IsTorrentioHost(*resolved)) continue;
        Resolution result = PlayFromLink(*resolved, input.title);
        if (result.ok()) {
            result.choices = choices;
            result.chosen = choiceOf[i];
            return result;
        }
        if (result.reason == "needs-auth") return result;
        last = result;
    }
    return last;
}

Resolution Resolver::ResolveChoice(const StreamChoice& choice, const std::string& fallbackTitle) const {
    try {
        const std::optional<std::string> resolved = ResolveTorrentioUrl(choice.url);
        if (resolved.has_value() && !IsTorrentioHost(*resolved)) return PlayFromLink(*resolved, fallbackTitle);
    } catch (const std::exception&) {
        // Reported below as a stream that would not open.
    }
    Resolution failed;
    failed.reason = "not-in-library";
    return failed;
}

std::optional<std::string> Resolver::OwnedLink(const std::string& id, std::string& failureReason) const {
    // pm:t:<torrent>:<fileId> is a file of a torrent in the viewer's library.
    try {
        if (id.rfind("pm:t:", 0) == 0) {
            const std::string rest = id.substr(5);
            const std::size_t colon = rest.find_last_of(':');
            const std::string torrentId = colon == std::string::npos ? rest : rest.substr(0, colon);
            int fileId = colon == std::string::npos ? 0 : std::stoi(rest.substr(colon + 1));
            if (fileId <= 0) {
                const premium::Torrent info = premium_.GetTorrentInfo(torrentId);
                for (const premium::TorrentFile& file : info.files) {
                    const std::string& name = !file.shortName.empty() ? file.shortName : file.name;
                    if (catalog::title::IsPlayableFile(name, std::nullopt)) {
                        fileId = file.id;
                        break;
                    }
                }
            }
            const std::string url = premium_.RequestDownload(torrentId, fileId);
            if (!url.empty()) return url;
        }
    } catch (const premium::RequestError& error) {
        switch (error.failure()) {
            case premium::Failure::NotReady: failureReason = "not-ready"; break;
            case premium::Failure::NeedsAuth: failureReason = "needs-auth"; break;
            case premium::Failure::RateLimited: failureReason = "rate-limited"; break;
            default: failureReason = "not-in-library"; break;
        }
    } catch (const std::exception&) {
        failureReason = "not-in-library";
    }
    return std::nullopt;
}

Resolution Resolver::Resolve(const ResolveInput& input) const {
    Resolution result;
    try {
        if (input.id.rfind("pm:", 0) == 0) {
            if (!premium_.Token().has_value()) {
                result.reason = "not-configured";
                return result;
            }
            std::string failureReason = "not-in-library";
            if (const std::optional<std::string> owned = OwnedLink(input.id, failureReason)) {
                return PlayFromLink(*owned, input.title);
            }
            result.reason = failureReason;
            return result;
        }
        if (const std::optional<PlayId> id = ParsePlayId(input.id)) return PlayFromTorrentio(*id, input);
        static const std::regex kImdb(R"(tt\d+)", std::regex::ECMAScript | std::regex::icase);
        std::smatch match;
        if (std::regex_search(input.id, match, kImdb)) {
            PlayId id;
            id.imdb = Lower(match.str());
            return PlayFromTorrentio(id, input);
        }
        result.reason = "not-in-library";
    } catch (const std::exception&) {
        result.reason = "empty";
    }
    return result;
}

}  // namespace tvm::playback
