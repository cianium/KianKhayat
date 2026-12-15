# Mission 02 — Unified Articles and Journal Reader

Scope: main portfolio Articles index, static legacy article reader, public Studio journal archive and article reader, cover rendering and published metadata. The Manage editor and existing content/revision/scheduling/translation workflow are retained; no article or media record is deleted. EN, DE and FA interfaces are localized without inventing article translations.

The bare blog root redirects to the main portfolio Articles page (302; ?ui selects the locale). Published Studio article detail URLs remain canonical at /<language>/<slug>/ on the blog host; the original Astro article pages, Quick Read, RSS, legacy canonical mappings and related reading remain intact. Searchable blog archive /journal/, saved articles, filter URLs, translation links, reader progress, sharing, tags, video/mobile/social cover support and analytics remain available.

The main index renders the approved snapshot without JavaScript and refreshes it using a narrow read-only catalog of published records. No article bodies, unpublished metadata, revisions or private workspace records are exposed by that endpoint. CORS is restricted to the three portfolio origins. Existing uploaded cover images are used; when absent a designed editorial placeholder is shown, not a fabricated photograph. The archive is noindex to avoid competing with the unified index; detail sitemap entries remain.

Deployment requires both the Studio image and the three site builds, with root and deep-link verification. No live server, database, DNS or Nginx changes are included.
