import {describe,it,expect} from 'vitest';
import {shareText,shareDate} from '../lib/game/share';
describe('share card',()=>{
 it('matches the maptap-style layout with a lightbulb for references',()=>expect(shareText('2026-11-14',376,[{score:76,referenceUsed:true},{score:58},{score:81},{score:34},{score:12}])).toBe('ballparkit.xyz · November 14\n\n76🟩💡 58🟨 81🟩 34🟧 12🟥\n\nFinal score: 376\n\nballparkit.xyz/?ref=scorecard'));
 it('formats the challenge date without shifting time zones',()=>{expect(shareDate('2026-01-01')).toBe('January 1');expect(shareDate('2026-12-31')).toBe('December 31');});
 it('treats unscored rounds as zero',()=>expect(shareText('2026-11-14',100,[{score:100},{score:null},{}])).toContain('100🎯 0🟥 0🟥'));
 it('keeps the referral link without a scheme so Messages does not build a link preview',()=>{const t=shareText('2026-11-14',0,[]);expect(t.endsWith('\n\nballparkit.xyz/?ref=scorecard')).toBe(true);expect(t).not.toMatch(/https?:/);});
});
