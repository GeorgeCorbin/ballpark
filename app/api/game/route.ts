import { NextResponse } from 'next/server';
import { z } from 'zod';
import { player,limit,sameOrigin,isAdmin } from '@/lib/security';
import { gameAction } from '@/lib/game/service';
import { SOURCES } from '@/lib/analytics/source';
import { excludeRequest } from '@/lib/analytics/collection';
const input=z.object({source:z.enum(SOURCES).optional(),analyticsOptOut:z.boolean().optional(),action:z.enum(['load','start','reference','draft','submit','next','share']),guess:z.string().max(100).optional(),position:z.number().int().min(0).max(4).optional()});
export async function POST(req:Request){try{sameOrigin(req);const id=await player();await limit('game:'+id,240);const body=input.parse(await req.json());return NextResponse.json(await gameAction(id,body.action,body.guess,body.position,undefined,{source:body.action==='load'?body.source:undefined,excluded:excludeRequest(req.headers,body.analyticsOptOut===true,await isAdmin())}),{headers:{'Cache-Control':'no-store'}});}catch(e){console.error('game request failed',e instanceof Error?e.message:'unknown');return NextResponse.json({error:e instanceof z.ZodError?'Invalid request':'Unable to update game. Please retry.'},{status:400});}}
