# Kian Studio — V10 foundation (not production-ready)

Independent Node 24 service; the existing Astro portfolio stays unchanged. First vertical slice: Google-only owner login, private dashboard, multilingual plaintext article creation/editing, draft/publish/unpublish, public blog. No demo bypass or public signup. Profile/project/certificate management, rich text, media, legacy article migration, links from the portfolio, backups and browser QA remain open.

## Local / VPS preview

- Node 24: `node --test studio/core.test.mjs` from repository root.
- Google Cloud Console: create a Web application OAuth client. Authorized redirect URI: `https://manage.kiankhayat.me/auth/callback`. Configure the consent screen and permitted test user if applicable. The owner account must be explicitly allowed. Prefer specifying the stable Google account subject; first successful verified Gmail login pins the subject to SQLite. Never commit credentials.
- Copy `studio/.env.example` to `studio/.env` on the server, populate it securely, chmod 600.
- In studio, run `docker compose up -d --build`. It binds only 127.0.0.1:8085; mount /data persistently. Configure the existing reverse proxy with exact Host preservation for the two domains and valid HTTPS certificates. Caddy example is provided, do not overwrite an existing proxy or bind ports already in use.
- Configure Cloudflare DNS for manage and blog only after staging checks. Do not change existing DNS for the three portfolio domains. Use TLS Full (strict) when proxied. Keep staging private until authorization is tested.
- Legacy records can now be imported into the private catalog (see below); no old articles are automatically published. The blog initially shows an empty state. Article text is escaped and rendered as plaintext paragraphs, not legacy HTML. Old article URLs and data remain untouched.

## Required before launch

Real Google OAuth integration (allowed and rejected accounts), verify cookie/TLS behavior, restart persistence, database backup and tested restore, rate limit at reverse proxy, review OAuth implementation, test supported languages and mobile accessibility, migrate original articles with sanitizer and preserve dates/URLs, add canonical/redirect/RSS/sitemap, integrate portfolio data, establish release gates. SQLite backups must use the SQLite backup mechanism or coordinated service stop; do not copy just a live WAL database file. Keep DB and backups private and persistent.

## V10.2 private legacy import

Run from the repository root after taking a database backup. On a VPS with the Studio container configured, use:
```sh
cd studio
docker compose run --rm --no-deps -v "$(cd .. && pwd):/legacy:ro" studio node /app/import-legacy.mjs /legacy
```
For a disposable local database: `STUDIO_DB=/tmp/studio-preview.sqlite node studio/import-legacy.mjs .`.
The importer is transactional and idempotent. It stages original JSON (including old HTML, translations and dates), derived hero profile, skills, translation dictionary and original media in the private SQLite catalog. It never overwrites edited catalog entries or silently accepts changed source data. It does not publish or modify Astro files. Visit /inventory on manage after owner login. Media BLOBs are private; signature/size checks are not full decoding or malware scanning. No public media/upload endpoint is enabled yet. Backups include the media and revisions; use a consistent SQLite backup or a coordinated service stop.

## V10.3 dashboard UI

Responsive Persian RTL workspace, theme switch, private catalog pages, article search/filter and editor feedback. Profile/project/certificate/media pages are explicitly read-only until CRUD and upload milestones. Browser tests use a loopback-only test proxy and ephemeral seeded owner session; they do not constitute real Google login or production TLS verification. No public portfolio design changed.

## V10.4 profile editor

After legacy import, the private profile page supports EN/DE/FA text, existing social links, separate light/dark portrait replacement, 5 fixed crop positions with local preview, and PDF resume replacement. Image uploads are decoded and re-encoded with the existing locked Sharp dependency, limited to 10 MiB/40 megapixels, with a 720px square WebP output. PDF uploads are limited to 20 MiB and signature/end-marker checked; they are unscanned and served only as an authenticated attachment, never inline. Revision checks and a transaction protect the media/profile update; no public media endpoint is enabled. The portfolio still uses its existing content until integration.

Docker build context is now the repo root (Compose resolves it automatically). No OAuth secrets are included in the build context. Studio browser CI uses Ubuntu 24.04, matching the existing portfolio browser workflow.

## V10.5 Project Studio

Private project creation, editing, search, archive/restore, Featured toggle, order and cover upload. Existing project slugs remain stable. New covers are decoded and re-encoded as WebP, fit within 1440×810 without enlargement, preserve aspect ratio and remain private. Main portfolio rendering is unchanged. Same-origin referrer policy supports origin-checked browser form POSTs without sending referrers to external sites. Real browser and deployment gates still apply.

## V10.6 Certificate Studio

Private creation, editing, search by title/issuer, category/status filters, archive/restore, order, multilingual text and separate image/PDF uploads. Existing certificates remain intact; no files or credentials are invented. Images are re-encoded to WebP within 2000×2000 preserving aspect ratio. PDFs are size/signature/EOF checked, not malware-scanned, and served only as private attachments. Removing a reference preserves the underlying bytes and revision history. No public certificate publishing until integration. Browser QA uses explicit browser context for Axe.

## V10.7 Article Studio

Additive article schema migration preserves prior plaintext. Markdown subset and sanitized HTML source with formatting toolbar, private preview, category/tags, SEO fields, translation group, cover/inline images, revision history and recovery. Server autosave starts after initial manual save, in separate private workspace; it does not overwrite published content. Schedule uses UTC and is materialized on the first application request after the due time. Only referenced images of published articles are publicly served; other assets remain private. Markdown is a bounded subset, not a full CommonMark parser or WYSIWYG. Legacy article migration and blog translation navigation/SEO are later milestones.

## V10.8 multilingual blog

Public blog has an independent editorial layout based on the portfolio palette, local theme switch, server-side search, language/category/tag filtering and pagination, published-only translations and related articles, heading outline and copy-link control. UI strings in English, German and Persian; other article languages display with the appropriate text direction and English UI fallback. No external frontend assets.

After the V10.2 catalog import and a consistent backup, run `docker compose exec studio node /app/blog-migration.mjs` in studio. The command stages all original/translated articles as private drafts, never publishes or overwrites edits, preserves original date strings and precise source dates separately, and transfers the existing cover. Each source group is transactional and idempotent; URL collisions or changed source stop the import for manual review. Review and explicitly publish individual variants in Article Studio. Existing portfolio URLs remain unchanged until integration and SEO stages.

## V10.9 Portfolio integration

The owner reviews and approves a fixed snapshot at /portfolio. A later edit cannot change that snapshot. Export and build are separate operator commands; neither modifies the running public site. In a trusted Node 24 checkout with locked dependencies, set STUDIO_DB to the private SQLite database (or export inside the existing container to its private /data directory), then run `node studio/portfolio-export.mjs RELEASE_ID NEW_PRIVATE_DIRECTORY`. On the trusted build host run `node studio/portfolio-build.mjs PRIVATE_BUNDLE NEW_RELEASE_DIRECTORY`. The latter requires Git, tar, npm, and ClamAV for new PDFs. It creates a fresh source archive, builds and validates all three locales, and emits sites/en, sites/de, sites/fa plus release.json. Keep bundles outside public roots. Only deploy the verified output via the V10.12 VPS procedure. The original source and legacy pages are retained. Automatic build/deploy worker and final cross-domain SEO are pending.

## V10.10 SEO and legacy URL migration

Blog exposes /sitemap.xml, /rss.xml, /rss/{canonical-language}.xml and /robots.txt. RSS is summary-only (50 latest published entries), with language and canonical GUID. BlogPosting JSON-LD, Open Graph, Twitter, canonical and reciprocal published-only alternates are server-rendered. Month-only legacy dates are never converted to an invented publication day. Management host returns noindex and disallows crawling. Add the public blog and portfolio sitemap URLs in Search Console after deployment; DNS verification is performed by the owner.

An approved portfolio snapshot maps old article URLs only if the matching imported original-language article is published. Builds emit legacy-redirects.json and legacy-redirects.conf **outside** sites/. Old static pages remain as fallback, with canonical/GUID pointing to the migrated article and migrated entries removed from old sitemaps. Before adding the generated include to each portfolio Nginx server block, verify every target is HTTP 200 on the real blog and test the configuration. Do not enable a redirect before publication, and do not unpublish a redirected article without withdrawing its redirect/rebuilding the portfolio first. No Nginx config or DNS is modified by this build.

## V10.11 hardening and backup

See docs/v10.11-release-audit.md for release gates and residual risks. Studio has initial resource limits of 512 MiB and one CPU; actual VPS sizing still needs measurements. Production startup revokes sessions on OAuth identity configuration changes. Native SQLite backup is consistent with WAL writes and strips sessions/OAuth state from the copy; verify and restore into a new unused database before any offline cutover. No automatic backup retention, offsite encryption or live rollback is configured yet. Scheduled posts are checked every 15 seconds while the service runs.

## V10.12 release candidate

See [the VPS release runbook](deploy/README.md). Use read-only preflight first. Installation is gated on an exact green main commit and refuses existing state; this is not an automatic updater. Nginx templates must be reviewed against actual server configuration and certificates. Backup timer is optional and static pointer rollback does not restore app/database. No live release has been performed.

## V10.13 release audit corrections

Project edits preserve existing localized metadata and equivalent URL labels. New links use HTTPS consistently with the exporter. Owner email is not emitted in the public OAuth initiation URL. Form transport cap accommodates three-language project documentation, with bounded 413/415 errors. Backups scrub deleted authentication records and vacuum the private copy. Release files are checksum-verified on staging and switching. See docs/v10.13-audit.md for limitations.

## V10.14 Writer Studio

Shayran-inspired writing workspace: status counters, categorized search, writing/SEO/publishing tabs, optional rich HTML editor, source editing, focus mode, estimated reading time and SEO preview. Conversion is authenticated and sanitized by the server; Markdown conversion is explicit and not lossless. Published content can be saved privately without unpublishing. Existing owner-only Google access and SQLite remain. See docs/v10.14-writer-studio.md. No Shayran production data or business modules are imported.

## V10.16 final journal QA

Cover preview/removal and media selection improvements, bounded range reads, inert saved library templates, extended browser tests. See docs/v10.16-final-journal-qa.md. All production changes remain subject to release gates.
