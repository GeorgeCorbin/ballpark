import {z} from 'zod';
import {SUGGESTION_LIMITS} from './contact';

export const suggestionSchema=z.strictObject({
 question:z.string().trim().min(10).max(SUGGESTION_LIMITS.question),
 estimate:z.string().trim().max(SUGGESTION_LIMITS.estimate).default(''),
 sourceUrl:z.string().trim().max(SUGGESTION_LIMITS.sourceUrl).pipe(z.union([z.literal(''),z.url({protocol:/^https?$/})])).default(''),
});
export type Suggestion=z.infer<typeof suggestionSchema>;
