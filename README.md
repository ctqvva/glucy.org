# glucy.org

A static site. Serve this directory to preview it locally.

## Downloads during the Glucy rename

The homepage uses the published assets in `releases.json` as its fallback.
It switches to `1.3.4-Alpha` only after the public GitHub release lists all four
expected Glucy APKs: phone, Wear OS, and the two Dub variants. The release can
come from `ctqvva/Glucy` or the current `ctqvva/JugglucoNG` repository.
The release workflow still needs to publish the APKs under the `Glucy-` prefix
for that cutover. The older URLs and checksums remain intact until then, and a
newer stable release in the feed takes precedence.

Nightly downloads are discovered from the public GitHub releases API. Direct
APK links appear only for a published nightly with all four uploaded APKs.
If the API is unavailable or no complete nightly exists, the permanent
GitHub Releases link stays visible. Nightly entries in `releases.json` are
not used because old tags are pruned.

## Sensor illustrations

The SVGs in `assets/sensors` are transparent vector exports of the Android
app’s `SensorArt.kt` drawing functions (source revision `f484b282b`), rendered
with a fixed neutral palette for the website. They do not contain screenshots
as inputs. The vector converter embeds a few paint effects where SVG cannot
represent the PDF shading directly.

## Independent stable Android update mirror

The optional app update source is
`https://glucy.org/updates/stable/update-manifest.json`. The app uses that
manifest and downloads the two already-signed phone APKs from glucy.org
itself, not by redirecting to GitHub. See [server setup](scripts/stable-updates.md)
to enable automatic release fetching on the existing VPS. The mirror is
separate from this checkout; its APKs are not committed to git.
