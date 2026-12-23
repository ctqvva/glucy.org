# Stable update mirror (VPS)

The website's optional Android update endpoint is
`https://glucy.org/updates/stable/update-manifest.json`.
This mirror polls GitHub for the latest published **regular release**, not
nightlies, draft releases or GitHub prereleases. The project currently uses
the `-Alpha` suffix for regular releases too.

The script needs Python 3 (standard library only), outbound HTTPS and enough
disk space. No GitHub token or signing key is needed. It verifies the immutable
app repository ID through the Glucy/JugglucoNG rename, verifies both phone APKs
(regular and Dub) against the uploaded release metadata and manifest hashes,
and keeps versioned APKs from previous releases. A failed fetch, invalid
release, mismatched immutable APK or rollback leaves the previous stable
manifest unchanged. The manifest is replaced atomically only after both APKs
are present. Release notes come from the upstream manifest, or from the GitHub
release description when the manifest has no notes. Notes-only corrections can
be mirrored without changing the published APK metadata. The app still independently checks the installed signing identity
before accepting an APK.

## One-time setup

From the existing glucy.org checkout on the VPS, update it as usual (e.g.
`git pull --ff-only origin main`). Review the currently active nginx
configuration first (`sudo nginx -T`); use the existing HTTPS virtual host,
not a new virtual host or a guessed document root.

Install the script and create a dedicated unprivileged user and writable
mirror directory outside the site checkout:

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin glucy-updates
sudo install -d -m 0755 -o glucy-updates -g glucy-updates /var/lib/glucy-updates
sudo install -d -m 0755 -o glucy-updates -g glucy-updates /var/lib/glucy-updates/stable
sudo install -D -m 0755 scripts/sync-stable-updates.py /usr/local/libexec/glucy-sync-stable
sudo -u glucy-updates /usr/bin/python3 /usr/local/libexec/glucy-sync-stable --dest /var/lib/glucy-updates/stable
```

If the account already exists, skip the first command. Check that the first
run succeeds and the manifest and both APKs exist. Only
`/var/lib/glucy-updates/stable/` is served; the sibling lock and temporary
staging directories must remain outside the URL mapping.

### Serve the files

In the existing glucy.org HTTPS `server` block, add these locations (or
adapt an existing static mapping if one is already present). They keep the
manifest revalidatable and the versioned APKs cacheable. Do not remove the
server's existing HTTPS/security headers.

```nginx
location = /updates/stable/update-manifest.json {
    alias /var/lib/glucy-updates/stable/update-manifest.json;
    default_type application/json;
    expires -1;
}

location ^~ /updates/stable/ {
    alias /var/lib/glucy-updates/stable/;
    types { application/vnd.android.package-archive apk; }
    default_type application/octet-stream;
    autoindex off;
    expires 365d;
}
```

```sh
sudo nginx -t && sudo systemctl reload nginx
curl -fsS https://glucy.org/updates/stable/update-manifest.json
```

Before enabling the preset in the app, verify both downloaded APKs through
the public endpoint against their manifest size and SHA-256. For example,
using Bash and installing `jq` if necessary:

```sh
(
  set -euo pipefail
  base=https://glucy.org/updates/stable
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsS "$base/update-manifest.json" -o "$tmp/manifest.json"
  jq -e '.artifacts | length == 2' "$tmp/manifest.json" >/dev/null
  jq -r '.artifacts[] | [.sha256, .size, .file] | @tsv' "$tmp/manifest.json" |
    while read -r hash size file; do
      curl -fsS "$base/$file" -o "$tmp/$file"
      test "$(wc -c < "$tmp/$file" | tr -d '[:space:]')" = "$size"
      printf '%s  %s\n' "$hash" "$tmp/$file" | sha256sum -c -
    done
)
```

### Fetch releases automatically

Create `/etc/systemd/system/glucy-stable-updates.service`:

```ini
[Unit]
Description=Fetch published Glucy phone updates
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
User=glucy-updates
ExecStart=/usr/bin/python3 /usr/local/libexec/glucy-sync-stable --dest /var/lib/glucy-updates/stable
TimeoutStartSec=15min
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/glucy-updates
```

Create `/etc/systemd/system/glucy-stable-updates.timer`:

```ini
[Unit]
Description=Check for a new stable Glucy release hourly

[Timer]
OnCalendar=hourly
Persistent=true
RandomizedDelaySec=5min

[Install]
WantedBy=timers.target
```

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now glucy-stable-updates.timer
sudo systemctl start glucy-stable-updates.service
sudo systemctl list-timers glucy-stable-updates.timer
sudo journalctl -u glucy-stable-updates.service -n 30 --no-pager
```

Alternatively, run the same command hourly from the dedicated user's crontab;
do not enable both schedulers. The script also takes a nonblocking writer lock.

Future releases require no manual APK upload: the next hourly run picks up a
complete published stable release. Older APKs are retained intentionally so an
app holding the previous manifest can still download them; monitor disk usage
and archive old files only after allowing for cached/in-flight downloads. To
update the script itself, pull website changes and rerun the script installation
command. To stop the mirror safely, disable the timer; the last published
files remain served.

## Local checks

```sh
python3 scripts/test-stable-updates.py
# Optional real GitHub smoke test; downloads real release assets locally only.
tmp=$(mktemp -d)
python3 scripts/sync-stable-updates.py --dest "$tmp/stable"
rm -r "$tmp"
```
