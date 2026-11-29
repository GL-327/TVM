package com.tvm.privateclient

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.time.Instant
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

/**
 * TVM Premium provider client.
 *
 * Direct port of apps/ios/TVM/TVMPremium.swift and apps/core/src/providers/premium.ts.
 * The provider API base URL, Torrentio config key and CDN link host suffixes are
 * supplied at runtime by the private accounts service (/v1/config) and cached on disk.
 *
 * The key never reaches a log or error message — only the Authorization header,
 * the requestdl token query parameter and the Torrentio path segment.
 */

data class PremiumConfig(
    val api: String,
    val torrentio: String,
    val linkHosts: List<String>,
) {
    fun json(): JSONObject = Json.obj(
        "api" to api,
        "torrentio" to torrentio,
        "linkHosts" to JSONArray(linkHosts),
    )

    fun isLinkHost(url: String): Boolean {
        val host = (runCatching { URI(url).host }.getOrNull() ?: "").lowercase(Locale.US)
        if (host.isEmpty()) return false
        return linkHosts.any { suffix -> host == suffix || host.endsWith(".$suffix") }
    }

    companion object {
        private val TORRENTIO_KEY_RE = Regex("^[a-z0-9_-]{1,64}$", RegexOption.IGNORE_CASE)
        private val HOST_SUFFIX_RE = Regex("^[a-z0-9.-]{2,253}$")
        private val LOCAL_HOSTS = setOf("localhost", "127.0.0.1", "[::1]")

        fun parse(raw: Any?): PremiumConfig? {
            val obj = raw as? JSONObject ?: return null
            val rawApi = (obj.opt("api") as? String)?.trim()?.trimEnd('/') ?: return null
            val uri = runCatching { URI(rawApi) }.getOrNull() ?: return null
            val scheme = uri.scheme?.lowercase(Locale.US) ?: return null
            val host = uri.host?.lowercase(Locale.US) ?: return null
            if (scheme != "https" && !(scheme == "http" && host in LOCAL_HOSTS)) return null
            if (uri.userInfo != null) return null

            val torrentio = (obj.opt("torrentio") as? String)?.trim() ?: return null
            if (!TORRENTIO_KEY_RE.matches(torrentio)) return null

            val rawHosts = obj.opt("linkHosts") as? JSONArray ?: return null
            val hosts = LinkedHashSet<String>()
            for (i in 0 until rawHosts.length()) {
                val entry = (rawHosts.opt(i) as? String)?.trim()?.lowercase(Locale.US)?.trimStart('.') ?: continue
                if (HOST_SUFFIX_RE.matches(entry) && entry.contains('.')) {
                    hosts.add(entry)
                }
            }
            if (hosts.isEmpty()) return null
            return PremiumConfig(api = rawApi, torrentio = torrentio, linkHosts = hosts.toList())
        }
    }
}

data class PremiumTorrentFile(
    val id: Int,
    val name: String,
    val shortName: String?,
    val size: Long = 0,
)

data class PremiumTorrent(
    val id: Int,
    val hash: String,
    val name: String,
    val size: Long,
    val downloadFinished: Boolean,
    val progress: Double,
    val createdAt: String?,
    val files: List<PremiumTorrentFile>,
)

data class PremiumStream(
    val url: String,
    val title: String,
    val name: String,
    val infoHash: String?,
    val fileIdx: Int?,
    val quality: Int,
    val cached: Boolean,
    val phoneHint: Boolean,
    /** The rest of the description (languages as flags, size), for downloads' language rule. */
    val details: String = "",
    val releaseId: String? = null,
)

/** Errors returned by the TVM Premium client. */
sealed class PremiumClientException(message: String) : Exception(message) {
    object NotConfigured : PremiumClientException("not configured")
    object NeedsAuth : PremiumClientException("needs auth")
    object NoConfig : PremiumClientException("no config")
    object RateLimited : PremiumClientException("rate limited")
    data class Failed(val reason: String) : PremiumClientException(reason)
}

class TvmPremium(
    private val configProvider: () -> PremiumConfig? = { null },
    private val ensureConfigProvider: (() -> PremiumConfig?)? = null,
    private val onUnauthorized: ((String) -> Unit)? = null,
) {

    /** Tests inject a key and/or config so they do not have to hit the network. */
    var testToken: String? = null
    var testConfig: PremiumConfig? = null

    /** The TVM Premium key delivered by the accounts service for this session. */
    @Volatile
    private var accountToken: String? = null

    /** Returns true when the key in use changed, so cached library data is stale. */
    fun useAccountToken(token: String?): Boolean {
        val next = token?.trim()?.ifEmpty { null }
        if (next == accountToken) return false
        accountToken = next
        return true
    }

    fun hasAccountToken(): Boolean = accountToken != null

    fun configured(): Boolean = tokenValue() != null

    fun tokenValue(): String? {
        accountToken?.let { return it }
        return testToken?.trim()?.ifEmpty { null }
    }

    fun premiumConfig(): PremiumConfig? = testConfig ?: configProvider()

    fun ensurePremiumConfig(): PremiumConfig? =
        testConfig ?: configProvider() ?: ensureConfigProvider?.invoke()

    suspend fun status(): PremiumStatus {
        if (!configured()) {
            return PremiumStatus(configured = false, premium = false, error = null)
        }
        return try {
            val user = requestJson("/user/me") as? JSONObject
            val plan = Json.int(user?.opt("plan"))
            val rawExpires = Json.string(user?.opt("premium_expires_at"))
            val expiresInstant = rawExpires?.let { runCatching { Instant.parse(it) }.getOrNull() }
            val notExpired = expiresInstant == null || expiresInstant.isAfter(Instant.now())
            val valid = user != null && (plan ?: 0) > 0 && notExpired
            PremiumStatus(
                configured = true,
                premium = valid,
                error = if (user != null && !valid) "expired" else null,
            )
        } catch (_: PremiumClientException.NeedsAuth) {
            PremiumStatus(configured = true, premium = false, error = "needs-auth")
        } catch (_: PremiumClientException.RateLimited) {
            PremiumStatus(configured = true, premium = false, error = "rate-limited")
        } catch (_: PremiumClientException.NoConfig) {
            PremiumStatus(configured = true, premium = false, error = "no-config")
        } catch (_: Exception) {
            PremiumStatus(configured = true, premium = false, error = "unreachable")
        }
    }

    suspend fun torrents(): List<PremiumTorrent> {
        val raw = requestJson("/torrents/mylist?limit=1000")
        val list = objectList(raw)
        val out = ArrayList<PremiumTorrent>(list.size)
        for (item in list) {
            parseTorrent(item)?.let { out.add(it) }
        }
        return out
    }

    suspend fun torrentInfo(id: Int): PremiumTorrent? {
        val raw = requestJson("/torrents/mylist?id=$id")
        return when (raw) {
            is JSONArray -> objectList(raw).firstOrNull()?.let { parseTorrent(it) }
            is JSONObject -> parseTorrent(raw)
            else -> null
        }
    }

    suspend fun requestDownload(torrentId: Int, fileId: Int? = null): String {
        val token = tokenValue() ?: throw PremiumClientException.NotConfigured
        val query = buildString {
            append("token=").append(Json.formEncode(token))
            append("&torrent_id=").append(torrentId)
            if (fileId != null) append("&file_id=").append(fileId)
        }
        val raw = requestJson("/torrents/requestdl?$query")
        val url = raw as? String
        if (url == null || !(url.startsWith("https://", ignoreCase = true) || url.startsWith("http://", ignoreCase = true))) {
            throw PremiumClientException.Failed("TVM Premium returned an invalid download link")
        }
        return url
    }

    suspend fun createTorrent(hashOrMagnet: String): Int {
        val magnet = if (hashOrMagnet.lowercase(Locale.US).startsWith("magnet:")) {
            hashOrMagnet
        } else {
            "magnet:?xt=urn:btih:$hashOrMagnet"
        }
        val fields = linkedMapOf(
            "magnet" to magnet,
            "seed" to "3",
            "allow_zip" to "false",
        )
        val raw = requestJson("/torrents/createtorrent", method = "POST", multipart = fields) as? JSONObject
            ?: throw PremiumClientException.Failed("create torrent")
        return Json.int(raw.opt("torrent_id"))
            ?: throw PremiumClientException.Failed("TVM Premium did not return a torrent id")
    }

    suspend fun checkCached(hashes: List<String>): JSONObject {
        if (hashes.isEmpty()) return JSONObject()
        val encoded = Json.formEncode(hashes.joinToString(","))
        val raw = requestJson("/torrents/checkcached?hash=$encoded&format=object&list_files=true")
        return raw as? JSONObject ?: JSONObject()
    }

    suspend fun waitForTorrentReady(id: Int, attempts: Int = 10): PremiumTorrent {
        for (step in 0 until attempts) {
            val info = torrentInfo(id)
            if (info != null && info.files.isNotEmpty() && (info.downloadFinished || info.progress >= 1.0)) {
                return info
            }
            if (step + 1 < attempts) {
                Thread.sleep(500)
            }
        }
        val last = torrentInfo(id)
        if (last != null && last.files.isNotEmpty()) return last
        throw PremiumClientException.Failed("torrent not ready")
    }

    suspend fun resolveRedirect(url: String): String? {
        if (runCatching { URI(url) }.getOrNull() == null) return null
        if (!isTorrentioHost(url)) return url
        var current: URL = runCatching { URL(url) }.getOrNull() ?: return null
        for (hop in 0 until 3) {
            val conn = runCatching { openConnection(current, "GET", follow = false) }.getOrNull() ?: return null
            try {
                conn.setRequestProperty("User-Agent", "tvm-core")
                conn.setRequestProperty("Accept", "*/*")
                val code = conn.responseCode
                if (code < 0) return null
                val data = readBody(conn, code)
                val location = conn.getHeaderField("Location")
                if (location != null) {
                    val next = runCatching { URL(current, location) }.getOrNull()
                    if (next != null) {
                        if (isTorrentioHost(next.toString())) {
                            current = next
                            continue
                        }
                        return next.toString()
                    }
                }
                val type = conn.getHeaderField("Content-Type")
                if (type != null && type.lowercase(Locale.US).contains("json")) {
                    val body = runCatching { JSONTokener(String(data, Charsets.UTF_8)).nextValue() }
                        .getOrNull() as? JSONObject
                    val next = body?.opt("url") as? String
                    if (next != null && next.startsWith("http")) {
                        if (isTorrentioHost(next)) {
                            current = runCatching { URL(next) }.getOrNull() ?: current
                            continue
                        }
                        return next
                    }
                }
                if (!isTorrentioHost(current.toString())) return current.toString()
                return null
            } catch (_: Exception) {
                return null
            } finally {
                conn.disconnect()
            }
        }
        return null
    }

    suspend fun torrentioStreams(token: String, imdb: String, season: Int?, episode: Int?): List<PremiumStream> {
        val cfg = ensurePremiumConfig() ?: throw PremiumClientException.NoConfig
        val encodedKey = Json.formEncode(cfg.torrentio)
        val encodedToken = Json.formEncode(token)
        val id = TvmTitle.extractImdb(imdb) ?: return emptyList()
        val paths: List<String> = if (season != null && episode != null) {
            listOf(
                "stream/series/$id:$season:$episode.json",
                "stream/series/$id:$season:${String.format(Locale.US, "%02d", episode)}.json",
            )
        } else {
            listOf("stream/movie/$id.json", "stream/series/$id.json")
        }
        val streams = ArrayList<PremiumStream>()
        val seen = HashSet<String>()
        for (host in TORRENTIO_HOSTS) {
            for (path in paths) {
                val url = runCatching { URL("$host/$encodedKey=$encodedToken/$path") }.getOrNull() ?: continue
                val list = fetchTorrentioStreams(url) ?: continue
                for (raw in list) {
                    val stream = parsePremiumStream(raw) ?: continue
                    val key = if (stream.url.isEmpty()) (stream.infoHash ?: "") else stream.url
                    if (key.isEmpty() || !seen.add(key)) continue
                    streams.add(stream)
                }
                if (streams.isNotEmpty()) break
            }
            if (streams.isNotEmpty()) break
        }
        return streams.sortedWith(Comparator<PremiumStream> { left, right ->
            if (left.quality != right.quality) return@Comparator right.quality.compareTo(left.quality)
            if (left.cached != right.cached) return@Comparator if (left.cached) -1 else 1
            0
        })
    }

    fun parsePremiumStream(raw: JSONObject): PremiumStream? {
        val url = Json.string(raw.opt("url")) ?: ""
        val infoHash = Json.string(raw.opt("infoHash")) ?: Json.string(raw.opt("info_hash"))
        if (url.isEmpty() && (infoHash == null || infoHash.isEmpty())) return null
        if (BLOCKED_URL.containsMatchIn(url)) return null
        val name = Json.string(raw.opt("name")) ?: ""
        val titleSource = Json.string(raw.opt("title")) ?: name
        val title = titleSource.split("\n").firstOrNull { it.isNotEmpty() } ?: "Stream"
        val label = "$name $title"
        if (CAM_LABEL.containsMatchIn(label)) return null
        val phoneHint = PHONE_LABEL.containsMatchIn(label)
        val cached = CACHED_LABEL.containsMatchIn(label)
        val fileIdx = Json.int(raw.opt("fileIdx")) ?: Json.int(raw.opt("fileidx"))
        val cleanHash = infoHash?.lowercase(Locale.US)?.takeIf { HEX40.matches(it) }
        val releaseId = cleanHash?.let { "$it:${fileIdx?.toString() ?: ""}" }
        return PremiumStream(
            url = url,
            title = title,
            name = name,
            infoHash = infoHash,
            fileIdx = fileIdx,
            quality = qualityScore(label),
            cached = cached,
            phoneHint = phoneHint,
            details = "$name $titleSource".trim(),
            releaseId = releaseId,
        )
    }

    fun isDirectLink(url: String): Boolean {
        if (premiumConfig()?.isLinkHost(url) == true) return true
        return PLAYABLE_EXTENSION.containsMatchIn(url)
    }

    fun isTorrentioHost(url: String): Boolean {
        val host = (runCatching { URI(url).host }.getOrNull() ?: "").lowercase(Locale.US)
        return host == "torrentio.strem.fun" || host.endsWith(".strem.fun") || host.contains("torrentio")
    }

    private fun qualityScore(label: String): Int {
        if (UHD.containsMatchIn(label)) return 40
        if (HD1080.containsMatchIn(label)) return 30
        if (HD720.containsMatchIn(label)) return 15
        if (SD480.containsMatchIn(label)) return 5
        return 10
    }

    fun streamHeight(label: String): Int {
        if (UHD.containsMatchIn(label)) return 2160
        if (HD1080.containsMatchIn(label)) return 1080
        if (HD720.containsMatchIn(label)) return 720
        if (SD480.containsMatchIn(label)) return 480
        return 1080
    }

    private fun parseTorrent(raw: JSONObject): PremiumTorrent? {
        val id = Json.int(raw.opt("id")) ?: return null
        val name = Json.string(raw.opt("name")) ?: return null
        val files = ArrayList<PremiumTorrentFile>()
        for (file in objectList(raw.opt("files"))) {
            val fileId = Json.int(file.opt("id")) ?: continue
            val fileName = Json.string(file.opt("name")) ?: Json.string(file.opt("short_name")) ?: continue
            files.add(
                PremiumTorrentFile(
                    id = fileId,
                    name = fileName,
                    shortName = Json.string(file.opt("short_name")),
                    size = (file.opt("size") as? Number)?.toLong() ?: 0L,
                ),
            )
        }
        return PremiumTorrent(
            id = id,
            hash = Json.string(raw.opt("hash")) ?: "",
            name = name,
            size = (raw.opt("size") as? Number)?.toLong() ?: 0L,
            downloadFinished = Json.bool(raw.opt("download_finished"), false),
            progress = Json.double(raw.opt("progress")) ?: 0.0,
            createdAt = Json.string(raw.opt("created_at")),
            files = files,
        )
    }

    private fun fetchTorrentioStreams(url: URL): List<JSONObject>? {
        val conn = runCatching { openConnection(url, "GET", follow = true) }.getOrNull() ?: return null
        try {
            conn.setRequestProperty("User-Agent", "tvm-core")
            conn.setRequestProperty("Accept", "application/json")
            val code = conn.responseCode
            if (code !in 200..299) return null
            val data = readBody(conn, code)
            val body = runCatching { JSONTokener(String(data, Charsets.UTF_8)).nextValue() }
                .getOrNull() as? JSONObject ?: return null
            val raw = body.opt("streams")
            if (raw !is JSONArray) return null
            return objectList(raw)
        } catch (_: Exception) {
            return null
        } finally {
            conn.disconnect()
        }
    }

    private fun parseRetryAfterMs(header: String?): Long? {
        val trimmed = header?.trim() ?: return null
        if (trimmed.isEmpty()) return null
        trimmed.toLongOrNull()?.let { return it * 1000L }
        return runCatching {
            val target = ZonedDateTime.parse(trimmed, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()
            maxOf(0L, target.toEpochMilli() - System.currentTimeMillis())
        }.getOrNull()
    }

    private suspend fun requestJson(
        path: String,
        method: String = "GET",
        multipart: Map<String, String>? = null,
        retried: Boolean = false,
    ): Any {
        val token = tokenValue() ?: throw PremiumClientException.NotConfigured
        val cfg = ensurePremiumConfig() ?: throw PremiumClientException.NoConfig
        val url = runCatching { URL(cfg.api + path) }.getOrNull()
            ?: throw PremiumClientException.Failed("bad url")
        val conn = openConnection(url, method, follow = false)
        try {
            conn.setRequestProperty("Authorization", "Bearer $token")
            conn.setRequestProperty("User-Agent", "tvm-core")
            if (multipart != null) {
                val boundary = "TVM-${UUID.randomUUID()}"
                val payload = buildMultipart(boundary, multipart)
                conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
                conn.doOutput = true
                conn.outputStream.use { it.write(payload) }
            }
            val code = conn.responseCode
            if (code < 0) throw PremiumClientException.Failed("no response")
            val data = readBody(conn, code)
            if (code == 429) {
                val retryMs = parseRetryAfterMs(conn.getHeaderField("Retry-After"))
                if (!retried && retryMs != null && retryMs in 1L..3_000L) {
                    Thread.sleep(retryMs)
                    return requestJson(path, method, multipart, retried = true)
                }
                throw PremiumClientException.RateLimited
            }
            if (code == 401 || code == 403) {
                if (code == 401) onUnauthorized?.invoke(token)
                throw PremiumClientException.NeedsAuth
            }
            val parsed = if (data.isEmpty()) {
                null
            } else {
                runCatching { JSONTokener(String(data, Charsets.UTF_8)).nextValue() }.getOrNull() as? JSONObject
            }
            if (parsed != null && parsed.opt("success") == false) {
                val errCode = parsed.opt("error") as? String
                if (errCode == "BAD_TOKEN" || errCode == "AUTH_ERROR") {
                    onUnauthorized?.invoke(token)
                    throw PremiumClientException.NeedsAuth
                }
                val detail = Json.string(parsed.opt("detail")) ?: errCode ?: "TVM Premium replied $code"
                throw PremiumClientException.Failed(detail)
            }
            if (code !in 200..299 || parsed == null) {
                throw PremiumClientException.Failed("TVM Premium replied $code")
            }
            return parsed.opt("data") ?: JSONObject.NULL
        } finally {
            conn.disconnect()
        }
    }

    private fun buildMultipart(boundary: String, fields: Map<String, String>): ByteArray {
        val out = ByteArrayOutputStream()
        for ((name, value) in fields) {
            out.write("--$boundary\r\n".toByteArray(Charsets.UTF_8))
            out.write("Content-Disposition: form-data; name=\"$name\"\r\n\r\n".toByteArray(Charsets.UTF_8))
            out.write(value.toByteArray(Charsets.UTF_8))
            out.write("\r\n".toByteArray(Charsets.UTF_8))
        }
        out.write("--$boundary--\r\n".toByteArray(Charsets.UTF_8))
        return out.toByteArray()
    }

    private fun openConnection(url: URL, method: String, follow: Boolean): HttpURLConnection {
        val conn = url.openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.instanceFollowRedirects = follow
        conn.connectTimeout = TIMEOUT_MS
        conn.readTimeout = TIMEOUT_MS
        conn.useCaches = false
        return conn
    }

    private fun readBody(conn: HttpURLConnection, code: Int): ByteArray {
        val stream = if (code in 200..399) {
            runCatching { conn.inputStream }.getOrNull() ?: conn.errorStream
        } else {
            conn.errorStream
        }
        return stream?.use { runCatching { it.readBytes() }.getOrDefault(ByteArray(0)) } ?: ByteArray(0)
    }

    private fun objectList(value: Any?): List<JSONObject> {
        val array = value as? JSONArray ?: return emptyList()
        val out = ArrayList<JSONObject>(array.length())
        for (index in 0 until array.length()) {
            val entry = array.opt(index) as? JSONObject ?: return emptyList()
            out.add(entry)
        }
        return out
    }

    private companion object {
        const val TIMEOUT_MS = 20_000

        val TORRENTIO_HOSTS = listOf(
            "https://torrentio.strem.fun",
            "https://torrentio.elfhosted.com",
        )

        val BLOCKED_URL = Regex("failed_access|videos/failed|copyright|infringement", RegexOption.IGNORE_CASE)
        val CAM_LABEL = Regex("""\b(cam|camrip|telesync|tsrip|hdcam|hdts)\b""", RegexOption.IGNORE_CASE)
        val PHONE_LABEL = Regex("""\b(mp4|m4v|mov|h264|x264|avc|aac|hls|m3u8)\b""", RegexOption.IGNORE_CASE)
        val CACHED_LABEL = Regex("""⚡|\bcached\b|\[[a-z]{2,4}\+]|\b[a-z]{2}\+|\bdownloaded\b""", RegexOption.IGNORE_CASE)
        val PLAYABLE_EXTENSION = Regex(
            """\.(m3u8|mp4|m4v|mkv|webm|mov|avi|ts|m2ts|mpg|mpeg|wmv|mp3|m4a|aac|flac|ogg|wav)(\?|$)""",
            RegexOption.IGNORE_CASE,
        )

        val UHD = Regex("""\b(?:2160p|4k|uhd)\b""", RegexOption.IGNORE_CASE)
        val HD1080 = Regex("""\b1080p\b""", RegexOption.IGNORE_CASE)
        val HD720 = Regex("""\b720p\b""", RegexOption.IGNORE_CASE)
        val SD480 = Regex("""\b480p\b""", RegexOption.IGNORE_CASE)
        val HEX40 = Regex("""^[a-f0-9]{40}$""")
    }
}
