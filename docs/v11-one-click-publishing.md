# Kian Studio V11 — One-click publishing
Status: phase 1 package generator and phase 2 durable ledger foundation; not a live publishing feature.

## Design decision
Keep the public three-language static Astro sites on their existing Vercel projects, and keep Studio, SQLite and blog on the existing VPS. The owner approves an immutable snapshot. The publishing worker—not the HTTP request or the Studio container—exports, builds, validates, packages, stages, verifies and promotes that snapshot. No Docker socket in Studio; no public database, private bundle, or credentials in deployment artifacts. No changes to DNS or other services.

The verified Release 3 manual deployment is the operational baseline. Its promotion and twelve live HTML checks succeeded. Subsequent automated deployments must retain the previous deployment IDs, verify each candidate against the exact release, preserve all routes and headers, and verify public content after promotion. Three independent Vercel promotions are not atomic; partial promotion must be detected and reconciled with explicit recovery policy.

## Phase 1 (this change)
- `studio/deploy/vercel-package.py RELEASE_DIR NEW_PRIVATE_PACKAGE_DIR` verifies the existing release checksum manifest, copies only the public three-language output, generates Build Output API v3 routing, preserves script-hash CSP and security headers, sets immutable asset cache, preserves approved legacy blog redirects and adds a public release marker.
- Packaging never deploys, requires no Vercel credentials, and cannot overwrite a prior package. The package is not itself proof of a successful production deployment.
- Tests run through the existing Studio CI deployment-test glob. Target URLs of legacy redirects still need live validation prior to promotion. HSTS is not newly imposed by this package; existing host/TLS policy must be checked.
- The package intentionally does not bind to a Vercel project. A worker must bind exact verified team, project and domain IDs.

## Phase 2 — durable queue and worker
Implemented in this revision: SQLite job/event/target ledger, integrated into the existing store and runtime image. The queue is not exposed over HTTP yet. Claims are hashed; fixed failure reason codes avoid leaking arbitrary command output. A claimed job remains blocked after a crash until a trusted host operator establishes the worker lock and reconciles it. A failure during promotion or public checking holds the queue in recovery-required. The ledger records attestations; the future worker must actually verify them. No production worker is provisioned by this change.

Add SQLite publishing job/event records with immutable release ID/digest, code SHA, actor, timestamps, state, per-language deployment IDs, prior production IDs, attempts and redacted errors. Use a single active job, idempotency, transactional claims, bounded retries, restart recovery, explicit cancel before promotion, and audited manual retry/rollback. Separate backup/export, resource-gated build, package, stage and verify steps from the HTTP request; use a constrained host worker with fixed commands and no arbitrary user shell arguments. Worker credentials stored outside Studio in restricted service configuration, never returned via HTTP or logs. Keep current approval-only behavior if worker not provisioned.

## Phase 3 — publishing UI and operation
Extend /portfolio using existing owner session, origin and CSRF controls. Review includes precise field-level SEO and media errors; confirm and enqueue one release; display actual queue/worker events and each language result; distinguish approved, built, staged and published. Preserve editing, preview, draft and article workflows. Articles remain on live blog; update portfolio snapshot when needed. Scheduled content should be evaluated at its publishing time, not silently mutate approved snapshots. Preserve existing PDF scan/privacy gates and backup behavior.

Stage prebuilt production candidates with skip-domain; verify exact project, content, asset URLs, route redirects, status codes, security headers and release marker before promotion. Use authenticated access to protected candidates, never disable project protection. Vercel CLI may create persistent automation bypass secrets; provision and rotate/revoke deliberately, do not create uncontrolled secrets. After promotion verify all custom domains without bypass. Prevent concurrent Git auto-deployments from overwriting the CMS-published snapshot; review Vercel project settings before any change.

Acceptance: from the existing admin UI, owner adds a project or credential, previews, approves and clicks publish; all three public sites show the same release after verification without SSH. Simulate restart, resource exhaustion, tampering, network errors, partial promotion, stale revision, failed malware scan and rollback. Existing tests plus full browser and deployment QA are required before main merge or VPS update.
