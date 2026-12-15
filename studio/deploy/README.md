# V10.12 VPS release runbook — Debian / Docker / Nginx

**Release candidate, NOT permission to deploy yet.** The exact commit merged into main must have successful Studio CI, Validate and build content and Browser E2E runs on main. The automated release gate fails closed for missing, failed, or running checks. The draft PR must be reviewed first. No remote server, DNS or Google settings have been changed.

## 0. Review and preflight

Use a trusted checkout at the exact reviewed commit on the server. The first-install script assumes Docker Engine, Compose v2, git, curl, iproute2, util-linux, Python 3 and standard GNU utilities. Do not pipe remote scripts to a privileged shell. Run:

```sh
sudo bash studio/deploy/vps.sh preflight
```

This reports available memory, disk, Docker containers and listeners on 80/443/8085 without changing the stack. Resolve a port collision rather than killing an unrelated service. The install gate requires at least 1 GiB available memory and 4 GiB free disk on /srv. These are conservative minimums for the runtime, NOT permission to run a heavy Astro build concurrently on a small VPS. Check Docker storage separately. On a constrained server, build the static sites on a separate trusted build host.

## 1. Prepare Google credentials and install Studio privately

Create a Google OAuth Web application with exactly `https://manage.kiankhayat.me/auth/callback` as the authorized redirect URI. Configure consent and owner/test user as applicable. Prefer a pinned Google subject; Gmail email can pin on the first successful login. Never post credentials in chat or commit them.

```sh
sudo bash studio/deploy/vps.sh init-config
sudoedit /srv/kian-studio/config/studio.env
sudo bash studio/deploy/vps.sh install --confirm-new-install
sudo bash studio/deploy/vps.sh status
sudo bash studio/deploy/vps.sh import
```

The installer requires a clean tracked checkout, exact origin/main SHA and successful GitHub checks; it refuses an existing Kian container, volume or state. It builds a commit-tagged image, validates config without printing secrets, binds only loopback 8085, probes both hosts and stores the installed SHA. The volume is independent of every other stack. A failed install may leave the project's volume/container for inspection; do not delete it blindly. Import backs up first, stages legacy catalog and twelve article variants as drafts. No automatic publication.

## 2. DNS, HTTPS and Nginx

Retain the three existing portfolio DNS and hosting settings until deliberate cutover. Add manage and blog A/AAAA records to the VPS; do not publish incorrect IPv6 records. For Cloudflare use Full (strict); during certificate issuance follow the chosen ACME validation method. Inspect current Nginx server names, TLS cert paths, firewall and any reverse proxy before changes. Save a private configuration backup. Avoid duplicate virtual hosts and listen conflicts.

Review the examples in this directory. The http-context rate zones go in the existing Nginx http context; proxy snippet in snippets; new Studio server blocks only after valid certificates are available. Adjust certificate file paths to actual certificates. If behind Cloudflare, configure trusted real-IP ranges before using IP rate limiting (never trust arbitrary X-Forwarded-For). The callback access log is disabled in the example. Test `nginx -t` before reload. Verify no public direct access to 8085. Test authorized and unauthorized Google accounts on HTTPS; confirm cookie security, logout, and restart persistence. Do not expose credentials or SQLite. Real OAuth has not been tested.

## 3. Approve and build the actual portfolio

Review/edit all three language versions and all public media in Studio. Publish only intended blog articles, then approve a fixed content snapshot at /portfolio. On the VPS:

```sh
sudo bash studio/deploy/vps.sh export RELEASE_ID
```

Transfer the printed private bundle via a trusted encrypted channel to a separate trusted Node 24 build host using the same reviewed source commit. Install locked dependencies (npm ci). Run:

```sh
node studio/portfolio-build.mjs /private/bundle /private/new-release
```

ClamAV with current signatures is required for newly uploaded PDFs. Never use a CI synthetic fixture as a live release. Keep private bundle and credentials out of the webroot. Transfer the verified build output back securely. The builder emits checksums.json; every staged file is checked before activation/rollback. This detects transfer corruption, not an attacker who can rewrite the manifest; use trusted transport and source. On the VPS, stage it:

```sh
sudo bash studio/deploy/portfolio-switch.sh stage /private/new-release
```

The printed ID identifies the immutable staged directory. Initial cutover: back up existing static webroots and Nginx settings; initialize the pointer BEFORE changing existing Nginx roots:

```sh
sudo bash studio/deploy/portfolio-switch.sh initialize STAGED_ID --confirm-before-nginx
```

Merge the static snippet into each existing HTTPS server block, using en/de/fa roots respectively. Test and reload Nginx manually; validate all five sites, including the release marker on each portfolio origin, deep links, images, CV, blog and actual Google login. If initial cutover fails, restore previous Nginx config and roots. Later static switches use:

```sh
sudo bash studio/deploy/portfolio-switch.sh activate STAGED_ID --confirm-switch
sudo bash studio/deploy/portfolio-switch.sh rollback PREVIOUS_ID --confirm-switch
```

The script verifies the managed previous root, switches a symlink atomically and checks HTTPS pages and the release marker for all three languages. On failure it restores the prior pointer. It does NOT change Nginx config, application image, database or legacy redirect include. Reconcile redirects separately before every switch. Activate generated legacy-redirects.conf only after verifying every destination is publicly HTTP 200; remove redirects before unpublishing a target. Do not activate if a target is a draft.

## 4. Backup, recovery, monitoring

```sh
sudo bash studio/deploy/vps.sh backup
```

The backup is made online with SQLite's backup API, verified inside the container, copied to a private host directory, and checked by SHA-256. It contains private drafts and media; copy it to encrypted offsite storage. The container also retains the backup, so monitor disk usage and implement a reviewed retention policy. The sample systemd service/timer is optional; adjust to the exact installed checkout path, install only after a successful manual backup, and verify timer runs. No timer is installed automatically.

For a database restore drill, use the backup CLI to restore into a NEW unused file, verify integrity, and exercise a separate private test instance. Do not overwrite or mix a live SQLite file with an old WAL/SHM. For real recovery, stop only Kian Studio, preserve the current database and WAL/SHM together, restore and test separately, then perform a reviewed offline switch. The installer intentionally does not auto-update an existing stack. Application image rollback requires a reviewed prior image/schema combination and pre-upgrade backup; static rollback does not roll back the database or app. Do not use docker system prune or remove other services.

Measure actual idle/peak RAM, CPU, disk, latency and browser Core Web Vitals. Submit the five origins' appropriate sitemaps in Search Console (manage is not indexable). Verify TLS renewal, backup restore, logs and redirects. A final live GO decision requires these checks.

## 5. Residual audit risk

The V10.11 npm audit passed the high severity gate but reported Moderate advisories for Astro and css-what. Astro is used for static builds, not the Studio HTTP routing or an SSR/image server; that reduces relevance of the reported Astro Node adapter issue but does not constitute a complete risk assessment. Review the advisory paths and patch with a compatible lockfile and full regression testing before live approval. Do not use npm audit fix --force blindly. The runtime smoke failure has a more diagnostic direct HTTP probe in this release; the new CI must verify the fix. No performance benchmark or independent penetration test has been completed.

### Mission 02: unified article index

The Studio runtime now redirects the bare blog root (HTTP 302) to the English portfolio /articles/ route; explicit ?ui=fa or ?ui=de selects the corresponding site. Existing article URLs /<language>/<slug>/, /saved/, RSS, media and sitemap remain on the blog host. The server-rendered searchable archive is /journal/; old filter URLs at /?q=... remain supported. No Nginx catch-all redirect is needed or permitted, because it would break deep links and the public catalog.

Deploy both the reviewed Studio image and the three portfolio builds together. Verify the three root redirect targets, one published article, its cover and /journal/, /saved/, /rss.xml, /sitemap.xml and /public/articles.json. The latter is a read-only published metadata endpoint; only the three portfolio origins receive CORS permission. The public listing refreshes through it and retains the approved snapshot/local archive if unavailable. The blog root should return 302, not 200; /healthz and /journal/ should return 200. No manual publication or migration of drafts is required.

### Vercel-hosted portfolio (current architecture)

When the three public sites are on Vercel, **do not** run the static Nginx root/pointer switch procedure in section 3. Use the reviewed EN/DE/FA builds with output dist/en, dist/de, dist/fa on their respective existing Vercel projects. Blog and Manage remain on the VPS; keep their DNS and TLS unchanged. If an existing runtime is detected, use a verified backup and separately reviewed update, not the first-install command. See docs/articles-vercel-vps-handoff.md.

#### Updating an already-installed Studio runtime

Use a new clean checkout at the exact approved main revision; keep the old checkout and prior image. Run `sudo bash studio/deploy/vps.sh preflight` and inspect the state before taking action. Once CI on main passes and the owner explicitly approves installation, execute `sudo bash studio/deploy/vps.sh update --confirm-update`. The update checks the existing container and recorded image, builds the candidate, validates configuration without opening the data volume, makes and verifies an online backup from the running container, and switches only the Kian Studio service. The installed SHA changes only after full loopback probes succeed. A failed runtime probe intentionally stops the procedure without automatic database restore or schema rollback. Preserve the verified backup, old image and logs, and investigate before recovery. Never rerun first-install or legacy import on an existing live database. No update is executed by preparing this repository.
