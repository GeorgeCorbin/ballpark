export const SOURCES = ['direct', 'scorecard', 'google', 'bing', 'duckduckgo', 'reddit', 'facebook', 'instagram', 'tiktok', 'youtube', 'x', 'newsletter', 'other'] as const;
export type Source = typeof SOURCES[number];
// Only fixed labels leave the browser. Never send URLs, free-text UTMs or click IDs.
export function acquisitionSource(href: string, referrer: string): Source {
  const url = new URL(href);
  if (url.searchParams.get('ref') === 'scorecard') return 'scorecard';
  const campaign = url.searchParams.get('utm_source');
  if (campaign) return SOURCES.includes(campaign as Source) ? campaign as Source : 'other';
  if (!referrer) return 'direct';
  try {
    const host = new URL(referrer).hostname;
    if (host === url.hostname) return 'direct';
    for (const [source, domains] of Object.entries({google:['google.com'],bing:['bing.com'],duckduckgo:['duckduckgo.com'],reddit:['reddit.com'],facebook:['facebook.com','fb.com'],instagram:['instagram.com'],tiktok:['tiktok.com'],youtube:['youtube.com'],x:['x.com','twitter.com','t.co']})) {
      if (domains.some(domain => host === domain || host.endsWith('.'+domain))) return source as Source;
    }
  } catch { /* Malformed or withheld referrals are never persisted. */ }
  return 'other';
}
