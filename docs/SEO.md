# Search and AI discoverability

No one can guarantee a ranking or an AI recommendation. Google and AI assistants choose results from how well a page answers a query, who links to or mentions the site, and (for assistants) what they learned in training or fetch through a search index. This page lists what the site does itself and what has to happen off the site.

## In the code

- Per-page canonical URLs (`/`, `/about`, `/privacy`, `/terms`), based on `APP_URL`. In production `APP_URL` must be `https://ballparkit.xyz`, or every canonical and sitemap entry points at the wrong host.
- JSON-LD: `Organization`, `WebSite` and `WebApplication` on `/`; `FAQPage` on `/about`. FAQ answers are rendered visibly on the page from the same data.
- `app/robots.ts` allows search and AI crawlers (Googlebot, Bingbot, GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, PerplexityBot, Google-Extended, Applebot). `/admin`, `/api/` and `/stats` stay blocked.
- `app/sitemap.ts` lists the public pages; `public/llms.txt` gives AI tools a plain-text summary. Keep the facts in `llms.txt` in sync with the rules on `/about`.
- Do not claim "#1" or similar rankings in page copy or structured data unless a third party has said so. Search engines and assistants discount it, and it can read as misleading.

## Off the site (owner tasks)

1. Verify `ballparkit.xyz` in Google Search Console, submit `https://ballparkit.xyz/sitemap.xml`, and request indexing of `/` and `/about`.
2. Do the same in Bing Webmaster Tools. ChatGPT search and several other assistants rely on Bing's index.
3. Earn real mentions and links: Product Hunt, Hacker News "Show HN", relevant subreddits (daily-game and trivia communities), game-directory and "games like..." lists, puzzle newsletters, and press. Assistants recommend what is widely discussed, so this matters more than any on-page change.
4. Keep the daily game stable and fast, and keep sharing results (the share card links back to `ballparkit.xyz`).
5. Check progress by searching for the brand name and for queries such as "daily estimation game" in Search Console and in each assistant. Expect weeks to months.
