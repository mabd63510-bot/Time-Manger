"""Hardware detection and model recommendation for first-run onboarding (R-221).

Reports only coarse, non-identifying facts: logical CPU count, total RAM, OS family and release.
No host name, user name, serial numbers, paths or hardware identifiers are read or returned.
Nothing here downloads a model or contacts Ollama: the recommendation is static advice taken from
``docs/AI_MODELS.md`` (§2 tiers, §7 sizes, §8 benchmark) and the app only shows guided
instructions for the user to run themselves.
"""

import ctypes
import os
import platform
from dataclasses import dataclass
from typing import Any

GIB = 1024**3

# (role, ollama tag, approximate download size in GB, license). Source: docs/AI_MODELS.md §7.
_CHAT_STANDARD = ("chat", "qwen3.5:4b-q4_K_M", 3.3, "Apache-2.0")
_CHAT_LITE = ("chat", "qwen3.5:2b-q4_K_M", 1.9, "Apache-2.0")
_EMBED_STANDARD = ("embedding", "bge-m3", 1.2, "MIT")
_EMBED_LITE = ("embedding", "qwen3-embedding:0.6b", 0.64, "Apache-2.0")

LITE_BELOW_GB = 12.0  # AI_MODELS §2: Lite is about 8 GB RAM, Standard 16 GB (15.3 GB was Standard).


@dataclass(frozen=True)
class Hardware:
    os_family: str
    os_release: str
    cpu_cores: int
    ram_gb: float | None


def _total_ram_bytes() -> int | None:
    try:
        if os.name == "nt":

            class MemoryStatus(ctypes.Structure):
                _fields_ = [  # noqa: RUF012
                    ("dwLength", ctypes.c_ulong),
                    ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
                ]

            status = MemoryStatus()
            status.dwLength = ctypes.sizeof(MemoryStatus)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):  # type: ignore[attr-defined]
                return int(status.ullTotalPhys)
            return None
        pages = os.sysconf("SC_PHYS_PAGES")
        size = os.sysconf("SC_PAGE_SIZE")
        return int(pages * size) if pages > 0 and size > 0 else None
    except (AttributeError, OSError, ValueError):
        return None


def detect_hardware() -> Hardware:
    ram = _total_ram_bytes()
    return Hardware(
        os_family=platform.system() or "unknown",
        os_release=platform.release() or "unknown",
        cpu_cores=os.cpu_count() or 1,
        ram_gb=round(ram / GIB, 1) if ram else None,
    )


def tier_for(ram_gb: float | None) -> str:
    """Lite when RAM is below 12 GB or unknown-and-small; unknown RAM falls back to Lite (safe)."""
    if ram_gb is None or ram_gb < LITE_BELOW_GB:
        return "lite"
    return "standard"


def recommendation(hw: Hardware) -> dict[str, Any]:
    tier = tier_for(hw.ram_gb)
    chat, embed = (_CHAT_LITE, _EMBED_LITE) if tier == "lite" else (_CHAT_STANDARD, _EMBED_STANDARD)
    models = [
        {
            "role": role,
            "name": name,
            "size_gb": size,
            "license": lic,
            "pull_command": f"ollama pull {name}",
        }
        for role, name, size, lic in (chat, embed)
    ]
    return {
        "tier": tier,
        "models": models,
        "total_download_gb": round(sum(m["size_gb"] for m in models), 2),  # type: ignore[misc]
        # GPU VRAM is not probed; the tiers in AI_MODELS §2 are decided from RAM here.
        "notes": ["gpu_not_probed"] + (["larger_models_unbenchmarked"] if tier != "lite" else []),
    }


def hardware_report() -> dict[str, Any]:
    hw = detect_hardware()
    return {
        "os_family": hw.os_family,
        "os_release": hw.os_release,
        "cpu_cores": hw.cpu_cores,
        "ram_gb": hw.ram_gb,
        "recommendation": recommendation(hw),
    }
