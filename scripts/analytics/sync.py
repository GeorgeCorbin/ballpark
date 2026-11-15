"""Idempotent, private projection into the pinned Umami 3.5 schema.
No visitor data is sent over HTTP. Reconcile only our dedicated website.
"""
import datetime as dt, hashlib, hmac, json, os, uuid
from zoneinfo import ZoneInfo
import psycopg
from psycopg.rows import dict_row
UTC=dt.timezone.utc
NAMES={'game_started','question_started','reference_used','guess_submitted','question_timed_out','question_completed','game_completed','result_shared'}
SOURCES={'direct','scorecard','google','bing','duckduckgo','reddit','facebook','instagram','tiktok','youtube','x','newsletter','other'}

def identity(secret, value):
    return str(uuid.UUID(bytes=hmac.new(secret.encode(),value.encode(),hashlib.sha256).digest()[:16],version=4))

def project(events,visits,games,secret,now,zone):
    result=[]
    source_by_day={(v['playerId'],v['date']):v['source'] for v in visits}
    def emit(key,player,when,name,data,source=None):
        when=when.replace(tzinfo=UTC) if when.tzinfo is None else when
        day=when.astimezone(zone).date().isoformat()
        sid=identity(secret,'session:'+player+':'+day)
        source=source or source_by_day.get((player,day),'direct')
        source=source if source in SOURCES else 'other'
        result.append(dict(id=identity(secret,'event:'+key),session=sid,created=when,name=name,data={**data,'source':source},source=source))
    for v in visits:
        key=v['playerId']+':'+v['date']
        emit('visit:'+key,v['playerId'],v['createdAt'],'visit',{},v['source'])
        if v['returning']:emit('return:'+key,v['playerId'],v['createdAt'],'returning_player',{},v['source'])
        if v['shareReferral']:emit('referral:'+key,v['playerId'],v['createdAt'],'share_link_referral',{},'scorecard')
    for e in events:
        if e['name'] not in NAMES:continue
        data=e['data'] or {}; safe={}
        for key in ['position','score','remaining']:
            value=data.get(key)
            if isinstance(value,(int,float)) and not isinstance(value,bool) and 0<=value<=35000:safe['round' if key=='position' else key]=value+1 if key=='position' else value
        if isinstance(data.get('reference'),bool):safe['reference']='yes' if data['reference'] else 'no'
        emit(e['id'],e['playerId'],e['createdAt'],e['name'],safe)
    for g in games:
        closed=dt.datetime.combine(dt.date.fromisoformat(g['date'])+dt.timedelta(days=1),dt.time.min,tzinfo=zone)
        if closed>now:continue
        emit('abandon:'+g['id'],g['playerId'],closed,'round_abandoned',{'round':g['position']+1,'stage':'after_reveal' if g['submittedAt'] else 'answering','question':g['question'][:500],'question_id':g['questionId'],'challenge_date':g['date'],'challenge_number':g['number']},source_by_day.get((g['playerId'],g['date']),'direct'))
    return result

def sync(config, now=None):
    now=now or dt.datetime.now(UTC); cutoff=max(now-dt.timedelta(days=90),dt.datetime.fromisoformat(config['started_at']))
    with psycopg.connect(config['game_database_url'],row_factory=dict_row,options='-c statement_timeout=15000') as game:
        events=game.execute('SELECT e.* FROM "Event" e JOIN "Player" p ON p.id=e."playerId" WHERE NOT p."analyticsExcluded" AND e."createdAt">=%s LIMIT 200001',(cutoff,)).fetchall()
        visits=game.execute('SELECT v.* FROM "AnalyticsVisit" v JOIN "Player" p ON p.id=v."playerId" WHERE NOT p."analyticsExcluded" AND v."createdAt">=%s LIMIT 200001',(cutoff,)).fetchall()
        games=game.execute('''SELECT g.id,g."playerId",c.date,c.number,r.position,r."submittedAt",q.id AS "questionId",q.text AS question FROM "Game" g JOIN "Player" p ON p.id=g."playerId" JOIN "Challenge" c ON c.id=g."challengeId" JOIN LATERAL (SELECT position,"submittedAt" FROM "Round" WHERE "gameId"=g.id ORDER BY position DESC LIMIT 1) r ON true JOIN "Slot" s ON s."challengeId"=c.id AND s.position=r.position JOIN "Question" q ON q.id=s."questionId" WHERE NOT p."analyticsExcluded" AND g."completedAt" IS NULL AND g."startedAt">=%s AND c.date<%s LIMIT 200001''',(cutoff,now.astimezone(ZoneInfo(config['time_zone'])).date().isoformat())).fetchall()
    if any(len(rows)>200000 for rows in [events,visits,games]):raise RuntimeError('Analytics capacity threshold reached; no rows changed')
    rows=project(events,visits,games,config['hash_secret'],now,ZoneInfo(config['time_zone']))
    site=config['website_id'];ids=[r['id'] for r in rows];sessions=list({r['session'] for r in rows})
    with psycopg.connect(config['umami_database_url'],options='-c statement_timeout=15000') as sink:
        if not sink.execute('SELECT pg_try_advisory_xact_lock(79531842)').fetchone()[0]:return
        for row in rows:
            sink.execute('INSERT INTO session(session_id,website_id,created_at) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING',(row['session'],site,row['created']))
            sink.execute('''INSERT INTO website_event(event_id,website_id,session_id,visit_id,created_at,url_path,hostname,event_type,event_name,utm_source,referrer_domain,page_title) VALUES(%s,%s,%s,%s,%s,'/','ballparkit.xyz',%s,%s,%s,%s,'Ballpark It') ON CONFLICT(event_id) DO NOTHING''',(row['id'],site,row['session'],row['session'],row['created'],1 if row['name']=='visit' else 2,None if row['name']=='visit' else row['name'],row['source'],None if row['source']=='direct' else row['source']))
            for key,value in row['data'].items():
                number=isinstance(value,(int,float));sink.execute('''INSERT INTO event_data(event_data_id,website_id,website_event_id,data_key,string_value,number_value,data_type,created_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING''',(identity(config['hash_secret'],row['id']+':'+key),site,row['id'],key,None if number else str(value),value if number else None,2 if number else 1,row['created']))
        # Also removes records for identities that subsequently opted out or became excluded.
        sink.execute('DELETE FROM event_data WHERE website_id=%s AND NOT (website_event_id=ANY(%s::uuid[]))',(site,ids))
        sink.execute('DELETE FROM website_event WHERE website_id=%s AND NOT (event_id=ANY(%s::uuid[]))',(site,ids))
        sink.execute('DELETE FROM session WHERE website_id=%s AND NOT (session_id=ANY(%s::uuid[]))',(site,sessions))
        actual=sink.execute('SELECT count(*) FROM website_event WHERE website_id=%s',(site,)).fetchone()[0]
        if actual!=len(ids):raise RuntimeError('Analytics reconciliation failed')
    return {'events':len(ids),'browser_days':len(sessions),'synced_at':now.isoformat()}

if __name__=='__main__':
    try:
        config=json.load(open('/etc/ballpark-analytics/sync.json'))
        status=sync(config)
        if status:
            with open('/var/lib/ballpark-analytics/status.json','w') as f:json.dump(status,f)
            print(json.dumps(status))
    except Exception as error:
        # Database errors can contain SQL/credentials. Do not put them in journald.
        print('Analytics sync failed: '+type(error).__name__);raise SystemExit(1)
