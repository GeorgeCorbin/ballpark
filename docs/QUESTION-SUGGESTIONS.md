# Question suggestions

The homepage footer and About page open a scorebook-style modal. Visitors enter a question and optional estimate and HTTP(S) source URL. No account or contact information is collected. The server validates and saves the submission in PostgreSQL; it sends no email and needs no SMTP configuration.

Authenticated `/admin` shows the latest 100 suggestions, newest first. Ideas remain unverified and must pass normal source and editorial review before entering rotation. Source links are displayed but never fetched by the server. User text is rendered as text, not HTML. Suggestions are never published automatically or sent to analytics. Avoid including personal information; submissions remain until an administrator removes them from the database. A future inbox version can add pagination and review status.

The endpoint requires the site's Origin, caps streamed bodies at 8 KiB, and permits three attempts per hashed network address per hour, with a global limit of 100 per day. The existing Nginx proxy overwrites X-Real-IP. Failed validation, rate limits or database writes never show a success message. Identical payloads deduplicate by a content hash, including concurrent retries.

Tests cover validation, size/origin limits, private rate keys, database failures, concurrent deduplication, authenticated admin visibility, mobile modal interaction, accessibility and persistent storage. Production smoke tests do not create suggestions.
