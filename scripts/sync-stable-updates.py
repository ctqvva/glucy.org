#!/usr/bin/env python3
"""Mirror the latest published Glucy phone release to a static directory."""

import argparse
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

REPO_ID = 1103477332
REPO_NAMES = ("ctqvva/Glucy", "ctqvva/JugglucoNG")
API = "https://api.github.com"
MANIFEST = "update-manifest.json"
PACKAGES = {"tk.glucodata.ng": "", "tk.glucodata.ng.dub": "-dub"}
VERSION = re.compile(r"[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9][A-Za-z0-9.-]*)?\Z")
SHA256 = re.compile(r"[0-9a-f]{64}\Z")
MAX_MANIFEST = 512 * 1024  # Match the app's metadata response cap.
MAX_METADATA = 4 * 1024 * 1024
MAX_APK = 512 * 1024 * 1024
MAX_NOTES = 64 * 1024  # Even worst-case JSON escaping fits MAX_MANIFEST.
CHUNK = 1024 * 1024
DOWNLOAD_HOSTS = {"github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def integer(value, low, high):
    return type(value) is int and low <= value <= high


def allowed_url(url, hosts):
    parsed = urlsplit(url)
    return (parsed.scheme == "https" and parsed.hostname in hosts and
            parsed.port in (None, 443) and parsed.username is None and
            parsed.password is None and not parsed.fragment)


class SafeRedirect(HTTPRedirectHandler):
    def __init__(self, hosts):
        self.hosts = hosts

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        require(allowed_url(newurl, self.hosts), "Unexpected download redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class GitHub:
    """Only public HTTPS GitHub metadata and release downloads; no token needed."""

    def _request(self, url, hosts, consume, accept):
        require(allowed_url(url, hosts), "Unexpected request URL")
        opener = build_opener(SafeRedirect(hosts))
        for attempt in range(3):
            try:
                request = Request(url, headers={
                    "User-Agent": "glucy.org-stable-mirror/1",
                    "Accept": accept,
                })
                with opener.open(request, timeout=30) as response:
                    require(allowed_url(response.geturl(), hosts), "Unexpected response URL")
                    return consume(response)
            except HTTPError as exc:
                if exc.code not in (408, 429, 500, 502, 503, 504) or attempt == 2:
                    raise
            except (URLError, TimeoutError, ConnectionError, http.client.IncompleteRead):
                if attempt == 2:
                    raise
            time.sleep(2 ** attempt)

    def json(self, path):
        def read(response):
            data = response.read(MAX_METADATA + 1)
            require(len(data) <= MAX_METADATA, "GitHub metadata exceeds limit")
            return json.loads(data)
        return self._request(API + path, {"api.github.com"}, read, "application/vnd.github+json")

    def download(self, asset, target):
        def read(response):
            digest, size = hashlib.sha256(), 0
            with open(target, "wb") as file:
                while True:
                    data = response.read(CHUNK)
                    if not data:
                        break
                    size += len(data)
                    require(size <= asset["size"], "Asset exceeds expected size")
                    digest.update(data)
                    file.write(data)
                file.flush()
                os.fsync(file.fileno())
            if size != asset["size"]:
                # An EOF before the expected length can be a transient network failure.
                raise http.client.IncompleteRead(b"", asset["size"] - size)
            require(digest.hexdigest() == asset["sha256"], "Asset SHA-256 mismatch")
        self._request(asset["url"], DOWNLOAD_HOSTS, read, "application/octet-stream")


def latest_release(client):
    for name in REPO_NAMES:
        try:
            repo = client.json("/repos/" + name)
            break
        except HTTPError as exc:
            if exc.code != 404 or name == REPO_NAMES[-1]:
                raise
    require(repo.get("id") == REPO_ID and
            repo.get("full_name", "").lower() in {n.lower() for n in REPO_NAMES},
            "Unexpected app repository identity")
    # Use the verified immutable ID for subsequent metadata reads across the rename.
    release = client.json(f"/repositories/{REPO_ID}/releases/latest")
    require(release.get("draft") is False and release.get("prerelease") is False
            and release.get("published_at"), "Latest release is not published stable")
    tag = release.get("tag_name")
    require(isinstance(tag, str) and len(tag) <= 80 and VERSION.fullmatch(tag),
            "Unexpected stable release tag")
    return release


def release_assets(release):
    by_name = {}
    assets = release.get("assets")
    require(isinstance(assets, list), "Missing release assets")
    for item in assets:
        name = item.get("name")
        require(isinstance(name, str) and name not in by_name, "Invalid or duplicate release asset")
        by_name[name] = item
    return by_name


def verified_asset(assets, tag, name, maximum):
    item = assets.get(name, {})
    size, digest, url = item.get("size"), item.get("digest"), item.get("browser_download_url")
    require(item.get("state") == "uploaded" and integer(size, 1, maximum),
            f"Missing or incomplete release asset: {name}")
    require(isinstance(digest, str) and digest.startswith("sha256:") and SHA256.fullmatch(digest[7:]),
            f"Missing SHA-256 release digest: {name}")
    expected = {f"https://github.com/{repo}/releases/download/{tag}/{name}" for repo in REPO_NAMES}
    require(url in expected, f"Unexpected release asset URL: {name}")
    return {"size": size, "sha256": digest[7:], "url": url}


def bounded_notes(value):
    """Keep useful Markdown text, dropping invalid/empty values and capping UTF-8."""
    if not isinstance(value, str) or not value.strip():
        return None
    data = value.encode("utf-8", errors="replace")
    if len(data) > MAX_NOTES:
        return data[:MAX_NOTES - 4].decode("utf-8", errors="ignore") + "\n…"
    return data.decode("utf-8")


def binary_metadata(manifest):
    return {key: value for key, value in manifest.items() if key != "notes"}


def validate_manifest(raw, tag):
    require(isinstance(raw, dict) and type(raw.get("schema")) is int and raw["schema"] == 1,
            "Unsupported manifest schema")
    require(raw.get("versionName") == tag and isinstance(tag, str) and
            len(tag) <= 80 and VERSION.fullmatch(tag), "Manifest version does not match release")
    require(integer(raw.get("versionCode"), 1, 2_147_483_647) and
            integer(raw.get("minSdk"), 1, 10_000), "Invalid version code or minimum SDK")
    entries = raw.get("artifacts")
    require(isinstance(entries, list) and len(entries) == len(PACKAGES), "Expected both phone APKs")
    by_package = {}
    prefixes = set()
    for entry in entries:
        require(isinstance(entry, dict), "Invalid manifest artifact")
        package = entry.get("applicationId")
        require(package in PACKAGES and package not in by_package, "Unexpected or duplicate phone package")
        name, size, digest = entry.get("file"), entry.get("size"), entry.get("sha256")
        possible = {f"{p}-{tag}{PACKAGES[package]}.apk": p for p in ("Glucy", "JugglucoNG")}
        require(name in possible and integer(size, 1, MAX_APK) and
                isinstance(digest, str) and SHA256.fullmatch(digest), "Invalid phone artifact metadata")
        prefixes.add(possible[name])
        # Do not publish an upstream URL. A relative filename keeps downloads independent of GitHub.
        by_package[package] = {"applicationId": package, "file": name, "size": size, "sha256": digest}
    require(len(prefixes) == 1, "Phone variants use different release prefixes")
    result = {key: raw[key] for key in ("schema", "versionName", "versionCode", "minSdk")}
    result["artifacts"] = sorted(by_package.values(), key=lambda entry: entry["file"])
    if raw.get("notes") is not None:
        require(isinstance(raw["notes"], str), "Invalid release notes")
        notes = bounded_notes(raw["notes"])
        if notes is not None:
            result["notes"] = notes
    return result


def same_file(path, asset):
    require(not path.is_symlink() and path.is_file(), f"Not a regular asset: {path.name}")
    if path.stat().st_size != asset["size"]:
        return False
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(CHUNK), b""):
            digest.update(chunk)
    return digest.hexdigest() == asset["sha256"]


def read_manifest(path):
    require(not path.is_symlink() and path.is_file(), "Stable manifest is not a regular file")
    require(path.stat().st_size <= MAX_MANIFEST, "Stable manifest exceeds limit")
    raw = json.loads(path.read_bytes())
    require(isinstance(raw, dict), "Invalid stable manifest")
    return validate_manifest(raw, raw.get("versionName"))


def fsync_directory(path):
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def sync(destination, client):
    """Call under the writer lock. Old manifest is replaced only after both APKs are ready."""
    destination = Path(destination)
    release = latest_release(client)
    tag = release["tag_name"]
    assets = release_assets(release)
    current_path = destination / MANIFEST
    previous = read_manifest(current_path) if current_path.exists() or current_path.is_symlink() else None
    # Stage outside the served directory, on the same filesystem for atomic publication.
    with tempfile.TemporaryDirectory(prefix=".stable-mirror-", dir=destination.parent) as temp:
        staging = Path(temp)
        upstream_manifest = verified_asset(assets, tag, MANIFEST, MAX_MANIFEST)
        client.download(upstream_manifest, staging / MANIFEST)
        manifest = read_manifest(staging / MANIFEST)
        require(manifest["versionName"] == tag, "Manifest version does not match release tag")
        # GitHub release notes carry important information (including rename notices)
        # which the custom direct updater cannot otherwise see.
        if "notes" not in manifest:
            notes = bounded_notes(release.get("body"))
            if notes is not None:
                manifest["notes"] = notes
        canonical = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        require(len(canonical) <= MAX_MANIFEST, "Published manifest exceeds app metadata limit")
        if previous is not None:
            require(manifest["versionCode"] >= previous["versionCode"], "Refusing to roll back stable")
            if manifest["versionCode"] == previous["versionCode"]:
                require(binary_metadata(manifest) == binary_metadata(previous),
                        "Refusing to change an already published version code")

        pending = []
        for entry in manifest["artifacts"]:
            name = entry["file"]
            asset = verified_asset(assets, tag, name, MAX_APK)
            require(entry["size"] == asset["size"] and entry["sha256"] == asset["sha256"],
                    f"Manifest and release asset disagree: {name}")
            target = destination / name
            if target.exists() or target.is_symlink():
                require(same_file(target, asset), f"Refusing to overwrite immutable asset: {name}")
            else:
                client.download(asset, staging / name)
                pending.append(name)

        # All downloads verified before any public writes. Old APKs remain available.
        for name in pending:
            source = staging / name
            source.chmod(0o644)
            os.replace(source, destination / name)
        changed = previous is None or current_path.read_bytes() != canonical or bool(pending)
        if changed:
            # Persist the APK directory entries before making the manifest durable.
            fsync_directory(destination)
            with (staging / MANIFEST).open("wb") as file:
                file.write(canonical)
                file.flush()
                os.fsync(file.fileno())
            (staging / MANIFEST).chmod(0o644)
            # Same-filesystem rename is atomic for readers. Manifest is always published last.
            os.replace(staging / MANIFEST, current_path)
            fsync_directory(destination)
        return tag, changed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dest", required=True, type=Path,
                        help="absolute stable directory (only this directory should be web-served)")
    args = parser.parse_args()
    require(args.dest.is_absolute(), "Destination must be absolute")
    args.dest.mkdir(parents=True, exist_ok=True)
    require(not args.dest.is_symlink(), "Destination must not be a symlink")
    with (args.dest.parent / ".stable-mirror.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("Stable mirror already running; skipping")
            return
        tag, updated = sync(args.dest, GitHub())
        print(f"Stable mirror {'published' if updated else 'already current'}: {tag}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # HTTP exception includes the original request URL, never log signed redirect queries.
        print(f"Stable mirror failed: {type(exc).__name__}: {exc.reason if isinstance(exc, HTTPError) else str(exc)}",
              file=sys.stderr)
        sys.exit(1)
