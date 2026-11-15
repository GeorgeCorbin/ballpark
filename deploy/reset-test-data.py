"""Explicitly authorized prelaunch reset of Ballpark test data only.
Preserves database roles, migrations, Umami login, and Cloudflare configuration.
"""
import os,pathlib,subprocess,time,urllib.request
if os.geteuid()!=0:raise SystemExit('Requires root')
root=pathlib.Path('/srv/ballpark')
pm2=['sudo','-u','ballpark','env','HOME=/var/lib/ballpark','PM2_HOME=/var/lib/ballpark/.pm2','/usr/local/bin/pm2']
def run(args,**kwargs):return subprocess.run(args,check=True,**kwargs)
# Serialize with deployment, and quiesce the app/sync before changing tables.
run(['systemctl','stop','ballpark-analytics-sync.timer','ballpark-analytics-sync.service'])
run([*pm2,'stop','ballpark'])
try:
    script=r'''process.loadEnvFile('/srv/ballpark/.env');
const {PrismaClient}=require('/srv/ballpark/node_modules/@prisma/client');
const url=new URL(process.env.DATABASE_URL);
if(url.hostname!=='127.0.0.1'||url.pathname!=='/ballpark')throw Error('Unexpected database: refusing reset');
const db=new PrismaClient();
(async()=>{try{
await db.$transaction(async tx=>{
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(987654)`;
 await tx.$executeRawUnsafe('TRUNCATE TABLE "AnalyticsVisit", "Event", "RateLimit", "Round", "Game", "Slot", "Challenge", "Question", "Player"');
});
console.log('Cleared Ballpark test content, challenges, games, identities, events and rate limits; preserved migrations and roles.');
}finally{await db.$disconnect();}})().catch(()=>{console.error('Ballpark reset failed');process.exitCode=1;});'''
    run(['sudo','-u','ballpark','/usr/local/bin/node','-e',script],cwd=root)
    run(['sudo','-u','ballpark','env','HOME=/var/lib/ballpark','npm','run','db:seed'],cwd=root)
    check=r'''process.loadEnvFile('/srv/ballpark/.env');const{PrismaClient}=require('/srv/ballpark/node_modules/@prisma/client');const db=new PrismaClient();(async()=>{try{const c=await db.challenge.findMany({include:{slots:true}});if(c.length!==1||c[0].number!==50||c[0].slots.length!==5)throw Error('Fresh challenge must be #50 with five questions');if(await db.player.count()!==0||await db.game.count()!==0)throw Error('Expected empty player history');console.log('Verified fresh challenge #50, five questions, zero players and games.');}finally{await db.$disconnect();}})().catch(()=>{console.error('Reset verification failed');process.exitCode=1;});'''
    run(['sudo','-u','ballpark','/usr/local/bin/node','-e',check],cwd=root)
    # Reconciliation removes the old test projection, leaving admin and website intact.
    run(['/opt/ballpark-analytics/venv/bin/python','/opt/ballpark-analytics/sync.py'])
finally:
    run([*pm2,'restart','ballpark'])
    run(['systemctl','start','ballpark-analytics-sync.timer'])

for attempt in range(30):
    try:
        with urllib.request.urlopen('http://127.0.0.1:3001/api/health',timeout=2) as response:
            if response.status==200:break
    except Exception:time.sleep(0.5)
else:raise RuntimeError('Game did not return healthy after restart')
