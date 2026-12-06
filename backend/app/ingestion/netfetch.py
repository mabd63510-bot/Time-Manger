"""SSRF-safe HTTPS fetching for feeds and URL imports (stdlib only: ``http.client`` + ``ssl``).

Rules (docs/SECURITY.md section 6, docs/INTEGRATIONS.md):

- https only (``webcal://`` and ``webcals://`` are rewritten to https); port 443 only;
- no credentials in the URL (``user:pass@``), no fragments, no control characters;
- the host is resolved here and *every* address must be a public unicast address: loopback,
  private, link-local, CGNAT, multicast, reserved, unspecified and NAT64/6to4/Teredo-wrapped
  addresses are refused. The connection then goes to the address that was checked (DNS pinning:
  the name is not resolved a second time, so a rebinding DNS server cannot swap in a private one),
  while TLS still verifies the certificate against the original host name;
- redirects are followed by hand, at most 3, each target going through all the checks again;
- body capped at 5 MB (declared and actual), whole fetch capped at 15 seconds, no decompression
  (``Accept-Encoding: identity``), no cookies, no proxy, no credentials ever sent.

The resolver and the transport are injectable so tests never touch the network.
"""

from __future__ import annotations

import contextlib
import http.client
import ipaddress
import socket
import ssl
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from urllib.parse import quote, urljoin, urlsplit, urlunsplit

from app.ingestion.base import IngestError

MAX_BYTES = 5 * 1024 * 1024
TOTAL_TIMEOUT_SECONDS = 15.0
MAX_REDIRECTS = 3
MAX_URL_CHARS = 1_000  # also keeps a feed URL under the Windows credential-store size limit
MAX_ADDRESSES = 4
RESOLVE_TIMEOUT_SECONDS = 5.0
USER_AGENT = "TimeManger-local/0.1"
REDIRECT_STATUSES = frozenset({301, 302, 303, 307, 308})
_ALLOWED_SCHEMES = {"https": "https", "webcal": "https", "webcals": "https"}
_NAT64 = ipaddress.ip_network("64:ff9b::/96")
_NAT64_LOCAL = ipaddress.ip_network("64:ff9b:1::/48")
_SIX_TO_FOUR_RELAY = ipaddress.ip_network("192.88.99.0/24")  # deprecated anycast relay


def _err(code: str, message: str, status: int = 422) -> IngestError:
    return IngestError(code, message, status)


# ---- URL and address validation -----------------------------------------------------------------
def normalize_url(raw: str) -> str:
    """Return a canonical https URL or raise ``IngestError`` (``url_invalid`` / ``url_blocked``)."""
    raw = raw.strip()
    if not raw or len(raw) > MAX_URL_CHARS:
        raise _err("url_invalid", "Enter a web address of at most 1000 characters.")
    if any(ord(c) <= 0x20 or ord(c) == 0x7F for c in raw) or "\\" in raw:
        raise _err("url_invalid", "The web address contains invalid characters.")
    try:
        parts = urlsplit(raw)
        port = parts.port
        host = parts.hostname
    except ValueError as exc:
        raise _err("url_invalid", "The web address is not valid.") from exc
    scheme = _ALLOWED_SCHEMES.get(parts.scheme.lower())
    if scheme is None:
        raise _err("url_blocked", "Only https:// (or webcal://) addresses are allowed.")
    if "@" in parts.netloc or parts.username is not None or parts.password is not None:
        raise _err("url_blocked", "Web addresses with a user name or password are not allowed.")
    if not host:
        raise _err("url_invalid", "The web address has no host name.")
    if port not in (None, 443):
        raise _err("url_blocked", "Only the standard https port (443) is allowed.")
    try:
        host_ascii = host.rstrip(".").encode("idna").decode("ascii").lower()
    except UnicodeError as exc:
        raise _err("url_invalid", "The host name is not valid.") from exc
    if not host_ascii:
        raise _err("url_invalid", "The web address has no host name.")
    safe = "/%:@!$&'()*+,;=-._~"
    path = quote(parts.path or "/", safe=safe)
    query = quote(parts.query, safe=safe + "?")
    netloc = f"[{host_ascii}]" if ":" in host_ascii else host_ascii
    canonical = urlunsplit(("https", netloc, path, query, ""))  # fragment dropped
    if len(canonical) > MAX_URL_CHARS:  # percent-encoding can grow the address
        raise _err("url_invalid", "The web address is too long (at most 1000 characters).")
    return canonical


def display_url(url: str) -> str:
    """Host and path only: the query string may carry a secret token and is never displayed."""
    parts = urlsplit(url)
    return f"{parts.hostname or ''}{parts.path if parts.path != '/' else ''}"[:200]


def is_public_ip(value: str) -> bool:
    """True only for a globally routable unicast address (IPv4-mapped IPv6 is unwrapped)."""
    try:
        ip = ipaddress.ip_address(value)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None:
            ip = ip.ipv4_mapped
        elif ip in _NAT64 or ip in _NAT64_LOCAL or ip.sixtofour or ip.teredo:
            return False  # an IPv4 address (possibly private) wrapped in IPv6
    if isinstance(ip, ipaddress.IPv6Address) and ip.is_site_local:
        return False  # fec0::/10, deprecated but still routed on some networks
    if isinstance(ip, ipaddress.IPv4Address) and ip in _SIX_TO_FOUR_RELAY:
        return False
    return bool(ip.is_global) and not (
        ip.is_multicast or ip.is_loopback or ip.is_link_local or ip.is_private or ip.is_reserved
    )


Resolver = Callable[[str, int], list[str]]


def system_resolver(host: str, port: int, timeout: float | None = None) -> list[str]:
    """``getaddrinfo`` has no timeout of its own: run it in a daemon thread and stop waiting."""
    box: dict[str, object] = {}

    def work() -> None:
        try:
            box["infos"] = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except OSError as exc:
            box["error"] = exc

    worker = threading.Thread(target=work, name="tm-resolve", daemon=True)
    worker.start()
    worker.join(max(RESOLVE_TIMEOUT_SECONDS if timeout is None else timeout, 0.01))
    if worker.is_alive():
        raise _err("fetch_timeout", "The host name lookup took too long.", 504)
    if "error" in box or "infos" not in box:
        raise _err("fetch_failed", "The host name could not be found.", 502)
    infos = box["infos"]
    assert isinstance(infos, list)
    seen: list[str] = []
    for info in infos:
        addr = str(info[4][0])
        if addr not in seen:
            seen.append(addr)
    return seen


_DEFAULT_RESOLVER = system_resolver


def resolve_public(host: str, resolver: Resolver, timeout: float | None = None) -> list[str]:
    """Resolve ``host`` and require every address to be public; returns the addresses."""
    try:
        ipaddress.ip_address(host)
        addrs = [host]  # an address literal is checked as written, never handed to a resolver
    except ValueError:
        if resolver is _DEFAULT_RESOLVER:
            addrs = system_resolver(host, 443, timeout)
        else:
            addrs = resolver(host, 443)
    if not addrs:
        raise _err("fetch_failed", "The host name could not be found.", 502)
    if not all(is_public_ip(a) for a in addrs):
        raise _err("url_blocked", "That address points to a private or local network.")
    return addrs[:MAX_ADDRESSES]


# ---- transport ----------------------------------------------------------------------------------
@dataclass
class RawResponse:
    status: int
    headers: dict[str, str] = field(default_factory=dict)  # lower-case names
    body: bytes = b""


class Transport:
    """Callable protocol: one GET to ``ip`` (TLS for ``host``). Raises ``IngestError``."""

    def __call__(
        self,
        *,
        host: str,
        ip: str,
        target: str,
        headers: dict[str, str],
        timeout: float,
        deadline: float,
        max_bytes: int,
    ) -> RawResponse:  # pragma: no cover - protocol
        raise NotImplementedError


class _PinnedHTTPS(http.client.HTTPSConnection):
    """HTTPS to a fixed IP address with certificate verification against the host name."""

    def __init__(self, host: str, ip: str, timeout: float) -> None:
        super().__init__(host, 443, timeout=timeout, context=ssl.create_default_context())
        self._pinned_ip = ip

    def connect(self) -> None:
        sock = socket.create_connection((self._pinned_ip, 443), self.timeout)
        try:
            # Assign before the handshake so ``kill`` can reach the socket in every phase.
            self.sock = self._context.wrap_socket(  # type: ignore[attr-defined]
                sock, server_hostname=self.host, do_handshake_on_connect=False
            )
            self.sock.do_handshake()
        except BaseException:
            sock.close()
            raise

    def kill(self) -> None:
        """Abort from another thread: shuts the socket down so a blocked read returns."""
        s = self.sock
        if s is not None:
            with contextlib.suppress(OSError, ValueError):
                s.shutdown(socket.SHUT_RDWR)


def https_transport(
    *,
    host: str,
    ip: str,
    target: str,
    headers: dict[str, str],
    timeout: float,
    deadline: float,
    max_bytes: int,
) -> RawResponse:
    conn = _PinnedHTTPS(host, ip, timeout)
    expired = threading.Event()

    def abort() -> None:  # the deadline is enforced on the socket, not only between reads
        expired.set()
        kill = getattr(conn, "kill", None)
        if kill is not None:
            kill()

    timer = threading.Timer(max(deadline - time.monotonic(), 0.0), abort)
    timer.daemon = True
    timer.start()
    try:
        conn.request("GET", target, headers=headers)
        resp = conn.getresponse()
        hdrs = {k.lower(): v for k, v in resp.getheaders()}
        if resp.status in REDIRECT_STATUSES or resp.status == 304:
            return RawResponse(resp.status, hdrs)
        declared = hdrs.get("content-length", "")
        if declared.isdigit() and int(declared) > max_bytes:
            raise _err("fetch_too_large", "The page or feed is larger than 5 MB.", 413)
        chunks: list[bytes] = []
        size = 0
        while True:
            if time.monotonic() > deadline:
                raise _err("fetch_timeout", "The server took too long to answer.", 504)
            chunk = resp.read(65_536)
            if not chunk:
                break
            size += len(chunk)
            if size > max_bytes:
                raise _err("fetch_too_large", "The page or feed is larger than 5 MB.", 413)
            chunks.append(chunk)
        return RawResponse(resp.status, hdrs, b"".join(chunks))
    except IngestError:
        raise
    except Exception as exc:
        if expired.is_set():
            raise _err("fetch_timeout", "The server took too long to answer.", 504) from exc
        raise
    finally:
        timer.cancel()
        conn.close()


# ---- the fetch loop -----------------------------------------------------------------------------
@dataclass
class FetchResult:
    status: int
    body: bytes
    headers: dict[str, str]
    final_url: str
    not_modified: bool = False


def fetch(
    url: str,
    *,
    accept: str = "*/*",
    etag: str | None = None,
    last_modified: str | None = None,
    resolver: Resolver | None = None,
    transport: Transport | Callable[..., RawResponse] | None = None,
    max_bytes: int = MAX_BYTES,
    timeout: float = TOTAL_TIMEOUT_SECONDS,
    max_redirects: int = MAX_REDIRECTS,
) -> FetchResult:
    """GET ``url`` safely. Conditional headers apply to the first request only.

    ``resolver`` and ``transport`` default to the module-level implementations looked up at call
    time (tests replace them; nothing here ever reaches the network in tests).
    """
    resolver = resolver or system_resolver
    transport = transport or https_transport
    deadline = time.monotonic() + timeout
    current = normalize_url(url)
    redirects = 0
    while True:
        parts = urlsplit(current)
        host = parts.hostname or ""
        addrs = resolve_public(host, resolver, min(RESOLVE_TIMEOUT_SECONDS, _remaining(deadline)))
        target = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
        headers = {
            "User-Agent": USER_AGENT,
            "Accept": accept,
            "Accept-Encoding": "identity",
            "Connection": "close",
        }
        if redirects == 0:
            if etag:
                headers["If-None-Match"] = etag
            if last_modified:
                headers["If-Modified-Since"] = last_modified
        resp = _try_addresses(transport, host, addrs, target, headers, deadline, max_bytes)
        if resp.status == 304 and redirects == 0 and (etag or last_modified):
            return FetchResult(304, b"", resp.headers, current, not_modified=True)
        if resp.status in REDIRECT_STATUSES:
            redirects += 1
            if redirects > max_redirects:
                raise _err("too_many_redirects", "The address redirects too many times.", 502)
            location = resp.headers.get("location", "")
            if not location or len(location) > MAX_URL_CHARS * 2:
                raise _err("fetch_failed", "The server sent an invalid redirect.", 502)
            current = normalize_url(urljoin(current, location))  # every hop is re-checked
            continue
        if not 200 <= resp.status < 300:
            raise _err("fetch_bad_status", f"The server answered with status {resp.status}.", 502)
        return FetchResult(resp.status, resp.body, resp.headers, current)


def _remaining(deadline: float) -> float:
    left = deadline - time.monotonic()
    if left <= 0:
        raise _err("fetch_timeout", "The server took too long to answer.", 504)
    return left


def _try_addresses(
    transport: Transport | Callable[..., RawResponse],
    host: str,
    addrs: list[str],
    target: str,
    headers: dict[str, str],
    deadline: float,
    max_bytes: int,
) -> RawResponse:
    last: Exception | None = None
    for ip in addrs:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise _err("fetch_timeout", "The server took too long to answer.", 504)
        try:
            return transport(
                host=host, ip=ip, target=target, headers=headers,
                timeout=remaining, deadline=deadline, max_bytes=max_bytes,
            )  # fmt: skip
        except IngestError:
            raise
        except TimeoutError as exc:
            last = exc
        except (OSError, http.client.HTTPException, ssl.SSLError) as exc:
            last = exc
    if isinstance(last, TimeoutError):
        raise _err("fetch_timeout", "The server took too long to answer.", 504) from last
    raise _err("fetch_failed", "The server could not be reached.", 502) from last
