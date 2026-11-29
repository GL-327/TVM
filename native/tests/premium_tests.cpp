// TVM Premium tests: file-name reading, runtime config caching, legacy device
// key purging, the library as catalogue items, the client (status, torrents,
// requestdl, createtorrent, checkcached, 429/auth/expired errors) against fake
// hosts, and the status-only TVM Premium screen through the shell.

#include <windows.h>

#include <filesystem>
#include <fstream>
#include <functional>
#include <map>
#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include <nlohmann/json.hpp>

#include "catalog/library.h"
#include "catalog/media_item.h"
#include "catalog/premium.h"
#include "catalog/title.h"
#include "core/http.h"
#include "core/paths.h"
#include "core/prefs.h"
#include "core/util.h"
#include "fake_network.h"
#include "harness.h"
#include "motion/preferences.h"
#include "nav/focus_tree.h"
#include "ui/preferences_store.h"
#include "ui/premium_screen.h"
#include "ui/screen_base.h"
#include "ui/shell.h"

namespace {

namespace fs = std::filesystem;
using tvm::catalog::MediaItem;
using tvm::premium::Client;
using tvm::premium::ClientOptions;
using tvm::premium::Config;
using tvm::premium::Status;
using tvm::premium::Torrent;
using tvm::premium::TorrentFile;
using tvm::testing::Answer;
using tvm::testing::FakeNetwork;
using tvm::testing::HeaderOf;
using tvm::testing::TempFolder;
using tvm::ui::Command;
using tvm::ui::PremiumScreen;
using tvm::ui::PremiumView;
using tvm::ui::Shell;

Config FakeConfig() {
    Config cfg;
    cfg.api = "https://api.premium.test/v1/api";
    cfg.torrentio = "premium_key";
    cfg.linkHosts = {"premium.test", "cdn.premium.test"};
    return cfg;
}

ClientOptions Options(const fs::path& dir, FakeNetwork& network,
                      std::string token = {},
                      std::optional<Config> cfg = FakeConfig()) {
    ClientOptions opts;
    opts.dataDir = dir;
    opts.token = std::move(token);
    opts.transport = network.Transport();
    opts.config = std::move(cfg);
    return opts;
}

// --------------------------------------------------------------- file names

TEST(title_reads_show_name_and_year_from_a_release) {
    REQUIRE_EQ(tvm::catalog::title::ParseFilename("Dune.Part.Two.2024.1080p.BluRay.x264.mkv"),
               (tvm::catalog::title::ParsedName{"Dune Part Two", 2024}));
}

TEST(title_keeps_a_plain_name) {
    REQUIRE_EQ(tvm::catalog::title::ParseFilename("holiday-video.mp4").title, std::string("holiday-video"));
}

TEST(title_drops_episode_names_from_the_show_name) {
    REQUIRE_EQ(tvm::catalog::title::ParseFilename("Stranger.Things.S04E01.Chapter.One.The.Hellfire.Club.1080p.mkv"),
               (tvm::catalog::title::ParsedName{"Stranger Things", std::nullopt}));
    REQUIRE_EQ(tvm::catalog::title::ParseFilename("The.Boys.S01.Complete.1080p.mkv").title, std::string("The Boys"));
}

TEST(title_recognises_playable_files) {
    REQUIRE(tvm::catalog::title::IsPlayableFile("a.mkv"));
    REQUIRE(!tvm::catalog::title::IsPlayableFile("notes.txt"));
    REQUIRE(!tvm::catalog::title::IsPlayableFile("Film.en.srt"));
    REQUIRE(!tvm::catalog::title::IsPlayableFile("song.flac", std::string("audio/flac")));
    REQUIRE(tvm::catalog::title::IsPlayableFile("clip.bin", std::string("video/mp4")));
}

TEST(title_treats_season_packs_as_packs_and_single_episodes_as_plays) {
    using tvm::catalog::title::LooksLikePack;
    REQUIRE(LooksLikePack("The Boys", "The.Boys.S01.2160p.mkv"));
    REQUIRE(!LooksLikePack("The Boys", "The.Boys.S01E01.mkv"));
    REQUIRE(!LooksLikePack("The Boys", "The.Boys.S01.E01.mkv"));
    REQUIRE(LooksLikePack("The Boys", "The.Boys.S01E01-08.mkv"));
    REQUIRE(LooksLikePack("Breaking Bad", "Breaking.Bad.S01-S05.1080p.mkv"));
}

TEST(title_reads_season_and_episode) {
    using tvm::catalog::title::Episode;
    using tvm::catalog::title::ParseEpisode;
    REQUIRE_EQ(ParseEpisode("The.Boys.S01E05.1080p.mkv"), std::optional<Episode>(Episode{1, 5}));
    REQUIRE_EQ(ParseEpisode("The.Boys.S01.E05.1080p.mkv"), std::optional<Episode>(Episode{1, 5}));
    REQUIRE_EQ(ParseEpisode("Show 2x09.mp4"), std::optional<Episode>(Episode{2, 9}));
    REQUIRE_EQ(ParseEpisode("Show Season 2 Episode 9.mkv"), std::optional<Episode>(Episode{2, 9}));
    REQUIRE(!ParseEpisode("Movie.2024.mkv").has_value());
    REQUIRE(!ParseEpisode("The.Boys.S01E01-08.mkv").has_value());
    REQUIRE_EQ(tvm::catalog::title::ParseSeason("The.Boys.S01.Complete.mkv"), std::optional<int>(1));
    REQUIRE(!tvm::catalog::title::ParseSeason("Movie.2024.mkv").has_value());
}

TEST(title_reads_the_chapter_name_after_the_episode) {
    REQUIRE_EQ(tvm::catalog::title::ParseEpisodeTitle("The Boys S01E01 The Name of the Game.mkv"),
               std::optional<std::string>("The Name of the Game"));
    REQUIRE(!tvm::catalog::title::ParseEpisodeTitle("The.Boys.S01E01.mkv").has_value());
}

// ------------------------------------------------------------ config caching

TEST(premium_config_parses_from_accounts_config_and_caches_on_disk) {
    TempFolder folder;
    const nlohmann::json publicConfig = {
        {"flags", {{"patchNotesPopup", true}}},
        {"premium", {
            {"api", "https://api.premium.test/v1/api/"},
            {"torrentio", "premium_key"},
            {"linkHosts", {"premium.test", ".cdn.premium.test"}},
        }},
    };
    const std::optional<Config> parsed = tvm::premium::ParseConfig(publicConfig);
    REQUIRE(parsed.has_value());
    REQUIRE_EQ(parsed->api, std::string("https://api.premium.test/v1/api"));
    REQUIRE_EQ(parsed->torrentio, std::string("premium_key"));
    REQUIRE_EQ(parsed->linkHosts.size(), std::size_t{2});
    REQUIRE_EQ(parsed->linkHosts[1], std::string("cdn.premium.test"));

    tvm::premium::SaveConfig(folder.path(), *parsed);
    const std::optional<Config> loaded = tvm::premium::ReadConfig(folder.path());
    REQUIRE(loaded.has_value());
    REQUIRE(*loaded == *parsed);
}

TEST(premium_link_host_matches_exact_and_subdomains_only) {
    const std::vector<std::string> hosts = {"premium.test", "cdn.premium.test"};
    REQUIRE(tvm::premium::IsPremiumLinkHost("https://cdn.premium.test/dl/file.mkv", hosts));
    REQUIRE(tvm::premium::IsPremiumLinkHost("https://eu-01.cdn.premium.test:8443/dl/file.mkv", hosts));
    REQUIRE(tvm::premium::IsPremiumLinkHost("https://premium.test/video", hosts));
    REQUIRE(!tvm::premium::IsPremiumLinkHost("https://notpremium.test/video", hosts));
    REQUIRE(!tvm::premium::IsPremiumLinkHost("https://evil.example/cdn.premium.test/video", hosts));
}

TEST(legacy_device_keys_are_ignored_and_deleted) {
    TempFolder folder;
    const fs::path secretsDir = tvm::paths::SecretsDir(folder.path());
    fs::create_directories(secretsDir);
    const fs::path oldKey = secretsDir / L"premium-key";
    const fs::path legacyKey = secretsDir / L"rd-token";
    { std::ofstream(oldKey) << "stale-device-key"; }
    { std::ofstream(legacyKey) << "stale-legacy-key"; }
    REQUIRE(fs::exists(oldKey));
    REQUIRE(fs::exists(legacyKey));

    FakeNetwork network([](const std::string&) { return std::optional<tvm::http::Response>{}; });
    Client client(Options(folder.path(), network, ""));
    REQUIRE(!client.Token().has_value());
    REQUIRE(!fs::exists(oldKey));
    REQUIRE(!fs::exists(legacyKey));
}

// ------------------------------------------------------------------- library

TEST(library_items_list_finished_torrents_and_mark_packs_as_series) {
    Torrent film;
    film.id = "101";
    film.name = "Dune.Part.Two.2024.2160p.mkv";
    film.downloadFinished = true;
    film.progress = 1.0;
    film.files = {TorrentFile{7, "Dune.Part.Two.2024.2160p.mkv", "Dune.Part.Two.2024.2160p.mkv", 24000000000.0}};

    Torrent pending;
    pending.id = "102";
    pending.name = "Still.Downloading.2025.mkv";
    pending.downloadFinished = false;
    pending.progress = 0.4;
    pending.files = {TorrentFile{1, "Still.Downloading.2025.mkv", "Still.Downloading.2025.mkv", 1000.0}};

    Torrent pack;
    pack.id = "103";
    pack.name = "The.Boys.S01.Complete.1080p";
    pack.downloadFinished = true;
    pack.progress = 1.0;
    pack.files = {
        TorrentFile{10, "The.Boys.S01E01.1080p.mkv", "The.Boys.S01E01.1080p.mkv", 2000.0},
        TorrentFile{11, "The.Boys.S01E02.1080p.mkv", "The.Boys.S01E02.1080p.mkv", 2500.0},
    };

    const std::vector<MediaItem> items = tvm::catalog::LibraryItems({film, pending, pack});
    REQUIRE_EQ(items.size(), std::size_t{2});
    REQUIRE_EQ(items[0].id, std::string("pm:t:101:7"));
    REQUIRE_EQ(items[0].title, std::string("Dune Part Two"));
    REQUIRE_EQ(items[0].kind, std::string("file"));
    REQUIRE_EQ(items[1].id, std::string("pm:t:103:11"));
    REQUIRE_EQ(items[1].kind, std::string("series"));
    REQUIRE(!items[1].season.has_value());
}

// -------------------------------------------------------------------- client

TEST(premium_status_reports_not_ready_without_cached_config) {
    TempFolder folder;
    FakeNetwork network([](const std::string&) { return std::optional<tvm::http::Response>{}; });
    Client client(Options(folder.path(), network, "k1", std::nullopt));
    const Status status = client.GetStatus();
    REQUIRE(status.configured);
    REQUIRE(!status.premium);
    REQUIRE_EQ(status.error, std::string("not-ready"));
    REQUIRE(network.requests.empty());
}

TEST(premium_status_reads_user_me_active_expired_auth_and_rate_limit) {
    TempFolder folder;
    std::function<std::optional<tvm::http::Response>(const std::string&)> handler;
    FakeNetwork network([&](const std::string& url) { return handler(url); });
    Client client(Options(folder.path(), network, "k-active"));

    handler = [](const std::string& url) -> std::optional<tvm::http::Response> {
        if (url == "https://api.premium.test/v1/api/user/me") {
            return Answer(200, R"({"success":true,"data":{"email":"owner@private.test","plan":2,"premium_expires_at":"2099-01-12T00:00:00Z","is_subscribed":true}})");
        }
        return Answer(401, R"({"success":false,"error":"BAD_TOKEN","detail":"invalid"})");
    };
    const Status active = client.GetStatus();
    REQUIRE(active.configured);
    REQUIRE(active.premium);
    REQUIRE(active.error.empty());
    REQUIRE_EQ(HeaderOf(network.requests.back().options, "Authorization"), std::optional<std::string>("Bearer k-active"));

    // Expired plan (plan == 0)
    handler = [](const std::string&) {
        return Answer(200, R"({"success":true,"data":{"plan":0,"premium_expires_at":"2020-01-01T00:00:00Z","is_subscribed":false}})");
    };
    const Status expired = client.GetStatus();
    REQUIRE(expired.configured);
    REQUIRE(!expired.premium);
    REQUIRE_EQ(expired.error, std::string("expired"));

    // 401 -> needs-auth
    handler = [](const std::string&) {
        return Answer(401, R"({"success":false,"error":"BAD_TOKEN"})");
    };
    REQUIRE_EQ(client.GetStatus().error, std::string("needs-auth"));

    // 429 -> rate-limited
    handler = [](const std::string&) {
        tvm::http::Response r = Answer(429, R"({"success":false,"error":"RATE_LIMIT"})");
        r.retryAfter = "30";
        return r;
    };
    REQUIRE_EQ(client.GetStatus().error, std::string("rate-limited"));
}

TEST(premium_client_fetches_torrents_info_requestdl_createtorrent_and_checkcached) {
    TempFolder folder;
    FakeNetwork network([](const std::string& url) -> std::optional<tvm::http::Response> {
        if (url == "https://api.premium.test/v1/api/torrents/mylist?limit=1000") {
            return Answer(200, R"({"success":true,"data":[{"id":42,"hash":"abc","name":"Film.2024.mkv","size":500,"download_finished":true,"progress":1.0,"created_at":"2026-01-01T00:00:00Z","files":[{"id":7,"name":"Film.2024.mkv","short_name":"Film.2024.mkv","size":500}]}]})");
        }
        if (url == "https://api.premium.test/v1/api/torrents/mylist?id=42") {
            return Answer(200, R"({"success":true,"data":{"id":42,"hash":"abc","name":"Film.2024.mkv","size":500,"download_finished":true,"progress":1.0,"files":[{"id":7,"name":"Film.2024.mkv","short_name":"Film.2024.mkv","size":500}]}})");
        }
        if (url == "https://api.premium.test/v1/api/torrents/requestdl?token=k1&torrent_id=42&file_id=7") {
            return Answer(200, R"({"success":true,"data":"https://cdn.premium.test/dl/42/Film.2024.mkv"})");
        }
        if (url == "https://api.premium.test/v1/api/torrents/createtorrent") {
            return Answer(200, R"({"success":true,"data":{"torrent_id":99}})");
        }
        if (url == "https://api.premium.test/v1/api/torrents/checkcached?hash=h1,h2&format=object&list_files=true") {
            return Answer(200, R"({"success":true,"data":{"h1":{"name":"Film"}}})");
        }
        return Answer(404, "{}");
    });
    Client client(Options(folder.path(), network, "k1"));

    const std::vector<Torrent> list = client.Torrents();
    REQUIRE_EQ(list.size(), std::size_t{1});
    REQUIRE_EQ(list[0].id, std::string("42"));
    REQUIRE_EQ(list[0].files.size(), std::size_t{1});

    const Torrent info = client.GetTorrentInfo("42");
    REQUIRE_EQ(info.id, std::string("42"));
    REQUIRE_EQ(info.files[0].id, 7);

    const std::string dl = client.RequestDownload("42", 7);
    REQUIRE_EQ(dl, std::string("https://cdn.premium.test/dl/42/Film.2024.mkv"));
    REQUIRE_EQ(HeaderOf(network.requests.back().options, "Authorization"), std::optional<std::string>("Bearer k1"));

    const std::string created = client.CreateTorrent("magnet:?xt=urn:btih:abc");
    REQUIRE_EQ(created, std::string("99"));
    REQUIRE_EQ(network.requests.back().options.method, std::string("POST"));

    const nlohmann::json cached = client.CheckCached({"h1", "h2"});
    REQUIRE(cached.is_object() && cached.contains("h1"));
}

// -------------------------------------------------------------------- screen

struct DummyScreen final : public tvm::ui::ScreenBase {
    void Layout(double, double) override {}
    void Paint(tvm::ui::Painter&) const override {}
};

TEST(premium_screen_is_status_only_for_on_off_and_errors) {
    PremiumScreen screen;
    screen.Layout(1920.0, 1080.0);
    REQUIRE_EQ(screen.Facts().size(), std::size_t{1});
    REQUIRE_EQ(screen.Facts()[0], (std::pair<std::string, std::string>{"Status", "..."}));

    // On
    PremiumView on;
    on.loaded = true;
    on.configured = true;
    on.premium = true;
    screen.SetView(on);
    REQUIRE_EQ(screen.Facts()[0], (std::pair<std::string, std::string>{"Status", "TVM Premium is on"}));

    // Off (accounts service returned null)
    PremiumView off;
    off.loaded = true;
    off.configured = false;
    screen.SetView(off);
    REQUIRE_EQ(screen.Facts()[0], (std::pair<std::string, std::string>{"Status", "TVM Premium is off for this account."}));

    // Errors
    PremiumView bad = on;
    bad.error = "needs-auth";
    screen.SetView(bad);
    REQUIRE_EQ(screen.Facts()[0].second, std::string("Your TVM Premium key isn't working."));

    PremiumView expired = on;
    expired.premium = false;
    expired.error = "expired";
    screen.SetView(expired);
    REQUIRE_EQ(screen.Facts()[0].second, std::string("TVM Premium has run out."));

    PremiumView busy = on;
    busy.error = "rate-limited";
    screen.SetView(busy);
    REQUIRE_EQ(screen.Facts()[0].second, std::string("TVM Premium is busy. Try again in a minute."));

    PremiumView notReady = on;
    notReady.error = "not-ready";
    screen.SetView(notReady);
    REQUIRE_EQ(screen.Facts()[0].second, std::string("Can't reach TVM to set up TVM Premium."));

    // Only Privacy & terms button exists — no Paste and save, no Disconnect.
    REQUIRE_EQ(screen.FocusedKey(), std::optional<std::string>("terms"));
    REQUIRE(!screen.Navigate(tvm::nav::Direction::Left, 0.0));
    REQUIRE(!screen.Navigate(tvm::nav::Direction::Right, 0.0));
}

TEST(premium_screen_shell_wiring) {
    TempFolder folder;
    tvm::ui::FilePreferenceStore store(folder.path());
    Shell shell(std::make_unique<DummyScreen>(), store);
    shell.Layout(1920.0, 1080.0);

    Command open;
    open.name = "premium";
    shell.Execute(open, 0.0);
    REQUIRE_EQ(shell.ActiveScreenName(), std::string("premium"));

    auto& screen = dynamic_cast<PremiumScreen&>(shell.ActiveScreen());
    REQUIRE(!screen.view().loaded);

    PremiumView on;
    on.loaded = true;
    on.configured = true;
    on.premium = true;
    shell.SetPremiumView(on);
    REQUIRE(screen.view().loaded);

    const auto cmd = screen.Select(0.0);
    REQUIRE(cmd.has_value());
    REQUIRE_EQ(cmd->name, std::string("legal"));

    PremiumView working = on;
    working.busy = true;
    shell.SetPremiumView(working);
    REQUIRE(!screen.Select(0.0).has_value());
}

}  // namespace
