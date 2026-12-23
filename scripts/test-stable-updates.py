#!/usr/bin/env python3
"""Offline tests using pinned-repository fake GitHub metadata and byte payloads."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location("mirror", Path(__file__).with_name("sync-stable-updates.py"))
mirror = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mirror)


def sha(data):
    return hashlib.sha256(data).hexdigest()


class FakeGithub:
    def __init__(self, tag="1.3.3-Alpha", code=1033, prefix="JugglucoNG", renamed=False):
        self.repo_name = "ctqvva/Glucy" if renamed else "ctqvva/JugglucoNG"
        self.repo = {"id": mirror.REPO_ID, "full_name": self.repo_name}
        self.downloads, self.metadata = [], []
        self.failure = None
        self.payloads = {}
        self.manifest = {"schema": 1, "versionName": tag, "versionCode": code,
                         "minSdk": 26, "artifacts": []}
        self.release = {"draft": False, "prerelease": False, "tag_name": tag,
                        "published_at": "2026-01-01T00:00:00Z", "assets": []}
        for package, suffix in mirror.PACKAGES.items():
            name = f"{prefix}-{tag}{suffix}.apk"
            data = (name + "-signed-apk-fixture").encode()
            self.add_asset(name, data)
            self.manifest["artifacts"].append({"applicationId": package, "file": name,
                                               "size": len(data), "sha256": sha(data)})
        self.refresh_manifest_asset()

    def add_asset(self, name, data):
        url = f"https://github.com/{self.repo_name}/releases/download/{self.release['tag_name']}/{name}"
        self.payloads[url] = data
        self.release["assets"].append({"name": name, "state": "uploaded", "size": len(data),
                                       "digest": "sha256:" + sha(data), "browser_download_url": url})

    def refresh_manifest_asset(self):
        self.release["assets"] = [a for a in self.release["assets"] if a["name"] != mirror.MANIFEST]
        self.add_asset(mirror.MANIFEST, json.dumps(self.manifest).encode())

    def json(self, path):
        self.metadata.append(path)
        if path == "/repos/ctqvva/Glucy" and not self.repo_name.endswith("/Glucy"):
            raise HTTPError(path, 404, "not found", {}, None)
        if path.startswith("/repos/"):
            return copy.deepcopy(self.repo)
        assert path == f"/repositories/{mirror.REPO_ID}/releases/latest"
        return copy.deepcopy(self.release)

    def download(self, asset, target):
        self.downloads.append(asset["url"])
        if self.failure and asset["url"].endswith(self.failure):
            raise OSError("interrupted transfer")
        payload = self.payloads[asset["url"]]
        mirror.require(len(payload) == asset["size"] and sha(payload) == asset["sha256"], "digest mismatch")
        target.write_bytes(payload)


class MirrorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.destination = Path(self.temp.name) / "stable"
        self.destination.mkdir()

    def tearDown(self):
        self.temp.cleanup()

    def seed(self):
        return mirror.sync(self.destination, FakeGithub())

    def snapshot(self):
        return {p.name: p.read_bytes() for p in self.destination.iterdir()}

    def test_seed_and_repeat_reuses_immutable_apks(self):
        client = FakeGithub()
        self.assertEqual(mirror.sync(self.destination, client), ("1.3.3-Alpha", True))
        self.assertIn("/repos/ctqvva/JugglucoNG", client.metadata)
        files = self.snapshot()
        manifest = json.loads(files[mirror.MANIFEST])
        for artifact in manifest["artifacts"]:
            self.assertEqual(sha(files[artifact["file"]]), artifact["sha256"])
            self.assertNotIn("url", artifact)
        client.downloads.clear()
        self.assertEqual(mirror.sync(self.destination, client), ("1.3.3-Alpha", False))
        self.assertEqual(len(client.downloads), 1)
        self.assertEqual(self.snapshot(), files)

    def test_rename_upgrade_keeps_previous_apks(self):
        self.seed()
        old = self.snapshot()
        client = FakeGithub("1.3.4-Alpha", 1034, "Glucy", True)
        # Even if the original manifest contains URLs, the mirror never publishes them.
        client.manifest["artifacts"][0]["url"] = "https://github.com/example/not-the-mirror.apk"
        client.refresh_manifest_asset()
        self.assertEqual(mirror.sync(self.destination, client), ("1.3.4-Alpha", True))
        files = self.snapshot()
        self.assertEqual(len(files), 5)
        for name, data in old.items():
            if name != mirror.MANIFEST:
                self.assertEqual(files[name], data)
        self.assertEqual(json.loads(files[mirror.MANIFEST])["versionCode"], 1034)
        self.assertNotIn(b'"url"', files[mirror.MANIFEST])

    def test_interrupted_second_apk_keeps_previous_stable(self):
        self.seed()
        old = self.snapshot()
        client = FakeGithub("1.3.4-Alpha", 1034, "Glucy", True)
        client.failure = "Glucy-1.3.4-Alpha.apk"
        with self.assertRaises(OSError):
            mirror.sync(self.destination, client)
        self.assertEqual(self.snapshot(), old)

    def test_rollback_rejected(self):
        mirror.sync(self.destination, FakeGithub("1.3.4-Alpha", 1034, "Glucy", True))
        old = self.snapshot()
        with self.assertRaisesRegex(ValueError, "roll back"):
            self.seed()
        self.assertEqual(self.snapshot(), old)

    def test_same_version_cannot_change(self):
        self.seed()
        old = self.snapshot()
        client = FakeGithub()
        client.manifest["minSdk"] = 27
        client.refresh_manifest_asset()
        with self.assertRaisesRegex(ValueError, "already published version"):
            mirror.sync(self.destination, client)
        self.assertEqual(self.snapshot(), old)

    def test_invalid_repo_draft_prerelease_and_tag(self):
        for fix in (lambda c: c.repo.update(id=1), lambda c: c.release.update(draft=True),
                    lambda c: c.release.update(prerelease=True),
                    lambda c: c.release.update(tag_name="nightly-2026-01-01")):
            with self.subTest(fix=fix):
                client = FakeGithub()
                fix(client)
                with self.assertRaises(ValueError):
                    mirror.sync(self.destination, client)
                self.assertEqual(self.snapshot(), {})

    def test_invalid_manifest_metadata(self):
        for fix in (
            lambda m: m.update(schema=2), lambda m: m.update(versionName="1.3.4-Alpha"),
            lambda m: m["artifacts"].pop(),
            lambda m: m["artifacts"][0].update(applicationId="tk.glucodata.ng.wear"),
            lambda m: m["artifacts"][0].update(file="../bad.apk"),
            lambda m: m["artifacts"][0].update(sha256="0" * 64),
            lambda m: m["artifacts"][0].update(size=-1),
        ):
            with self.subTest(fix=fix):
                client = FakeGithub()
                fix(client.manifest)
                client.refresh_manifest_asset()
                with self.assertRaises(ValueError):
                    mirror.sync(self.destination, client)
                self.assertEqual(self.snapshot(), {})

    def test_missing_asset_digest_unuploaded_and_unsafe_url(self):
        for fix in (lambda c: c.release["assets"].pop(0),
                    lambda c: c.release["assets"][0].update(digest=None),
                    lambda c: c.release["assets"][0].update(state="new"),
                    lambda c: c.release["assets"][0].update(browser_download_url="https://evil.invalid/foo.apk")):
            with self.subTest(fix=fix):
                client = FakeGithub()
                fix(client)
                with self.assertRaises(ValueError):
                    mirror.sync(self.destination, client)
                self.assertEqual(self.snapshot(), {})

    def test_immutable_collision_rejected(self):
        client = FakeGithub()
        name = client.manifest["artifacts"][0]["file"]
        (self.destination / name).write_bytes(b"not the release")
        with self.assertRaisesRegex(ValueError, "immutable"):
            mirror.sync(self.destination, client)
        self.assertEqual(self.snapshot(), {name: b"not the release"})

    def test_redirect_host_restrictions(self):
        self.assertTrue(mirror.allowed_url("https://release-assets.githubusercontent.com/path?q=1", mirror.DOWNLOAD_HOSTS))
        for url in ("http://github.com/file", "https://github.com.evil.invalid/file",
                    "https://user@github.com/file", "https://github.com:444/file"):
            self.assertFalse(mirror.allowed_url(url, mirror.DOWNLOAD_HOSTS))


if __name__ == "__main__":
    unittest.main()
