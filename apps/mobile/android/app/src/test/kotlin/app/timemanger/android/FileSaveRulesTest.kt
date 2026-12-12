package app.timemanger.android

import org.junit.Assert.assertEquals
import org.junit.Test

class FileSaveRulesTest {
    @Test fun keepsPlainNames() = assertEquals("time-manger-export-2026-12-12.zip", FileSaveRules.safeName("time-manger-export-2026-12-12.zip"))
    @Test fun dropsFolders() {
        assertEquals("x.zip", FileSaveRules.safeName("../../x.zip"))
        assertEquals("x.zip", FileSaveRules.safeName("C:\\a\\x.zip"))
    }
    @Test fun replacesReservedCharacters() = assertEquals("a_b_.json", FileSaveRules.safeName("a:b?.json"))
    @Test fun noHiddenOrEmptyNames() {
        assertEquals("env", FileSaveRules.safeName(".env"))
        assertEquals("time-manger-export", FileSaveRules.safeName(""))
        assertEquals("time-manger-export", FileSaveRules.safeName(null))
    }
    @Test fun capsLength() = assertEquals(120, FileSaveRules.safeName("a".repeat(300)).length)
    @Test fun mimeTypes() {
        assertEquals("application/zip", FileSaveRules.safeMime("application/zip"))
        assertEquals("text/markdown", FileSaveRules.safeMime("text/markdown; charset=utf-8"))
        assertEquals("application/octet-stream", FileSaveRules.safeMime("text/html\r\nX: y"))
        assertEquals("application/octet-stream", FileSaveRules.safeMime(null))
    }
}
