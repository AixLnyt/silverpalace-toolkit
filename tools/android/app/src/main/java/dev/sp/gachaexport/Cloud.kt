package dev.sp.gachaexport

import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.SocketTimeoutException
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom

/** 登入分析網站並上傳紀錄。憑證只能上傳，存在 App 私有空間。所有函式都要在背景執行緒呼叫。 */
object Cloud {
    const val SITE = "https://sp-gacha.aixlnyt.workers.dev"

    private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

    private fun random(n: Int) = hex(ByteArray(n).also { SecureRandom().nextBytes(it) })

    private fun post(path: String, body: String, token: String? = null): Pair<Int, String> {
        val c = URL(SITE + path).openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"
            c.connectTimeout = 30_000
            c.readTimeout = 30_000
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            if (token != null) c.setRequestProperty("Authorization", "Bearer $token")
            c.outputStream.use { it.write(body.toByteArray()) }
            val code = c.responseCode
            val text = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            return code to text
        } finally {
            c.disconnect()
        }
    }

    private fun login(ctx: Context): String {
        val state = random(16)
        val verifier = random(32)
        val challenge = hex(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        ServerSocket(0, 5, InetAddress.getByName("127.0.0.1")).use { server ->
            server.soTimeout = 1000
            val url = "$SITE/api/tool/authorize?port=${server.localPort}&state=$state&challenge=$challenge"
            ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            val end = System.currentTimeMillis() + 180_000
            while (System.currentTimeMillis() < end) {
                val socket = try { server.accept() } catch (e: SocketTimeoutException) { continue }
                val code = try {
                    socket.use { s ->
                        s.soTimeout = 2000
                        val path = s.getInputStream().bufferedReader().readLine()?.split(" ")?.getOrNull(1) ?: ""
                        val uri = Uri.parse("http://127.0.0.1$path")
                        // state 不符的連線直接忽略
                        val got = if (uri.getQueryParameter("state") == state) uri.getQueryParameter("code") else null
                        if (got != null) {
                            val page = "<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"refresh\" content=\"3;url=$SITE\"><meta name=\"viewport\" content=\"width=device-width\">" +
                                "<body style=\"margin:0;height:100vh;display:grid;place-items:center;background:#1a1a2e;color:#fff;font-family:sans-serif;text-align:center\">" +
                                "<div><h1 style=\"color:#ff9f55\">登入完成 · Signed in</h1><p>即將前往分析網站…<br>Opening the analysis site…</p><p><a style=\"color:#a8dadc\" href=\"$SITE\">沒有跳轉請按這裡 · Open site</a></p></div>"
                            s.getOutputStream().write(
                                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nConnection: close\r\n\r\n$page".toByteArray()
                            )
                        }
                        got
                    }
                } catch (e: java.io.IOException) {
                    null
                } ?: continue
                val (status, text) = post("/api/tool/token", JSONObject().put("code", code).put("verifier", verifier).toString())
                check(status == 200) { "HTTP $status" }
                return JSONObject(text).getString("token")
            }
        }
        error("login timeout")
    }

    /** 回傳新增筆數。憑證被撤銷時重新登入一次。 */
    fun upload(ctx: Context, json: String): Int {
        val prefs = ctx.getSharedPreferences("cloud", Context.MODE_PRIVATE)
        var token = prefs.getString("token", null)
        var fresh = token == null
        while (true) {
            val t = token ?: login(ctx).also { prefs.edit().putString("token", it).apply() }
            val (status, text) = post("/api/tool/import", json, t)
            if (status == 200) return JSONObject(text).getInt("added")
            check(status == 401 && !fresh) { "HTTP $status" }
            prefs.edit().remove("token").apply()
            token = null
            fresh = true
        }
    }
}
