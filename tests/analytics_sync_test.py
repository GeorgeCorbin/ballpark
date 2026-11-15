import datetime as dt, importlib.util, pathlib, unittest
from zoneinfo import ZoneInfo
spec=importlib.util.spec_from_file_location('sync',pathlib.Path(__file__).parents[1]/'scripts/analytics/sync.py');sync=importlib.util.module_from_spec(spec);spec.loader.exec_module(sync)
class ProjectionTests(unittest.TestCase):
 def test_identifiers_are_keyed_stable_and_day_specific(self):
  self.assertEqual(sync.identity('secret','a'),sync.identity('secret','a'))
  self.assertNotEqual(sync.identity('secret','a'),sync.identity('other','a'))
  self.assertNotIn('player-raw',sync.identity('secret','player-raw'))
 def test_allowlist_and_daily_return_and_share_events(self):
  now=dt.datetime(2026,11,15,9,tzinfo=dt.timezone.utc)
  v=dict(playerId='private-player',date='2026-11-15',source='scorecard',returning=True,shareReferral=True,createdAt=now)
  events=[dict(id='a',playerId='private-player',name='game_started',createdAt=now,data={'email':'secret@example.com','guess':'100','position':0,'reference':True,'score':85,'remaining':1000}),dict(id='bad',playerId='private-player',name='unapproved',createdAt=now,data={})]
  rows=sync.project(events,[v],[],'key',now,ZoneInfo('America/Los_Angeles'))
  self.assertEqual([r['name'] for r in rows],['visit','returning_player','share_link_referral','game_started'])
  self.assertEqual(len({r['session'] for r in rows}),1)
  self.assertEqual(rows[-1]['data'],{'round':1,'score':85,'remaining':1000,'reference':'yes','source':'scorecard'})
  self.assertNotIn('secret@example.com',str(rows));self.assertNotIn('private-player',str(rows));self.assertNotIn('guess',str(rows))
  self.assertEqual(rows,sync.project(events,[v],[],'key',now,ZoneInfo('America/Los_Angeles')))
 def test_abandonment_waits_for_pacific_midnight_and_distinguishes_reveal(self):
  game=dict(id='g',playerId='p',date='2026-11-14',position=2,submittedAt=None,question='How tall is a baseball bat?',questionId='q1',number=42)
  before=dt.datetime(2026,11,15,7,59,tzinfo=dt.timezone.utc)
  self.assertEqual(sync.project([],[],[game],'k',before,ZoneInfo('America/Los_Angeles')),[])
  after=dt.datetime(2026,11,15,8,tzinfo=dt.timezone.utc)
  r=sync.project([],[],[game],'k',after,ZoneInfo('America/Los_Angeles'))[0]
  self.assertEqual(r['data']['stage'],'answering');self.assertEqual(r['data']['round'],3);self.assertEqual(r['data']['question'],'How tall is a baseball bat?');self.assertEqual(r['data']['challenge_date'],'2026-11-14');self.assertEqual(r['data']['challenge_number'],42)
  game['submittedAt']=before
  self.assertEqual(sync.project([],[],[game],'k',after,ZoneInfo('America/Los_Angeles'))[0]['data']['stage'],'after_reveal')
 def test_unknown_source_and_data_are_not_exported(self):
  now=dt.datetime.now(dt.timezone.utc)
  e=dict(id='e',playerId='p',createdAt=now,name='question_completed',data={'score':float('inf'),'position':False,'remaining':-1,'reference':'unsafe'})
  v=dict(playerId='p',date=now.date().isoformat(),source='email@example.com',returning=False,shareReferral=False,createdAt=now)
  rows=sync.project([e],[v],[],'k',now,ZoneInfo('UTC'))
  self.assertEqual(rows[-1]['data'],{'source':'other'})

# Real PostgreSQL reconciliation in a disposable database, never the game DB.
import os
from psycopg import sql
from urllib.parse import urlsplit,urlunsplit
@unittest.skipUnless(os.environ.get('ANALYTICS_TEST_DATABASE_URL'),'Requires isolated PostgreSQL test connection')
class SyncDatabaseTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.base=os.environ['ANALYTICS_TEST_DATABASE_URL'];cls.name='bp_analytics_test_'+sync.uuid.uuid4().hex
  with sync.psycopg.connect(cls.base,autocommit=True) as db:db.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(cls.name)))
  u=urlsplit(cls.base);cls.url=urlunsplit(u._replace(path='/'+cls.name));cls.now=dt.datetime(2026,11,15,9,tzinfo=dt.timezone.utc)
  cls.c={'game_database_url':cls.url,'umami_database_url':cls.url,'website_id':str(sync.uuid.uuid4()),'hash_secret':'test-only','started_at':'2026-11-01T00:00:00+00:00','time_zone':'America/Los_Angeles'}
  with sync.psycopg.connect(cls.url) as db:
   db.execute('''CREATE TABLE "Player"(id text primary key,"analyticsExcluded" boolean not null default false);
CREATE TABLE "Event"(id text primary key,"playerId" text,"createdAt" timestamp,"name" text,data jsonb);
CREATE TABLE "AnalyticsVisit"("playerId" text,date text,source text,"returning" boolean,"shareReferral" boolean,"createdAt" timestamp);
CREATE TABLE "Challenge"(id text,date text,number integer);
CREATE TABLE "Question"(id text,text text);
CREATE TABLE "Slot"("challengeId" text,position integer,"questionId" text);
CREATE TABLE "Game"(id text,"playerId" text,"challengeId" text,"startedAt" timestamp,"completedAt" timestamp);
CREATE TABLE "Round"("gameId" text,position integer,"submittedAt" timestamp);
CREATE TABLE session(session_id uuid primary key,website_id uuid,created_at timestamptz);
CREATE TABLE website_event(event_id uuid primary key,website_id uuid,session_id uuid,visit_id uuid,created_at timestamptz,url_path text,hostname text,event_type integer,event_name text,utm_source text,referrer_domain text,page_title text);
CREATE TABLE event_data(event_data_id uuid primary key,website_id uuid,website_event_id uuid,data_key text,string_value text,number_value numeric,data_type integer,created_at timestamptz);''')
 @classmethod
 def tearDownClass(cls):
  with sync.psycopg.connect(cls.base,autocommit=True) as db:db.execute(sql.SQL('DROP DATABASE {}').format(sql.Identifier(cls.name)))
 def test_retries_exclusion_and_closed_rounds(self):
  with sync.psycopg.connect(self.url) as db:
   db.execute('INSERT INTO "Player" VALUES(%s,false),(%s,true)',('human','bot'))
   for player in ['human','bot']:
    db.execute('INSERT INTO "Event" VALUES(%s,%s,%s,%s,%s)',(player,player,self.now,'game_started','{}'))
    db.execute('INSERT INTO "AnalyticsVisit" VALUES(%s,%s,%s,false,false,%s)',(player,'2026-11-15','google',self.now))
   db.execute('INSERT INTO "Challenge" VALUES(%s,%s,42),(%s,%s,43)',('closed','2026-11-14','open','2026-11-15'))
   db.execute('INSERT INTO "Game" VALUES(%s,%s,%s,%s,NULL),(%s,%s,%s,%s,NULL)',('g1','human','closed',self.now,'g2','human','open',self.now))
   db.execute('INSERT INTO "Question" VALUES(%s,%s)',('q1','How tall is a baseball bat?'))
   db.execute('INSERT INTO "Slot" VALUES(%s,2,%s),(%s,0,%s)',('closed','q1','open','q1'))
   db.execute('INSERT INTO "Round" VALUES(%s,2,NULL),(%s,0,NULL)',('g1','g2'))
  first=sync.sync(self.c,self.now);second=sync.sync(self.c,self.now)
  self.assertEqual(first,second);self.assertEqual(first['events'],3)
  with sync.psycopg.connect(self.url) as db:
   self.assertEqual(db.execute("SELECT string_value FROM event_data WHERE data_key='question'").fetchone()[0],'How tall is a baseball bat?')
   self.assertEqual(db.execute("SELECT number_value FROM event_data WHERE data_key='challenge_number'").fetchone()[0],42)
  with sync.psycopg.connect(self.url) as db:
   self.assertEqual(db.execute("SELECT count(*) FROM website_event WHERE event_name='round_abandoned'").fetchone()[0],1)
   self.assertEqual(db.execute('SELECT count(*) FROM event_data WHERE string_value=%s',('google',)).fetchone()[0],2)
   db.execute('UPDATE "Player" SET "analyticsExcluded"=true WHERE id=%s',('human',))
  self.assertEqual(sync.sync(self.c,self.now)['events'],0)
  with sync.psycopg.connect(self.url) as db:
   for table in ['session','website_event','event_data']:self.assertEqual(db.execute(sql.SQL('SELECT count(*) FROM {}').format(sql.Identifier(table))).fetchone()[0],0)

if __name__=='__main__':unittest.main()
