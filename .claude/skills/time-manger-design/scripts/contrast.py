"""WCAG 2.x contrast ratio checker.

Usage: py -I contrast.py FG BG [FG BG ...]
Example: py -I contrast.py "#26364A" "#F8F6F0" "#795600" "#FFF2CB"
"""
import sys


def _lin(c: int) -> float:
    v = c / 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def luminance(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    if len(h) == 3:
        h = "".join(ch * 2 for ch in h)
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return 0.2126 * _lin(r) + 0.7152 * _lin(g) + 0.0722 * _lin(b)


def ratio(a: str, b: str) -> float:
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def main(args: list[str]) -> int:
    if len(args) < 2 or len(args) % 2:
        print(__doc__)
        return 2
    for fg, bg in zip(args[::2], args[1::2]):
        r = ratio(fg, bg)
        text = "PASS" if r >= 4.5 else "FAIL"
        ui = "PASS" if r >= 3 else "FAIL"
        print(f"{fg} on {bg}: {r:5.2f}:1  text(4.5) {text}  large/UI(3.0) {ui}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
