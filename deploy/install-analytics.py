"""Dedicated analytics resources only; no changes to existing Nginx/app listeners."""
import json,os,pathlib,shutil,subprocess,time,urllib.request
if os.geteuid()!=0:raise SystemExit('Requires root')
config_path=pathlib.Path('/tmp/ballpark-analytics-runtime.json');c=json.loads(config_path.read_text())
def run(args,**kw):return subprocess.run(args,check=True,**kw)
def sql(statement,database='postgres'):
    return subprocess.check_output(['sudo','-u','postgres','psql','-At','-v','ON_ERROR_STOP=1','-d',database],input=statement.encode()).decode().strip()
def private(path,text):
    fd=os.open(path,os.O_CREAT|os.O_TRUNC|os.O_WRONLY,0o600)
    with os.fdopen(fd,'w') as f:f.write(text)
run(['apt-get','update','-qq'])
run(['apt-get','install','-y','--no-install-recommends','docker.io','python3-venv'])
run(['systemctl','enable','--now','docker'])
root=pathlib.Path('/opt/ballpark-analytics');root.mkdir(exist_ok=True)
etc=pathlib.Path('/etc/ballpark-analytics');etc.mkdir(mode=0o700,exist_ok=True)
state=pathlib.Path('/var/lib/ballpark-analytics');state.mkdir(mode=0o700,exist_ok=True)
if not sql("SELECT 1 FROM pg_roles WHERE rolname='ballpark_umami'"):
    sql("CREATE ROLE ballpark_umami LOGIN PASSWORD '"+c['BALLPARK_UMAMI_DB_PASSWORD']+"'")
if not sql("SELECT 1 FROM pg_database WHERE datname='ballpark_umami'"):run(['sudo','-u','postgres','createdb','--owner=ballpark_umami','ballpark_umami'])
url='postgresql://ballpark_umami:'+c['BALLPARK_UMAMI_DB_PASSWORD']+'@127.0.0.1:5432/ballpark_umami'
private(etc/'umami.env','\n'.join(['DATABASE_URL='+url,'APP_SECRET='+c['BALLPARK_UMAMI_APP_SECRET'],'TWO_FACTOR_ENCRYPTION_KEY='+c['BALLPARK_UMAMI_2FA_KEY'],'PORT=3002','NODE_OPTIONS=--max-old-space-size=320','DISABLE_TELEMETRY=1','DISABLE_UPDATES=1','NEXT_TELEMETRY_DISABLED=1'])+'\n')
image='ghcr.io/umami-software/umami:3.5.0@sha256:b64f40400d77bcadd39cf5c62a1e368c99524ca442024f96e1133355a19a5dbc'
if '127.0.0.1:3002' in subprocess.check_output(['ss','-ltn']).decode() and subprocess.run(['docker','inspect','ballpark-umami'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode!=0:
    raise RuntimeError('Port 3002 already belongs to another service; refusing replacement')
run(['docker','pull',image])
# Recreate only our named container. No unbounded builds on the small instance.
subprocess.run(['docker','rm','-f','ballpark-umami'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
run(['docker','run','-d','--name','ballpark-umami','--restart','unless-stopped','--network','host','--memory','512m','--memory-swap','768m','--cpus','0.75','--log-opt','max-size=10m','--log-opt','max-file=2','--env-file',str(etc/'umami.env'),image,'sh','-c','export PATH="$PWD/node_modules/.bin:$PATH"; node scripts/check-db.js && node scripts/update-tracker.js && exec env HOSTNAME=127.0.0.1 node server.js'])
for attempt in range(90):
    try:
        if urllib.request.urlopen('http://127.0.0.1:3002/api/heartbeat',timeout=3).status==200:break
    except Exception:time.sleep(2)
else:raise RuntimeError('Umami did not become healthy; tunnel not started')
run(['python3','-m','venv',str(root/'venv')])
run([str(root/'venv/bin/pip'),'install','psycopg[binary]==3.3.9','bcrypt==5.0.0'])
# Update only the seeded admin and dedicated website; never show the default password.
setup='''import sys,json,bcrypt,psycopg
c=json.load(sys.stdin)
with psycopg.connect(c['url']) as db:
 user=db.execute('SELECT user_id FROM "user" WHERE username=%s',('admin',)).fetchone()
 if not user:raise RuntimeError('Expected seeded admin missing')
 db.execute('UPDATE "user" SET password=%s WHERE user_id=%s',(bcrypt.hashpw(c['password'].encode(),bcrypt.gensalt()).decode(),user[0]))
 db.execute('INSERT INTO website(website_id,name,domain,user_id,created_by) VALUES(%s,%s,%s,%s,%s) ON CONFLICT(website_id) DO NOTHING',(c['site'],'Ballpark It · server-confirmed','ballparkit.xyz',user[0],user[0]))
'''
run([str(root/'venv/bin/python'),'-c',setup],input=json.dumps({'url':url,'password':c['BALLPARK_UMAMI_ADMIN_PASSWORD'],'site':c['BALLPARK_UMAMI_WEBSITE_ID']}).encode())
# Prove the seeded password was replaced before any public tunnel is started.
request=urllib.request.Request('http://127.0.0.1:3002/api/auth/login',data=json.dumps({'username':'admin','password':c['BALLPARK_UMAMI_ADMIN_PASSWORD']}).encode(),headers={'Content-Type':'application/json'})
with urllib.request.urlopen(request,timeout=10) as response:
    if response.status!=200:raise RuntimeError('Umami admin verification failed')
shutil.copyfile('/tmp/ballpark-analytics-sync.py',root/'sync.py.new')
os.replace(root/'sync.py.new',root/'sync.py')
private(etc/'sync.json',json.dumps({'game_database_url':c['DATABASE_URL'],'umami_database_url':url,'website_id':c['BALLPARK_UMAMI_WEBSITE_ID'],'hash_secret':c['BALLPARK_ANALYTICS_HASH_SECRET'],'started_at':c['BALLPARK_ANALYTICS_STARTED_AT'],'time_zone':c['RESET_TIME_ZONE']}))
pathlib.Path('/etc/systemd/system/ballpark-analytics-sync.service').write_text('''[Unit]
Description=Project sanitized server-confirmed Ballpark events into Umami
After=postgresql.service docker.service
[Service]
Type=oneshot
ExecStart=/opt/ballpark-analytics/venv/bin/python /opt/ballpark-analytics/sync.py
MemoryMax=192M
CPUQuota=30%
TimeoutStartSec=55
Nice=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/ballpark-analytics
''')
pathlib.Path('/etc/systemd/system/ballpark-analytics-sync.timer').write_text('''[Unit]
Description=Refresh private Ballpark analytics each minute
[Timer]
OnBootSec=90
OnUnitActiveSec=60
[Install]
WantedBy=timers.target
''')
private(etc/'tunnel-token',c['BALLPARK_ANALYTICS_TUNNEL_TOKEN'])
run(['docker','pull','cloudflare/cloudflared:2026.11.0'])
subprocess.run(['docker','rm','-f','ballpark-analytics-tunnel'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
run(['docker','run','-d','--name','ballpark-analytics-tunnel','--restart','unless-stopped','--network','host','--memory','128m','--cpus','0.25','--user','0','--log-opt','max-size=10m','--log-opt','max-file=2','-v',str(etc/'tunnel-token')+':/run/tunnel-token:ro','cloudflare/cloudflared:2026.11.0','tunnel','--no-autoupdate','run','--token-file','/run/tunnel-token'])
run(['systemctl','daemon-reload'])
run(['systemctl','enable','ballpark-analytics-sync.timer'])
# App deployment starts the timer after migrating the source database.
listeners=subprocess.check_output(['ss','-ltn']).decode()
if '0.0.0.0:3002' in listeners or '[::]:3002' in listeners:raise RuntimeError('Unexpected public Umami listener')
if '127.0.0.1:3002' not in listeners:raise RuntimeError('Loopback Umami listener missing')
config_path.unlink();pathlib.Path('/tmp/ballpark-analytics-sync.py').unlink()
print('Umami 3.5.0 healthy on loopback, password rotated, private tunnel connector started. Sync timer prepared.')
