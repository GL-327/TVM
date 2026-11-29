#pragma once

// Finds the stream for a title, as the Node core's play() does: an owned TVM Premium file
// plays from its own link, and a catalogue title is looked up on Torrentio through the
// viewer's TVM Premium key. Ported from apps/core/src/providers/torrentio.ts and the
// play path of apps/core/src/providers/media.ts.
//
// The desktop app hands the address to mpv, which plays any container, so the Node core's
// HLS conversion is not needed here. Every request goes through a Transport, so tests
// answer from a fake.

#include <optional>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

#include "core/http.h"

namespace tvm::catalog {
class CatalogService;
}

namespace tvm::premium {
class Client;
}

namespace tvm::playback {

// A catalogue id: tt1234567, or tt1234567:season:episode for an episode.
struct PlayId {
    std::string imdb;
    std::optional<int> season;
    std::optional<int> episode;

    bool operator==(const PlayId&) const = default;
};

std::optional<PlayId> ParsePlayId(const std::string& id);

// A readable title from a stream's file name, for when the catalogue has none: the name is URL-decoded
// ("The%20Boys" is "The Boys") and the release tags, quality and extension are dropped. `fallback` when nothing
// readable is left.
std::string TitleFromFilename(const std::string& filename, const std::string& fallback);

// The Torrentio paths to try for a title, the first that has streams wins.
std::vector<std::string> TorrentioStreamPaths(const std::string& imdb, std::optional<int> season,
                                              std::optional<int> episode);

// One Torrentio stream through TVM Premium.
struct PremiumStream {
    std::string url;
    std::string title;
    int quality = 0;
    bool cached = false;
    std::string description;

    bool operator==(const PremiumStream&) const = default;
};

// How well a stream's name fits an audio language: 0 when it is that language alone, 1 when it carries it beside
// others, and -1 when it is in another language. Torrentio flags the languages that are not English, so a name
// with no language marks counts as English.
int LanguageFit(const std::string& description, const std::string& language);
// The streams in a language alone, in their ranked order. A multilingual release is left out, since it can start
// on another track. Empty language keeps all.
std::vector<PremiumStream> KeepLanguage(const std::vector<PremiumStream>& streams, const std::string& language);

// Nothing for a stream with no address, a refused link, or a camera copy.
std::optional<PremiumStream> ParsePremiumStream(const nlohmann::json& raw);
// The picture height a release names, 1080 when it names none.
int StreamHeight(const std::string& label);
// Physical display height rounded up to the next streaming ladder step.
int ScreenClass(int physicalHeight);
// Keep the best fitting HLS picture variants and their audio groups. Relative addresses become absolute
// because the resulting master is played from a local cache file.
struct HlsSelection {
    std::string master;
    std::vector<int> heights;
    int height = 0;
};
std::optional<HlsSelection> SelectHls(const std::string& master, const std::string& url, int maxHeight);
// A release's name in a few words for the quality menu: its source, its dynamic range and its size, such as
// "BluRay \xC2\xB7 HDR \xC2\xB7 12.4 GB". Empty when the name says none of these.
std::string StreamTags(const std::string& text);
// Highest quality first. Being cached only breaks a tie at one quality.
std::vector<PremiumStream> RankPremiumStreams(std::vector<PremiumStream> streams);
// The streams no taller than `maxHeight`, or the low ones when none is.
std::vector<PremiumStream> CapStreamsToHeight(const std::vector<PremiumStream>& streams, int maxHeight);
bool IsTorrentioHost(const std::string& url);
// A resolved TVM Premium CDN link (matching config.linkHosts), or a direct media file address, plays as it is.
bool IsLikelyDirectPlayUrl(const std::string& url, const std::vector<std::string>& linkHosts = {});

// How many streams are tried before giving up, as the Node core tries them.
inline constexpr std::size_t kPlayableStreamLimit = 5;

// The stream to play, or why there is none. `reason` is one of the Node core's reasons:
// not-configured, needs-auth, empty, unsupported, not-in-library.
// A stream the viewer can switch to from the quality menu: its height and a short name, and the Torrentio
// address it resolves from.
struct StreamChoice {
    std::string label;
    std::string detail;
    std::string url;
    int height = 0;
    bool cached = false;
};

std::string VersionLabel(const nlohmann::json& version);
std::string PlaybackTransport(const std::string& url, const std::string& engine, const std::string& transport);

struct Resolution {
    std::string url;
    std::string title;
    std::string reason;
    // Every ranked stream for a catalogue title, best first, and the one that is playing.
    std::vector<StreamChoice> choices;
    std::size_t chosen = 0;
    std::string hlsSource;
    std::vector<int> hlsHeights;
    int hlsHeight = 0;
    int bestHeight = 0;

    nlohmann::json subtitles = nlohmann::json::array();
    nlohmann::json segments = nlohmann::json::object();
    std::string originalLanguage;
    std::string transport;
    nlohmann::json version = nullptr;
    nlohmann::json versions = nlohmann::json::array();
    nlohmann::json preferences = nullptr;
    std::string ytdlpPath;
    bool ok() const { return !url.empty(); }
};

// The viewer-facing message for a reason, from apps/ui/src/data/playbackErrors.ts.
std::string ErrorMessage(const std::string& reason);

struct ResolveInput {
    std::string id;
    // The title the screen opened with. Used as the stream's title when the file name gives none.
    std::string title;
    int maxHeight = 2160;
    // The audio language the file must have, as an ISO code such as "en", or empty for any. A stream whose
    // name says it is in another language is never chosen; when none fits, the reason is "no-language".
    std::string language;
};

class Resolver {
public:
    Resolver(premium::Client& premium, catalog::CatalogService& catalog, http::Transport transport = http::Send);

    // Blocks on the network. Never throws.
    Resolution Resolve(const ResolveInput& input) const;
    // The file behind one of a resolution's choices, for the quality menu. Never throws.
    Resolution ResolveChoice(const StreamChoice& choice, const std::string& fallbackTitle) const;

    // Follows Torrentio's resolve address to the file it points at. Nothing when it points back at
    // Torrentio, which is its placeholder for a file TVM Premium has not cached.
    std::optional<std::string> ResolveTorrentioUrl(const std::string& url, int hops = 0) const;
    std::vector<PremiumStream> FetchTorrentioStreams(const std::string& token, const PlayId& id) const;

private:
    Resolution PlayFromLink(const std::string& link, const std::string& fallbackTitle) const;
    Resolution PlayFromTorrentio(PlayId id, const ResolveInput& input) const;
    std::optional<std::string> OwnedLink(const std::string& id, std::string& failureReason) const;

    premium::Client& premium_;
    catalog::CatalogService& catalog_;
    http::Transport transport_;
};

}  // namespace tvm::playback
