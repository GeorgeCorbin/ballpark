import { emoji } from './rules';
// Bare domain (no scheme or path) so Messages shows the text instead of a large link preview.
export const SHARE_DOMAIN = 'ballparkit.xyz';
export type ShareRound = { score?: number | null; referenceUsed?: boolean | null };
export function shareDate(date: string) {
 return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
}
export function shareText(date: string, total: number, rounds: ShareRound[]) {
 const line = rounds.map(r => `${r.score ?? 0}${emoji(r.score ?? 0)}${r.referenceUsed ? '💡' : ''}`).join(' ');
 return [`${SHARE_DOMAIN} · ${shareDate(date)}`, line, `Final score: ${total}`, SHARE_DOMAIN].join('\n\n');
}
