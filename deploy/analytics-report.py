"""Aggregate-only production analytics report. All database queries are read-only."""
import json,datetime,pathlib
import psycopg
from psycopg.rows import dict_row
c=json.load(open('/etc/ballpark-analytics/sync.json'))
with psycopg.connect(c['game_database_url'],row_factory=dict_row,options='-c default_transaction_read_only=on -c statement_timeout=15000') as db:
 cutoff=max(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(days=90),datetime.datetime.fromisoformat(c['started_at']))
 queries={
 'visits':('SELECT count(*) visits,count(DISTINCT v."playerId") browsers,count(*) FILTER(WHERE v."returning") returning_visits,min(v."createdAt") first,max(v."createdAt") last FROM "AnalyticsVisit" v JOIN "Player" p ON p.id=v."playerId" WHERE NOT p."analyticsExcluded" AND v."createdAt">=%s',(cutoff,)),
 'sources':('SELECT source,count(*) visits FROM "AnalyticsVisit" v JOIN "Player" p ON p.id=v."playerId" WHERE NOT p."analyticsExcluded" AND v."createdAt">=%s GROUP BY source ORDER BY visits DESC',(cutoff,)),
 'games':('SELECT c.date,count(*) starts,count(*) FILTER(WHERE g."completedAt" IS NOT NULL) completions,round(avg(g.total) FILTER(WHERE g."completedAt" IS NOT NULL),1) avg_score FROM "Game" g JOIN "Player" p ON p.id=g."playerId" JOIN "Challenge" c ON c.id=g."challengeId" WHERE NOT p."analyticsExcluded" AND g."startedAt">=%s GROUP BY c.date ORDER BY c.date',(cutoff,)),
 'rounds':('SELECT r.position+1 round,count(*) started,count(*) FILTER(WHERE r."submittedAt" IS NOT NULL) submitted,count(*) FILTER(WHERE r."referenceUsed") references_used FROM "Round" r JOIN "Game" g ON g.id=r."gameId" JOIN "Player" p ON p.id=g."playerId" WHERE NOT p."analyticsExcluded" AND g."startedAt">=%s GROUP BY r.position ORDER BY r.position',(cutoff,)),
 'events':('SELECT e.name,count(*) count FROM "Event" e JOIN "Player" p ON p.id=e."playerId" WHERE NOT p."analyticsExcluded" AND e."createdAt">=%s GROUP BY e.name',(cutoff,)),
 'dropoffs':('SELECT q.text,count(*) count FROM "Game" g JOIN "Player" p ON p.id=g."playerId" JOIN "Challenge" c ON c.id=g."challengeId" JOIN LATERAL(SELECT position FROM "Round" WHERE "gameId"=g.id ORDER BY position DESC LIMIT 1) r ON true JOIN "Slot" s ON s."challengeId"=c.id AND s.position=r.position JOIN "Question" q ON q.id=s."questionId" WHERE NOT p."analyticsExcluded" AND g."completedAt" IS NULL AND g."startedAt">=%s AND c.date < (now() AT TIME ZONE \'America/Los_Angeles\')::date::text GROUP BY q.text ORDER BY count DESC LIMIT 5',(cutoff,))}
 out={'as_of':datetime.datetime.now(datetime.timezone.utc).isoformat(),'cutoff':str(cutoff),'today_pacific':datetime.datetime.now(__import__('zoneinfo').ZoneInfo('America/Los_Angeles')).date().isoformat()}
 for key,(sql,args) in queries.items():out[key]=db.execute(sql,args).fetchall()
 print(json.dumps(out,default=str))
