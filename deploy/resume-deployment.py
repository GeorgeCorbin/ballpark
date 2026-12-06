"""Resume this deployment from a trusted computer with direct SSH connectivity.
Requires DOPPLER_TOKEN; fetches all other credentials from ballpark/prd.
"""
import base64,hashlib,http.cookiejar,io,json,os,pathlib,re,secrets,shlex,shutil,subprocess,sys,tempfile,urllib.request,socket
from datetime import datetime, timedelta, time, timezone
from zoneinfo import ZoneInfo
import boto3,paramiko
ROOT=pathlib.Path(__file__).resolve().parents[1]
ROLE='arn:aws:iam::793545131910:role/AIAgentExecutionRole'
REPO='https://github.com/GeorgeCorbin/ballpark.git'
DOPPLER='https://api.doppler.com/v3/configs/config/secrets'

def doppler(method='GET',updates=None):
    token=os.environ.get('DOPPLER_TOKEN')
    if not token:raise SystemExit('Set DOPPLER_TOKEN securely before running; never pass it as an argument.')
    url=DOPPLER+'/download?project=ballpark&config=prd&format=json' if method=='GET' else DOPPLER
    body=None if method=='GET' else json.dumps({'project':'ballpark','config':'prd','secrets':updates}).encode()
    req=urllib.request.Request(url,method=method,data=body,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=30) as r:return json.load(r)

def command(ssh,cmd,input_text=None):
    stdin,out,err=ssh.exec_command(cmd)
    if input_text is not None:stdin.write(input_text)
    stdin.channel.shutdown_write()
    # Merge installer output into stdout at the call site, stream to preserve progress.
    for line in out:print(line,end='',flush=True)
    error=err.read().decode()
    status=out.channel.recv_exit_status()
    if error:print(error,file=sys.stderr,end='')
    if status:raise RuntimeError('Remote step failed with exit code '+str(status))

def verify_public_game(ssh,ip,test_secret=""):
    origin='https://'+ip
    jar=http.cookiejar.CookieJar()
    client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    def action(name,position=None,guess=None):
        body={'action':name}
        if position is not None:body['position']=position
        if guess is not None:body['guess']=guess
        request=urllib.request.Request(origin+'/api/game',data=json.dumps(body).encode(),headers={'Content-Type':'application/json','Origin':origin,'X-Ballpark-Test':test_secret},method='POST')
        with client.open(request,timeout=30) as response:return json.load(response)
    try:
        with client.open(origin+'/api/health',timeout=30) as response:
            if json.load(response).get('status')!='ok':raise RuntimeError('Public HTTPS health failed')
        with client.open(origin,timeout=30) as response:
            if b'Ballpark' not in response.read():raise RuntimeError('Public homepage did not render')
        state=action('start')
        zone=ZoneInfo(state['resetTimeZone'])
        local_now=datetime.fromisoformat(state['serverNow'].replace('Z','+00:00')).astimezone(zone)
        midnight=datetime.combine(local_now.date()+timedelta(days=1),time.min,tzinfo=zone).astimezone(timezone.utc)
        if state['date']!=local_now.date().isoformat() or datetime.fromisoformat(state['nextReset'].replace('Z','+00:00'))!=midnight:
            raise RuntimeError('Public challenge date or reset does not match its shared time zone')
        print('Verified shared midnight calendar and next reset: '+state['resetTimeZone'],flush=True)
        if not state.get('available'):
            print('::warning::HTTPS and homepage are healthy; no reviewed challenge is scheduled today, so the full-game smoke test was skipped.',flush=True)
            return
        if not state.get('game'):raise RuntimeError('Available challenge did not create an official game')
        first=state['game']['rounds'][0]
        initial_seconds=(datetime.fromisoformat(first['deadline'].replace('Z','+00:00'))-datetime.fromisoformat(state['serverNow'].replace('Z','+00:00'))).total_seconds()
        print('Verified initial question timer: '+str(initial_seconds)+' seconds',flush=True)
        if first.get('answer') is not None:raise RuntimeError('An active round exposed its answer')
        if action('load')['game']['rounds'][0]['deadline']!=first['deadline']:raise RuntimeError('Reload changed the active deadline')
        hinted=action('reference',0)['game']['rounds'][0]
        repeated=action('reference',0)['game']['rounds'][0]
        if not hinted['referenceUsed'] or hinted['deadline']!=repeated['deadline']:raise RuntimeError('Reference use was not idempotent')
        for position in range(5):
            if position:action('next',position-1)
            state=action('submit',position,'100')
            if not state['game']['rounds'][-1].get('submittedAt'):raise RuntimeError('Guess did not produce a reveal')
        result=state['game']
        if not result['completed'] or len(result['rounds'])!=5 or not 0<=result['total']<=500:raise RuntimeError('Daily completion failed')
        if action('load')['game']['total']!=result['total']:raise RuntimeError('Completed score was not persistent')
        print('Verified public HTTPS, homepage, persistent cookies/deadlines, one-time references, answer protection, all five rounds, and final score.',flush=True)
    finally:
        player=next((c.value for c in jar if c.name=='bp_player'),None)
        if player and re.fullmatch(r'[0-9a-f-]{36}',player):
            cleanup="""process.loadEnvFile('/srv/ballpark/.env');const{PrismaClient}=require('/srv/ballpark/node_modules/@prisma/client');let input='';process.stdin.on('data',c=>input+=c);process.stdin.on('end',async()=>{const{id}=JSON.parse(input);if(!/^[0-9a-f-]{36}$/.test(id))throw Error('Invalid test identity');const db=new PrismaClient();try{await db.$transaction(async tx=>{const games=await tx.game.findMany({where:{playerId:id},select:{id:true}});await tx.round.deleteMany({where:{gameId:{in:games.map(g=>g.id)}}});await tx.game.deleteMany({where:{playerId:id}});await tx.event.deleteMany({where:{playerId:id}});await tx.player.deleteMany({where:{id}});await tx.rateLimit.deleteMany({where:{key:'game:'+id}});});console.log('Removed only the live smoke-test identity and its records.');}finally{await db.$disconnect();}});"""
            command(ssh,'sudo -u ballpark /usr/bin/env -C /srv/ballpark /usr/local/bin/node -e '+shlex.quote(cleanup)+' 2>&1',json.dumps({'id':player}))

def main():
    data=doppler();region=data['AWS_REGION']
    # Baseline credentials are used only for AssumeRole, never for Lightsail.
    sts=boto3.client('sts',region_name=region,aws_access_key_id=data['AWS_ACCESS_KEY_ID'],aws_secret_access_key=data['AWS_SECRET_ACCESS_KEY'],aws_session_token=data.get('AWS_SESSION_TOKEN'))
    c=sts.assume_role(RoleArn=ROLE,RoleSessionName='BallparkDeployment',DurationSeconds=3600)['Credentials']
    session=boto3.Session(aws_access_key_id=c['AccessKeyId'],aws_secret_access_key=c['SecretAccessKey'],aws_session_token=c['SessionToken'],region_name=region)
    identity=session.client('sts').get_caller_identity()
    if not identity['Arn'].startswith('arn:aws:sts::793545131910:assumed-role/AIAgentExecutionRole/'):
        raise RuntimeError('Unexpected execution identity')
    print('Verified sandbox execution role.')
    ls=session.client('lightsail')
    access=ls.get_instance_access_details(instanceName='ballpark-prod',protocol='ssh')['accessDetails']
    ip=ls.get_instance(instanceName='ballpark-prod')['instance']['publicIpAddress']
    try:
        domain_ready=all(ip in socket.gethostbyname_ex(host)[2] for host in ['ballparkit.xyz','www.ballparkit.xyz'])
    except socket.gaierror:domain_ready=False
    target_host='ballparkit.xyz' if domain_ready else ip
    if not domain_ready:print('::warning::Domain DNS is not delegated yet. Keeping the working HTTPS IP origin; rerun deployment after propagation.',flush=True)
    ssh=paramiko.SSHClient()
    for host in access['hostKeys']:
        parts=host['publicKey'].split()
        kind,encoded=(parts[0],parts[1]) if len(parts)>1 else (host['algorithm'],host['publicKey'])
        key=paramiko.PKey.from_type_string(kind,base64.b64decode(encoded))
        ssh.get_host_keys().add(ip,key.get_name(),key)
    private=paramiko.RSAKey.from_private_key(io.StringIO(data['BALLPARK_SSH_PRIVATE_KEY']))
    ssh.connect(ip,username=access['username'],pkey=private,allow_agent=False,look_for_keys=False,timeout=15)
    ssh.get_transport().set_keepalive(20)
    recovery_ready=False
    try:
        print('SSH connected with AWS-verified host keys.',flush=True)
        if os.environ.get('BALLPARK_OPERATION')=='rollback':
            command(ssh,'sudo flock -w 30 /var/lock/ballpark-deploy.lock python3 /opt/ballpark-recovery/recovery.py rollback 2>&1')
            verify_public_game(ssh,target_host,data.get('ANALYTICS_TEST_SECRET',''))
            return
        if os.environ.get('BALLPARK_OPERATION')=='reset-test-data':
            if os.environ.get('BALLPARK_RESET_CONFIRMATION')!='RESET-BALLPARK-TEST-DATA':
                raise RuntimeError('Explicit reset confirmation is required')
            sftp=ssh.open_sftp()
            sftp.put(str(ROOT/'deploy/reset-test-data.py'),'/tmp/ballpark-reset-test-data.py')
            sftp.close()
            command(ssh,'sudo flock -w 30 /var/lock/ballpark-deploy.lock python3 /tmp/ballpark-reset-test-data.py 2>&1')
            verify_public_game(ssh,target_host,data.get('ANALYTICS_TEST_SECRET',''))
            command(ssh,'sudo systemctl start ballpark-analytics-sync.service')
            command(ssh,'rm -f /tmp/ballpark-reset-test-data.py')
            return
        if os.environ.get('BALLPARK_OPERATION')=='analytics':
            from analytics import install
            install(ssh,data,doppler,command,ROOT)
            return
        if os.environ.get('BALLPARK_OPERATION')=='inspect':
            diagnostic="""import pathlib,subprocess
commands=[['free','-m'],['df','-h','/'],['ps','-eo','comm,rss','--sort=-rss'],['systemctl','is-active','nginx','postgresql','pm2-ballpark'],['curl','--silent','--show-error','--max-time','10','http://127.0.0.1:3001/api/health'],['openssl','x509','-in','/etc/letsencrypt/live/ballpark-ip/fullchain.pem','-noout','-dates','-issuer','-ext','subjectAltName']]
for args in commands:
 print('Inspect:',args[0],flush=True);subprocess.run(args,check=False)
analytics=pathlib.Path('/var/lib/ballpark-analytics/status.json')
if analytics.exists():
 print('Analytics last successful reconciliation:',analytics.read_text(),flush=True)
 subprocess.run(['systemctl','is-active','ballpark-analytics-sync.timer'],check=False)
 subprocess.run(['systemctl','is-enabled','ballpark-analytics-sync.timer'],check=False)
 subprocess.run(['systemctl','show','ballpark-analytics-sync.service','--property=Result','--property=ExecMainStatus'],check=False)
 subprocess.run(['docker','stats','--no-stream','--format','{{.Name}}: {{.MemUsage}}'],check=False)
p=pathlib.Path('/var/log/letsencrypt/letsencrypt.log')
if p.exists():
 print('Recent certificate status:',flush=True)
 lines=p.read_text(errors='replace').splitlines()
 selected=[line for line in lines if any(word in line.lower() for word in ['random delay','error','warning','info:','challenge failed','renewal','certificate saved'])]
 print(chr(10).join(selected[-35:]),flush=True)
else:print('No certificate log exists yet.',flush=True)
"""
            command(ssh,'sudo python3 -c '+shlex.quote(diagnostic)+' 2>&1')
            # Send fixed, reviewed reporting code via stdin; never accept arbitrary workflow SQL.
            command(ssh,'sudo /opt/ballpark-analytics/venv/bin/python -', (ROOT/'deploy/analytics-report.py').read_text())
            return
        if os.environ.get('BALLPARK_OPERATION')=='verify':
            verify_public_game(ssh,target_host,data.get("ANALYTICS_TEST_SECRET",""))
            return
        if not data.get('BALLPARK_BACKUP_KEY'):
            key=secrets.token_hex(32);doppler('POST',{'BALLPARK_BACKUP_KEY':key});data['BALLPARK_BACKUP_KEY']=key
        recovery_sftp=ssh.open_sftp()
        recovery_sftp.put(str(ROOT/'deploy/recovery.py'),'/tmp/ballpark-recovery.py')
        recovery_sftp.close()
        command(ssh,'sudo python3 /tmp/ballpark-recovery.py setup 2>&1',json.dumps({'backup_key':data['BALLPARK_BACKUP_KEY']}))
        command(ssh,'sudo systemctl start ballpark-backup.service')
        command(ssh,'sudo flock -w 300 /var/lock/ballpark-backup.lock python3 /opt/ballpark-recovery/recovery.py backup deploy 2>&1')
        command(ssh,'sudo flock -w 300 /var/lock/ballpark-backup.lock python3 /opt/ballpark-recovery/recovery.py verify-restore 2>&1')
        command(ssh,'sudo flock -w 30 /var/lock/ballpark-deploy.lock python3 /opt/ballpark-recovery/recovery.py prepare 2>&1')
        recovery_ready=True
        with tempfile.TemporaryDirectory() as temp:
            bundle=pathlib.Path(temp)/'ballpark.bundle'
            if (ROOT/'.git').exists():
                subprocess.run(['git','-C',str(ROOT),'bundle','create',str(bundle),'main'],check=True)
            elif (ROOT/'ballpark-main.bundle').exists():
                shutil.copy2(ROOT/'ballpark-main.bundle',bundle)
            else:
                raise RuntimeError('Use the complete source archive including ballpark-main.bundle, or run from a Git checkout.')
            sftp=ssh.open_sftp()
            sftp.put(str(bundle),'/tmp/ballpark.bundle')
            sftp.chmod('/tmp/ballpark.bundle',0o644)
            sftp.put(str(ROOT/'deploy/install-on-server.py'),'/tmp/ballpark-install.py')
            sftp.put(str(ROOT/'deploy/bootstrap-server.sh'),'/tmp/ballpark-bootstrap.sh')
            # Push using the owner's Doppler token from the deployment host. No saved PAT.
            remote_git='''import json,os,pathlib,subprocess,tempfile,urllib.request,sys
v=json.load(sys.stdin);token=v['token']
req=urllib.request.Request('https://api.github.com/user',headers={'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','User-Agent':'ballpark-deployment'})
with urllib.request.urlopen(req,timeout=30) as r:login=json.load(r)['login']
if login.lower()!='georgecorbin':raise SystemExit('Doppler token authenticates as an unexpected GitHub account; refusing push')
print('Verified GitHub owner:',login)
with tempfile.TemporaryDirectory() as d:
 repo=pathlib.Path(d)/'repo';ask=pathlib.Path(d)/'askpass'
 ask.write_text('#!/usr/bin/env python3\\nimport os,sys\\nprint("x-access-token" if "Username" in sys.argv[1] else os.environ["BALLPARK_GIT_TOKEN"])\\n'.replace('\\\\n','\\n'))
 ask.chmod(0o700)
 subprocess.run(['git','clone','--branch','main','/tmp/ballpark.bundle',str(repo)],check=True)
 subprocess.run(['git','-C',str(repo),'remote','set-url','origin','https://github.com/GeorgeCorbin/ballpark.git'],check=True)
 env=dict(os.environ,BALLPARK_GIT_TOKEN=token,GIT_ASKPASS=str(ask),GIT_TERMINAL_PROMPT='0')
 subprocess.run(['git','-C',str(repo),'-c','credential.helper=','push','--set-upstream','origin','main'],env=env,check=True)
'''
            if '--skip-github-push' not in sys.argv:
                remote_script='/tmp/ballpark-push.py'
                with sftp.open(remote_script,'w') as f:f.write(remote_git)
                sftp.chmod(remote_script,0o600)
                command(ssh,'python3 /tmp/ballpark-push.py 2>&1',json.dumps({'token':data['GITHUB_ACCESS_TOKEN']}))
            updates={}
            if not data.get('DATABASE_URL'):
                updates['DATABASE_URL']='postgresql://ballpark:'+secrets.token_hex(24)+'@127.0.0.1:5432/ballpark'
            if not data.get('SESSION_SECRET'):updates['SESSION_SECRET']=secrets.token_hex(32)
            if not data.get('ADMIN_PASSWORD_HASH'):
                password=secrets.token_urlsafe(24);salt=secrets.token_hex(24)
                digest=hashlib.scrypt(password.encode(),salt=salt.encode(),n=16384,r=8,p=1,maxmem=64*1024*1024,dklen=64).hex()
                updates.update(ADMIN_PASSWORD_HASH=salt+':'+digest,BALLPARK_ADMIN_PASSWORD=password)
            updates['APP_URL']='https://'+target_host
            updates['RESET_TIME_ZONE']=data.get('RESET_TIME_ZONE') or 'America/Los_Angeles'
            doppler('POST',updates);data.update(updates)
            appenv={k:data[k] for k in ['DATABASE_URL','APP_URL','SESSION_SECRET','ADMIN_PASSWORD_HASH']}
            appenv.update(RESET_TIME_ZONE=data['RESET_TIME_ZONE'],NEXT_PUBLIC_GA_ID='' if data.get('ANALYTICS_ENABLED')=='1' else data.get('NEXT_PUBLIC_GA_ID',''),PORT='3001',ANALYTICS_ENABLED=data.get('ANALYTICS_ENABLED','0'),ANALYTICS_TEST_SECRET=data.get('ANALYTICS_TEST_SECRET',''))
            with sftp.open('/tmp/ballpark-runtime.json','w') as f:
                f.chmod(0o600)
                f.write(json.dumps({'ip':ip,'env':appenv}))
            sftp.chmod('/tmp/ballpark-runtime.json',0o600);sftp.close()
            command(ssh,'sudo flock -w 30 /var/lock/ballpark-deploy.lock python3 /tmp/ballpark-install.py 2>&1')
            command(ssh,'rm -f /tmp/ballpark-push.py /tmp/ballpark-install.py /tmp/ballpark-bootstrap.sh /tmp/ballpark.bundle')
        verify_public_game(ssh,target_host,data.get("ANALYTICS_TEST_SECRET",""))
        if data.get('ANALYTICS_ENABLED')=='1':
            command(ssh,'sudo systemctl start ballpark-analytics-sync.service ballpark-analytics-sync.timer')
        print('Deployed:',REPO,'→','https://'+target_host)
        if os.environ.get('GITHUB_STEP_SUMMARY'):
            with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as summary:
                summary.write('## Ballpark deployment\n\n- Live origin: https://'+target_host+'\n- SSH: authenticated using AWS-verified host keys and the execution role.\n- Custom-domain DNS: '+('ready' if domain_ready else 'pending registry propagation; IP origin retained')+'\n')
        print('Admin password is stored only in Doppler as BALLPARK_ADMIN_PASSWORD.')
    except Exception:
        if recovery_ready:
            print('::warning::Deployment failed; restoring the verified previous runtime. Database migrations are preserved.',flush=True)
            try:
                command(ssh,'sudo flock -w 30 /var/lock/ballpark-deploy.lock python3 /opt/ballpark-recovery/recovery.py rollback 2>&1')
                verify_public_game(ssh,target_host,data.get('ANALYTICS_TEST_SECRET',''))
                print('Previous release passed live gameplay verification. This deployment remains failed.',flush=True)
            except Exception:
                print('::error::Automatic rollback could not be verified. Use the manual rollback operation and inspect server logs.',flush=True)
        raise
    finally:ssh.close()

if __name__=='__main__':main()
