package app.timemanger.android

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflinePageTest {
    @Test
    fun englishByDefault() {
        val h = OfflinePage.html("http://127.0.0.1:5173", "fr")
        assertTrue(h.contains("dir=\"ltr\""))
        assertTrue(h.contains("Can&#39;t reach your computer"))
        assertTrue(h.contains("var u=\"http://127.0.0.1:5173\""))
    }

    @Test
    fun hebrewAndArabicAreRightToLeft() {
        assertTrue(OfflinePage.html("http://127.0.0.1:5173", "iw").contains("dir=\"rtl\""))
        assertTrue(OfflinePage.html("http://127.0.0.1:5173", "he").contains("אין חיבור למחשב"))
        assertTrue(OfflinePage.html("http://127.0.0.1:5173", "ar").contains("dir=\"rtl\""))
    }

    @Test
    fun serverUrlIsEscaped() {
        val h = OfflinePage.html("http://x/\"><script>alert(1)</script>", "en")
        assertFalse(h.contains("<script>alert(1)"))
    }
}
