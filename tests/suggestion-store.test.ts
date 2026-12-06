import {afterAll,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
process.loadEnvFile('.env');
import {saveSuggestion} from '../lib/suggestion-store';
import {db} from '../lib/db';
const question='Store test '+randomUUID();
afterAll(async()=>{await db.questionSuggestion.deleteMany({where:{question}});await db.$disconnect();});
it('stores a suggestion durably and deduplicates concurrent retries',async()=>{
 const value={question,estimate:'42 units',sourceUrl:'https://example.com/source'};
 await Promise.all([saveSuggestion(value),saveSuggestion(value)]);
 const rows=await db.questionSuggestion.findMany({where:{question}});
 expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject(value);
 expect(rows[0].contentHash).toMatch(/^[a-f0-9]{64}$/);
});
