import {createHash} from 'node:crypto';
import {db} from './db';
import type {Suggestion} from './suggestions';

export async function saveSuggestion(suggestion:Suggestion){
 const contentHash=createHash('sha256').update(JSON.stringify(suggestion)).digest('hex');
 await db.questionSuggestion.createMany({data:[{...suggestion,contentHash}],skipDuplicates:true});
}
