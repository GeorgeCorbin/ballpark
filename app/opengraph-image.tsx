import { ImageResponse } from 'next/og';

export const alt = 'Ballpark It — Can you ballpark it? Five impossible questions. Five educated guesses.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function SocialPreview() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#f1ead8', color: '#263b4b', padding: '58px 70px', borderTop: '12px solid #263b4b' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 25, borderBottom: '3px solid #263b4b' }}>
        <div style={{ display: 'flex', fontSize: 56, fontWeight: 700 }}>Ballpark It<span style={{ color: '#a63e32' }}>.</span></div>
        <div style={{ fontSize: 23 }}>ballparkit.xyz</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 40 }}>
        <div style={{ fontSize: 84, fontWeight: 700, letterSpacing: -3 }}>Can you ballpark it?</div>
        <div style={{ fontSize: 31, marginTop: 24 }}>Five impossible questions. Five educated guesses.</div>
        <div style={{ fontSize: 27, marginTop: 15, color: '#626355' }}>The daily estimation game. Close counts here.</div>
      </div>
      <div style={{ display: 'flex', gap: 24, marginTop: 45 }}>{[1, 2, 3, 4, 5].map(n => <div key={n} style={{ display: 'flex', width: 54, height: 54, alignItems: 'center', justifyContent: 'center', border: '2px solid #a63e32', color: '#a63e32', fontSize: 27 }}>{n}</div>)}</div>
    </div>,
    size,
  );
}
