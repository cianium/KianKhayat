# Mission 05 — Privacy and shared footer

Scope: public portfolio privacy page, global portfolio footer, one privacy-policy link in the existing journal footer, and regression tests. No changes to account authentication, form delivery, analytics, storage, hosting, database or production configuration.

The new notice is localized in EN/DE/FA and describes the implementation observed in the repository: EmailJS contact fields, Vercel and separate VPS, Google Fonts, public contribution API, local theme/bookmarks, daily journal counters and approximately 90-day counter pruning. The original source fixture is retained; outdated statements and date are explicitly documented as revised. Provider notices: https://vercel.com/legal/privacy-notice and https://www.emailjs.com/legal/privacy-policy/.

Owner review before production: confirm actual infrastructure/access log retention, email and backup retention, enabled hosting analytics, applicable legal basis/jurisdiction, international transfers and processor arrangements. This is a technical privacy notice draft, not a certified legal compliance assessment. No new tracking or cookie consent system is introduced.

Footer preserves all six navigation destinations, brand, original copyright and adds social icons from the approved profile (same destinations as Contact), RSS, language navigation retaining the current route, and a back-to-top anchor. Theme, RTL and no-JS navigation preserved. No production release.
