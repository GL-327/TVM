#include "catalog/library.h"

#include <optional>
#include <string>

#include "catalog/title.h"
#include "core/js.h"

namespace tvm::catalog {

namespace {

// The genre every library file carries. The recommendations leave it out of the taste profile.
const char kYourFiles[] = "Your files";

// One file as an item, or nothing when the name is not a playable file.
std::optional<MediaItem> ItemFromName(const std::string& id, const std::string& filename,
                                      const std::optional<std::string>& mimeType) {
    if (filename.empty() || !title::IsPlayableFile(filename, mimeType)) return std::nullopt;

    const title::ParsedName parsed = title::ParseFilename(filename);
    const std::optional<title::Episode> episode = title::ParseEpisode(filename);

    MediaItem item;
    item.id = id;
    item.title = parsed.title;
    item.year = parsed.year;
    item.kind = episode.has_value() ? "series" : "file";
    item.synopsis = filename;
    item.genres = {kYourFiles};
    item.playable = true;
    item.hue = js::HueFor(parsed.title);
    item.filename = filename;
    item.mimeType = mimeType;
    item.showTitle = parsed.title;
    if (episode.has_value()) {
        item.season = episode->season;
        item.episode = episode->episode;
    }
    item.episodeName = title::ParseEpisodeTitle(filename);
    return item;
}

// A torrent is listed once finished. A torrent with several playable files,
// or a pack of episodes, is a series rather than a single play.
std::optional<MediaItem> FromTorrent(const premium::Torrent& torrent) {
    const bool ready = torrent.downloadFinished || torrent.progress >= 1.0;
    if (!ready) return std::nullopt;

    int playableCount = 0;
    const premium::TorrentFile* primaryFile = nullptr;
    for (const premium::TorrentFile& file : torrent.files) {
        const std::string& candidate = !file.shortName.empty() ? file.shortName : file.name;
        if (!title::IsPlayableFile(candidate, std::nullopt)) continue;
        ++playableCount;
        if (!primaryFile || file.size > primaryFile->size) primaryFile = &file;
    }

    const int fileId = primaryFile ? primaryFile->id : 0;
    const std::string displayName =
        primaryFile ? (!primaryFile->shortName.empty() ? primaryFile->shortName : primaryFile->name)
                    : torrent.name;
    const std::string itemId = "pm:t:" + torrent.id + ":" + std::to_string(fileId);

    std::optional<MediaItem> item = ItemFromName(itemId, displayName, std::nullopt);
    if (!item.has_value() && !torrent.name.empty() && displayName != torrent.name) {
        item = ItemFromName(itemId, torrent.name, std::nullopt);
    }
    if (!item.has_value()) return std::nullopt;
    if (title::LooksLikePack(item->title, torrent.name) || title::LooksLikePack(item->title, displayName) ||
        playableCount > 1) {
        item->kind = "series";
        item->season.reset();
        item->episode.reset();
        item->episodeName.reset();
    }
    return item;
}

}  // namespace

std::vector<MediaItem> LibraryItems(const std::vector<premium::Torrent>& torrents) {
    std::vector<MediaItem> items;
    for (const premium::Torrent& torrent : torrents) {
        if (std::optional<MediaItem> item = FromTorrent(torrent)) items.push_back(*item);
    }
    return items;
}

}  // namespace tvm::catalog
