package com.tvm.privateclient

import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.BufferedReader
import java.io.File
import java.io.IOException
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.ServerSocket
import java.nio.file.Files
import kotlin.concurrent.thread

class TvmPremiumTest {
    private val sockets = mutableListOf<ServerSocket>()
    private val dirs = mutableListOf<File>()

    @After
    fun tearDown() {
        sockets.forEach { runCatching { it.close() } }
        dirs.forEach { it.deleteRecursively() }
    }

    private fun tempDir(): File = Files.createTempDirectory("tvm-premium").toFile().also { dirs.add(it) }

    private fun startMockServer(handler: (method: String, target: String, headers: Map<String, String>) -> Pair<Int, String>): Int {
        val server = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))
        sockets.add(server)
        thread(isDaemon = true, name = "tvm-premium-test-http") {
            while (!server.isClosed) {
                val client = try {
                    server.accept()
                } catch (_: IOException) {
                    break
                }
                thread(isDaemon = true) {
                    client.use { sock ->
                        val reader = BufferedReader(InputStreamReader(sock.getInputStream(), Charsets.UTF_8))
                        val requestLine = reader.readLine() ?: return@use
                        val parts = requestLine.split(" ")
                        val method = parts.getOrNull(0) ?: "GET"
                        val target = parts.getOrNull(1) ?: "/"
                        val headers = LinkedHashMap<String, String>()
                        while (true) {
                            val line = reader.readLine() ?: break
                            if (line.isEmpty()) break
                            val colon = line.indexOf(':')
                            if (colon > 0) {
                                headers[line.substring(0, colon).trim().lowercase()] = line.substring(colon + 1).trim()
                            }
                        }
                        val (code, body) = handler(method, target, headers)
                        val bytes = body.toByteArray(Charsets.UTF_8)
                        val out = sock.getOutputStream()
                        val head = "HTTP/1.1 $code OK\r\nContent-Type: application/json\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n"
                        out.write(head.toByteArray(Charsets.UTF_8))
                        out.write(bytes)
                        out.flush()
                    }
                }
            }
        }
        return server.localPort
    }

    @Test
    fun parsesValidPremiumConfigAndMatchesLinkHosts() {
        val raw = JSONObject()
            .put("api", "https://api.premium.test/v1/api/")
            .put("torrentio", "premiumprov")
            .put("linkHosts", JSONArray(listOf("premium.test", ".cdn.premium.test")))
        val cfg = PremiumConfig.parse(raw)
        assertNotNull(cfg)
        assertEquals("https://api.premium.test/v1/api", cfg!!.api)
        assertEquals("premiumprov", cfg.torrentio)
        assertTrue(cfg.isLinkHost("https://edge1.cdn.premium.test/file.mkv"))
        assertTrue(cfg.isLinkHost("https://premium.test/dl/123"))
        assertFalse(cfg.isLinkHost("https://evilpremium.test/dl/123"))
        assertFalse(cfg.isLinkHost("https://example.org/file.mkv"))
    }

    @Test
    fun cachesLastGoodPremiumConfigOnDiskForOfflineUse() {
        val dir = tempDir()
        val cacheFile = File(dir, "cache/premium-config.json")
        var down = false
        val http = TvmAccountsHttp { method, url, _, _, _ ->
            if (down) throw IOException("offline")
            assertEquals("GET", method)
            assertTrue(url.endsWith("/v1/config"))
            200 to JSONObject()
                .put("announcement", JSONObject.NULL)
                .put("minVersion", JSONObject.NULL)
                .put("flags", JSONObject())
                .put("openSignups", false)
                .put("mail", false)
                .put("maintenance", JSONObject().put("on", false).put("message", ""))
                .put(
                    "premium",
                    JSONObject()
                        .put("api", "https://api.premium.test/v1/api")
                        .put("torrentio", "premiumprov")
                        .put("linkHosts", JSONArray(listOf("cdn.premium.test"))),
                )
                .toString()
        }

        val first = TvmAccounts({ null }, http, premiumConfigFile = cacheFile)
        val fetched = first.config(force = true)
        assertEquals("https://api.premium.test/v1/api", fetched.getJSONObject("premium").getString("api"))
        assertTrue(cacheFile.isFile)

        // New instance while offline loads the cached premium block from disk.
        down = true
        val second = TvmAccounts({ null }, http, premiumConfigFile = cacheFile)
        val cached = second.premiumConfig()
        assertNotNull(cached)
        assertEquals("premiumprov", cached!!.torrentio)
        assertEquals(listOf("cdn.premium.test"), cached.linkHosts)
    }

    @Test
    fun statusTorrentsRequestDlAndErrorsFollowContract2() = runBlocking {
        var mode = "ok"
        var lastAuth = ""
        val port = startMockServer { _, target, headers ->
            lastAuth = headers["authorization"] ?: ""
            when {
                target.startsWith("/v1/api/user/me") -> when (mode) {
                    "ok" -> 200 to """{"success":true,"data":{"email":"u@premium.test","plan":2,"premium_expires_at":"2099-01-12T00:00:00Z","is_subscribed":true}}"""
                    "expired" -> 200 to """{"success":true,"data":{"email":"u@premium.test","plan":0,"premium_expires_at":"2020-01-01T00:00:00Z","is_subscribed":false}}"""
                    "bad-token" -> 200 to """{"success":false,"error":"BAD_TOKEN","detail":"Invalid token"}"""
                    "rate-limit" -> 429 to """{"success":false,"error":"RATE_LIMIT"}"""
                    else -> 401 to """{"success":false,"error":"AUTH_ERROR"}"""
                }
                target.startsWith("/v1/api/torrents/mylist") ->
                    200 to """{"success":true,"data":[{"id":42,"hash":"${"a".repeat(40)}","name":"Movie.2026.1080p.mkv","size":1024,"download_finished":true,"progress":1.0,"files":[{"id":7,"name":"Movie.2026.1080p.mkv","short_name":"Movie.2026.1080p.mkv","size":1024}]}]}"""
                target.startsWith("/v1/api/torrents/requestdl") -> {
                    assertTrue(target.contains("torrent_id=42"))
                    assertTrue(target.contains("file_id=7"))
                    200 to """{"success":true,"data":"https://cdn.premium.test/dl/movie.mkv"}"""
                }
                else -> 404 to """{"success":false,"error":"NOT_FOUND"}"""
            }
        }

        val cfg = PremiumConfig(
            api = "http://127.0.0.1:$port/v1/api",
            torrentio = "premiumprov",
            linkHosts = listOf("cdn.premium.test"),
        )
        val client = TvmPremium(configProvider = { cfg })

        // Off when no key came from the accounts service.
        val off = client.status()
        assertFalse(off.configured)
        assertFalse(off.premium)
        assertNull(off.error)

        // On when key is provided by the accounts service; never exposes date, plan or username.
        client.useAccountToken("KEY-123")
        val ok = client.status()
        assertTrue(ok.configured)
        assertTrue(ok.premium)
        assertEquals("Bearer KEY-123", lastAuth)
        assertNull(ok.error)
        val okJson = ok.json()
        assertTrue(okJson.isNull("expiresAt"))
        assertTrue(okJson.isNull("plan"))
        assertTrue(okJson.isNull("username"))

        val list = client.torrents()
        assertEquals(1, list.size)
        assertEquals(42, list[0].id)
        assertEquals(7, list[0].files[0].id)

        val dl = client.requestDownload(42, 7)
        assertEquals("https://cdn.premium.test/dl/movie.mkv", dl)
        assertTrue(client.isDirectLink(dl))

        mode = "expired"
        val exp = client.status()
        assertFalse(exp.premium)
        assertEquals("expired", exp.error)

        mode = "bad-token"
        assertEquals("needs-auth", client.status().error)

        mode = "rate-limit"
        assertEquals("rate-limited", client.status().error)

        val noCfgClient = TvmPremium(configProvider = { null }).apply { useAccountToken("KEY-123") }
        assertEquals("no-config", noCfgClient.status().error)
    }
}
