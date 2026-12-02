#!/usr/bin/env python3
"""
Standalone Ultimate API server for StageTune.

Modernized from joncardasis/ultimate-api (which targeted 2017 Ultimate Guitar HTML):
- Zero external pip dependencies (Python 3.10+ standard library only)
- Exposes the classic `GET /tab?url=...` route plus `GET /search?q=...&instrument=guitar|ukulele`
- Parses Ultimate Guitar's `js-store` JSON payload for song title, artist, tuning, and capo
- Includes strict hostname validation (SSRF protection), CORS headers, and in-memory caching

Usage:
    python3 api/ultimate_api.py             # listens on 0.0.0.0:5000
    PORT=5050 python3 api/ultimate_api.py
"""

from __future__ import annotations

import html as html_lib
import json
import math
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

SUPPORTED_UG_HOST = "tabs.ultimate-guitar.com"
ALLOWED_TAB_TYPES = {"Chords", "Tabs", "Ukulele Chords"}
CACHE_TTL_SECONDS = 900
FETCH_TIMEOUT_SECONDS = 12
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

JS_STORE_PATTERNS = [
    re.compile(
        r'<div[^>]+class=["\'][^"\']*\bjs-store\b[^"\']*["\'][^>]+data-content=["\']([^"\']+)["\']',
        re.IGNORECASE,
    ),
    re.compile(
        r'<div[^>]+data-content=["\']([^"\']+)["\'][^>]+class=["\'][^"\']*\bjs-store\b[^"\']*["\']',
        re.IGNORECASE,
    ),
]

_cache: dict[str, tuple[float, Any]] = {}


def cache_get(key: str) -> Any | None:
    entry = _cache.get(key)
    if not entry:
        return None
    expires_at, val = entry
    if time.time() > expires_at:
        _cache.pop(key, None)
        return None
    return val


def cache_set(key: str, value: Any) -> None:
    if len(_cache) > 150:
        first_key = next(iter(_cache))
        _cache.pop(first_key, None)
    _cache[key] = (time.time() + CACHE_TTL_SECONDS, value)


def validate_ug_tab_url(raw_url: str) -> str:
    url = raw_url.strip()
    if not url:
        raise ValueError("Tab URL is required.")
    if not re.match(r"^https?://", url, re.IGNORECASE):
        url = f"https://{url}"

    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only HTTP(S) Ultimate Guitar URLs are supported.")
    if parsed.hostname != SUPPORTED_UG_HOST:
        raise ValueError(f"URL must point to {SUPPORTED_UG_HOST}.")
    if not parsed.path.startswith("/tab/"):
        raise ValueError("URL must be an Ultimate Guitar tab page (/tab/...).")

    return urllib.parse.urlunparse(
        ("https", parsed.netloc, parsed.path, parsed.params, parsed.query, "")
    )


def fetch_html(url: str) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=FETCH_TIMEOUT_SECONDS) as resp:
            if resp.status >= 400:
                raise RuntimeError(f"Ultimate Guitar returned HTTP {resp.status}.")
            return resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Ultimate Guitar returned HTTP {exc.code}.") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Could not connect to Ultimate Guitar: {exc.reason}") from exc


def extract_js_store(page_html: str) -> dict[str, Any]:
    for pat in JS_STORE_PATTERNS:
        m = pat.search(page_html)
        if m:
            decoded = html_lib.unescape(m.group(1))
            return json.loads(decoded)
    raise ValueError(
        "Could not locate Ultimate Guitar data payload on the page."
    )


def parse_capo(raw: Any) -> int | None:
    if isinstance(raw, int) and 1 <= raw <= 12:
        return raw
    if isinstance(raw, str):
        m = re.search(r"\d+", raw)
        if m:
            n = int(m.group(0))
            if 1 <= n <= 12:
                return n
    return None


def parse_search_html(
    page_html: str, filter_group: str | None = None
) -> list[dict[str, Any]]:
    root = extract_js_store(page_html)
    results = (
        root.get("store", {})
        .get("page", {})
        .get("data", {})
        .get("results", [])
    )
    if not isinstance(results, list):
        return []

    seen_urls: set[str] = set()
    items: list[dict[str, Any]] = []

    for r in results:
        if not isinstance(r, dict) or r.get("marketing_type"):
            continue
        tab_type = r.get("type", "")
        if tab_type not in ALLOWED_TAB_TYPES:
            continue
        tab_url = r.get("tab_url", "")
        if not isinstance(tab_url, str) or not tab_url.startswith(
            f"https://{SUPPORTED_UG_HOST}/tab/"
        ):
            continue
        if tab_url in seen_urls:
            continue
        seen_urls.add(tab_url)

        instrument_group = "ukulele" if tab_type == "Ukulele Chords" else "guitar"
        if filter_group and instrument_group != filter_group:
            continue

        recording = r.get("recording") if isinstance(r.get("recording"), dict) else {}
        votes = int(r.get("votes") or 0)
        rating = round(float(r.get("rating") or 0.0), 2)

        item: dict[str, Any] = {
            "id": r.get("id") or len(items) + 1,
            "songName": r.get("song_name") or "Unknown Song",
            "artistName": r.get("artist_name") or "Unknown Artist",
            "type": tab_type,
            "instrumentGroup": instrument_group,
            "tabUrl": tab_url,
            "rating": rating,
            "votes": votes,
            "version": int(r.get("version") or 1),
            "isAcoustic": bool(recording.get("is_acoustic")),
        }
        if isinstance(r.get("difficulty"), str) and r["difficulty"].strip():
            item["difficulty"] = r["difficulty"].strip()
        if isinstance(r.get("tonality_name"), str) and r["tonality_name"].strip():
            item["tonality"] = r["tonality_name"].strip()
        if isinstance(r.get("version_description"), str) and r["version_description"].strip():
            item["versionDescription"] = r["version_description"].strip()
        items.append(item)

    items.sort(
        key=lambda x: x["rating"] * math.log10(10 + x["votes"]),
        reverse=True,
    )
    return items[:25]


def parse_tab_html(page_html: str, requested_url: str) -> dict[str, Any]:
    root = extract_js_store(page_html)
    data = root.get("store", {}).get("page", {}).get("data", {})
    tab = data.get("tab") if isinstance(data.get("tab"), dict) else {}
    tab_view = data.get("tab_view") if isinstance(data.get("tab_view"), dict) else {}
    meta = tab_view.get("meta") if isinstance(tab_view.get("meta"), dict) else {}
    tuning_obj = meta.get("tuning") if isinstance(meta.get("tuning"), dict) else {}

    song_title = (tab.get("song_name") or "Imported Song").strip()
    artist = (tab.get("artist_name") or "Unknown Artist").strip()
    tab_type = str(tab.get("type") or "Chords")
    instrument_group = "ukulele" if "ukulele" in tab_type.lower() else "guitar"

    explicit_val = str(tuning_obj.get("value") or "").strip()
    explicit_name = str(tuning_obj.get("name") or "").strip()
    inferred_standard = not bool(explicit_val)

    tuning_value = (
        explicit_val
        if explicit_val
        else ("G4 C4 E4 A4" if instrument_group == "ukulele" else "E A D G B E")
    )
    tuning_name = (
        explicit_name
        if explicit_name
        else ("Standard (High-G)" if instrument_group == "ukulele" else "Standard")
    )

    result: dict[str, Any] = {
        "id": tab.get("id"),
        "songTitle": song_title,
        "artist": artist,
        "tabType": tab_type,
        "instrumentGroup": instrument_group,
        "tabUrl": tab.get("tab_url") or requested_url,
        "tuningName": tuning_name,
        "tuningValue": tuning_value,
        "inferredStandard": inferred_standard,
    }

    capo = parse_capo(meta.get("capo"))
    if capo:
        result["capo"] = capo
    tonality = (meta.get("tonality") or tab.get("tonality_name") or "").strip()
    if tonality:
        result["tonality"] = tonality
    difficulty = str(meta.get("difficulty") or "").strip()
    if difficulty:
        result["difficulty"] = difficulty
    if isinstance(tab.get("rating"), (int, float)):
        result["rating"] = round(float(tab["rating"]), 2)
    if isinstance(tab.get("votes"), int):
        result["votes"] = tab["votes"]

    return result


class UltimateApiHandler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: Any) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._send_json(204, {})

    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        params = urllib.parse.parse_qs(parsed.query)

        try:
            if path in ("/", "/health"):
                self._send_json(200, {"ok": True, "provider": "python-ultimate-api"})
                return

            if path == "/search":
                q = (params.get("q", [""])[0]).strip()
                inst = params.get("instrument", [""])[0].strip().lower()
                filter_group = inst if inst in ("guitar", "ukulele") else None

                if len(q) < 2:
                    self._send_json(
                        400, {"error": "Please enter at least 2 characters to search."}
                    )
                    return

                cache_key = f"search:{filter_group or 'all'}:{q.lower()}"
                cached = cache_get(cache_key)
                if cached is not None:
                    self._send_json(200, {**cached, "cached": True})
                    return

                qs = {"search_type": "title", "value": q}
                if filter_group == "ukulele":
                    qs["type"] = "800"
                ug_url = (
                    "https://www.ultimate-guitar.com/search.php?"
                    + urllib.parse.urlencode(qs)
                )
                page_html = fetch_html(ug_url)
                results = parse_search_html(page_html, filter_group)
                payload = {"query": q, "results": results}
                cache_set(cache_key, payload)
                self._send_json(200, payload)
                return

            if path == "/tab":
                tab_url = params.get("url", [""])[0]
                valid_url = validate_ug_tab_url(tab_url)

                cache_key = f"tab:{valid_url}"
                cached = cache_get(cache_key)
                if cached is not None:
                    self._send_json(200, cached)
                    return

                page_html = fetch_html(valid_url)
                result = parse_tab_html(page_html, valid_url)
                cache_set(cache_key, result)
                self._send_json(200, result)
                return

            self._send_json(404, {"error": "Unknown endpoint. Use /search or /tab."})
        except (ValueError, RuntimeError) as exc:
            self._send_json(400, {"error": str(exc)})
        except Exception as exc:  # noqa: BLE001
            self._send_json(500, {"error": f"Server error: {exc}"})

    def log_message(self, fmt: str, *args: Any) -> None:
        print(f"[ultimate-api] {self.address_string()} - {fmt % args}")


def main() -> None:
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "5000"))
    server = ThreadingHTTPServer((host, port), UltimateApiHandler)
    print(f"StageTune Ultimate API listening on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Ultimate API server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
