package app.timemanger.android

import java.util.Locale

/**
 * Shown instead of Android's raw "Webpage not available" when a laptop build cannot reach the laptop
 * (server off, cable out, no `adb reverse`). Says what to check in the phone's language, has a Try again
 * button, and goes back to the app by itself as soon as the laptop answers again.
 */
object OfflinePage {
    private data class Text(val dir: String, val title: String, val lead: String, val checks: List<String>, val retry: String, val waiting: String)

    private val EN = Text(
        "ltr", "Can't reach your computer",
        "Time Manger on this phone shows the data from your laptop. It can't reach it right now.",
        listOf("The laptop is on and Time Manger's server is running.", "The USB cable is connected.", "On the laptop: adb reverse tcp:5173 tcp:5173"),
        "Try again", "Trying again by itself every few seconds…",
    )
    private val HE = Text(
        "rtl", "אין חיבור למחשב",
        "Time Manger בטלפון מציג את הנתונים מהמחשב הנייד. כרגע אין אליו חיבור.",
        listOf("המחשב הנייד דולק והשרת של Time Manger פועל.", "כבל ה-USB מחובר.", "במחשב: adb reverse tcp:5173 tcp:5173"),
        "לנסות שוב", "מנסה שוב בעצמו כל כמה שניות…",
    )
    private val AR = Text(
        "rtl", "تعذّر الوصول إلى حاسوبك",
        "يعرض Time Manger على هذا الهاتف بيانات حاسوبك المحمول، ولا يمكن الوصول إليه الآن.",
        listOf("الحاسوب المحمول يعمل وخادم Time Manger قيد التشغيل.", "كابل USB موصول.", "على الحاسوب: adb reverse tcp:5173 tcp:5173"),
        "إعادة المحاولة", "تتم إعادة المحاولة تلقائيًا كل بضع ثوانٍ…",
    )

    /** HTML-escapes text (also for the JS string, which only ever holds the configured server URL). */
    fun esc(s: String): String = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;")

    fun html(serverUrl: String, language: String = Locale.getDefault().language): String {
        val t = when (language) { "he", "iw" -> HE; "ar" -> AR; else -> EN }
        val url = esc(serverUrl)
        val items = t.checks.joinToString("") { "<li><bdi>${esc(it)}</bdi></li>" }
        return """<!doctype html><html lang="$language" dir="${t.dir}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t.title)}</title>
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#eef3fb;color:#22303f}
main{max-width:30rem;margin:15vh auto 0;padding:24px;background:#fff;border-radius:22px;margin-inline:16px}
h1{font-size:1.35rem;margin:0 0 8px}ul{padding-inline-start:1.2rem}li{margin:6px 0}
button{font:inherit;font-weight:600;color:#fff;background:#2b66c9;border:0;border-radius:999px;padding:12px 22px;min-height:48px}
p.s{color:#5d6672;font-size:.9rem}</style></head><body><main>
<h1>${esc(t.title)}</h1><p>${esc(t.lead)}</p><ul>$items</ul>
<button id="r" type="button">${esc(t.retry)}</button><p class="s">${esc(t.waiting)}</p></main>
<script>var u="$url";function go(){location.replace(u)}
document.getElementById("r").onclick=go;
setInterval(function(){fetch(u,{mode:"no-cors",cache:"no-store"}).then(go,function(){})},4000);</script>
</body></html>"""
    }
}
