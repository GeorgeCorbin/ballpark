"""Root-owned local backups and previous-runtime recovery for Ballpark only."""
import datetime as dt,hashlib,hmac,json,os,pathlib,re,shutil,signal,socket,subprocess,sys,time,urllib.request
ROOT=pathlib.Path('/srv/ballpark');RELEASES=pathlib.Path('/srv/ballpark-releases');STATE=pathlib.Path('/var/lib/ballpark/recovery.json');BACKUPS=pathlib.Path('/var/backups/ballpark');KEY=pathlib.Path('/etc/ballpark-backup/key')
PM2=['sudo','-u','ballpark','env','HOME=/var/lib/ballpark','PM2_HOME=/var/lib/ballpark/.pm2','/usr/local/bin/pm2']
RUNTIME=['.next','node_modules','public','next.config.ts','package.json','package-lock.json','tsconfig.json','next-env.d.ts','.env']
def run(args,**kwargs):return subprocess.run(args,check=True,**kwargs)
def private(path,text):
 fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600)
 with os.fdopen(fd,'w') as f:f.write(text)
def digest(path,database):
 key=hashlib.sha256(b'ballpark-backup-auth\0'+KEY.read_bytes()).digest();mac=hmac.new(key,database.encode()+b'\0',hashlib.sha256)
 with open(path,'rb') as f:
  for chunk in iter(lambda:f.read(1024*1024),b''):mac.update(chunk)
 return mac.hexdigest()
def backup(reason):
 if reason not in {'daily','deploy'}:raise ValueError('Unknown backup type')
 BACKUPS.mkdir(mode=0o700,parents=True,exist_ok=True)
 stamp=dt.datetime.now(dt.timezone.utc).strftime('%Y%m%d' if reason=='daily' else '%Y%m%dT%H%M%S%fZ')
 for database in ['ballpark','ballpark_umami']:
  dest=BACKUPS/f'{stamp}-{reason}-{database}.dump.enc';part=dest.with_suffix('.partial')
  try:
   dump=subprocess.Popen(['sudo','-u','postgres','pg_dump','--format=custom','--dbname='+database],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
   with open(part,'wb') as output:
    enc=subprocess.run(['openssl','enc','-aes-256-cbc','-salt','-pbkdf2','-iter','200000','-md','sha256','-pass','file:'+str(KEY)],stdin=dump.stdout,stdout=output,stderr=subprocess.DEVNULL)
   dump.stdout.close()
   if dump.wait()!=0 or enc.returncode!=0:raise RuntimeError('Database backup failed')
   part.chmod(0o600);os.replace(part,dest)
   meta={'database':database,'hmac_sha256':digest(dest,database),'created_at':dt.datetime.now(dt.timezone.utc).isoformat(),'cipher':'AES-256-CBC + PBKDF2-SHA256 (200000) + HMAC-SHA256'}
   private(dest.with_suffix('.json'),json.dumps(meta))
   verify_backup(dest)
   for old in sorted(BACKUPS.glob(f'*-{reason}-{database}.dump.enc'),reverse=True)[7 if reason=='daily' else 5:]:
    old.unlink();old.with_suffix('.json').unlink(missing_ok=True)
   print('Verified encrypted '+reason+' backup: '+database,flush=True)
  finally:part.unlink(missing_ok=True)
def verify_backup(path):
 meta=json.loads(path.with_suffix('.json').read_text())
 if meta['database'] not in {'ballpark','ballpark_umami'} or not hmac.compare_digest(digest(path,meta['database']),meta['hmac_sha256']):raise RuntimeError('Backup authentication failed')
 decrypt_args=['openssl','enc','-d','-aes-256-cbc','-pbkdf2','-iter','200000','-md','sha256','-pass','file:'+str(KEY),'-in',str(path)]
 run(decrypt_args,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 decrypt=subprocess.Popen(['openssl','enc','-d','-aes-256-cbc','-pbkdf2','-iter','200000','-md','sha256','-pass','file:'+str(KEY),'-in',str(path)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
 restore=subprocess.run(['pg_restore','--list'],stdin=decrypt.stdout,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);decrypt.stdout.close()
 decrypt.wait()  # pg_restore --list may stop after the TOC; full decryption was verified above.
 if restore.returncode!=0:raise RuntimeError('Backup archive validation failed')
def active_dir():
 processes=json.loads(subprocess.check_output([*PM2,'jlist','--silent'],stderr=subprocess.DEVNULL))
 app=next(p for p in processes if p['name']=='ballpark')
 path=pathlib.Path(app['pm2_env']['pm_cwd']).resolve()
 if path!=ROOT and path.parent!=RELEASES:raise RuntimeError('Unexpected app directory')
 return path
def healthy(base):
 with urllib.request.urlopen(base+'/api/health',timeout=5) as r:
  if json.load(r).get('status')!='ok':raise RuntimeError('Database health failed')
 with urllib.request.urlopen(base,timeout=5) as r:
  if b'Ballpark' not in r.read():raise RuntimeError('Homepage health failed')
def prepare():
 source=active_dir();healthy('http://127.0.0.1:3001')
 if source==ROOT:
  if shutil.disk_usage('/srv').free<3*1024**3:raise RuntimeError('Insufficient space for recovery snapshot')
  RELEASES.mkdir(mode=0o755,exist_ok=True)
  target=RELEASES/dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ');target.mkdir(mode=0o700)
  try:
   for name in RUNTIME:
    src=source/name
    if src.is_dir():shutil.copytree(src,target/name,symlinks=True,ignore=(lambda folder,names: ['cache'] if pathlib.Path(folder)==source/'.next' else []) if name=='.next' else None)
    elif src.is_file():shutil.copy2(src,target/name)
   if not (target/'.next/BUILD_ID').is_file() or not (target/'node_modules/next/dist/bin/next').is_file():raise RuntimeError('Missing runtime files')
   nginx=pathlib.Path('/etc/nginx/sites-available/ballpark')
   if nginx.is_file():shutil.copy2(nginx,target/'recovery-nginx.conf')
   run(['chown','-R','ballpark:ballpark',str(target)])
   # Prove the copied build can start and reach its DB before touching the live app.
   sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
   preview=subprocess.Popen(['sudo','-u','ballpark','env','HOME=/var/lib/ballpark','NODE_ENV=production','/usr/local/bin/node','node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',str(port)],cwd=target,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
   try:
    for attempt in range(40):
     if preview.poll() is not None:raise RuntimeError('Recovery runtime did not start')
     try:healthy('http://127.0.0.1:'+str(port));break
     except Exception:time.sleep(.5)
    else:raise RuntimeError('Recovery runtime failed health check')
   finally:
    if preview.poll() is None:os.killpg(preview.pid,signal.SIGTERM)
    try:preview.wait(timeout=10)
    except subprocess.TimeoutExpired:os.killpg(preview.pid,signal.SIGKILL);preview.wait()
  except Exception:
   shutil.rmtree(target);raise
 else:target=source
 private(STATE,json.dumps({'previous_runtime':str(target),'prepared_at':dt.datetime.now(dt.timezone.utc).isoformat()}))
 protected={target,source}
 for old in sorted(RELEASES.iterdir(),reverse=True)[3:]:
  if old.is_dir() and old not in protected:shutil.rmtree(old)
 print('Verified previous runtime snapshot and saved rollback target.',flush=True)
def rollback():
 path=pathlib.Path(json.loads(STATE.read_text())['previous_runtime']).resolve()
 if path.parent!=RELEASES or not (path/'.next/BUILD_ID').is_file():raise RuntimeError('Invalid rollback target')
 nginx=path/'recovery-nginx.conf'
 if nginx.is_file():
  shutil.copy2(nginx,'/etc/nginx/sites-available/ballpark');run(['nginx','-t']);run(['systemctl','reload','nginx'])
 config={'apps':[{'name':'ballpark','cwd':str(path),'script':'node_modules/next/dist/bin/next','args':'start -H 127.0.0.1 -p 3001','instances':1,'exec_mode':'fork','env':{'NODE_ENV':'production'},'time':True,'max_memory_restart':'450M','kill_timeout':10000,'merge_logs':True}]}
 config_path=path/'recovery.config.json';private(config_path,json.dumps(config));shutil.chown(config_path,user='ballpark',group='ballpark')
 try:run([*PM2,'delete','ballpark'])
 except subprocess.CalledProcessError:pass  # A failed installer may already have removed it.
 run([*PM2,'start',str(config_path),'--update-env']);run([*PM2,'save'])
 for attempt in range(40):
  try:healthy('http://127.0.0.1:3001');print('Previous application runtime restored; database preserved.',flush=True);return
  except Exception:time.sleep(.5)
 raise RuntimeError('Rollback health check failed; manual recovery required')
def verify_restore():
 # Restore into brand-new disposable databases, never overwrite either live DB.
 for database in ['ballpark','ballpark_umami']:
  path=next(iter(sorted(BACKUPS.glob('*-'+database+'.dump.enc'),reverse=True)),None)
  if path is None:raise RuntimeError('No backup to restore')
  verify_backup(path)
  name='ballpark_restore_check_'+os.urandom(6).hex()
  run(['sudo','-u','postgres','createdb',name])
  try:
   decrypt=subprocess.Popen(['openssl','enc','-d','-aes-256-cbc','-pbkdf2','-iter','200000','-md','sha256','-pass','file:'+str(KEY),'-in',str(path)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
   restored=subprocess.run(['sudo','-u','postgres','pg_restore','--exit-on-error','--no-owner','--no-privileges','--dbname='+name],stdin=decrypt.stdout,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);decrypt.stdout.close()
   if decrypt.wait()!=0 or restored.returncode!=0:raise RuntimeError('Restore drill failed')
   print('Disposable database restore passed: '+database,flush=True)
  finally:run(['sudo','-u','postgres','dropdb',name])
def setup():
 config=json.load(sys.stdin);secret=config['backup_key']
 if not re.fullmatch('[0-9a-f]{64}',secret):raise RuntimeError('Invalid backup key')
 KEY.parent.mkdir(mode=0o700,exist_ok=True);private(KEY,secret)
 pathlib.Path('/opt/ballpark-recovery').mkdir(mode=0o755,exist_ok=True)
 shutil.copy2(__file__,'/opt/ballpark-recovery/recovery.py')
 pathlib.Path('/etc/systemd/system/ballpark-backup.service').write_text('''[Unit]
Description=Encrypted local Ballpark PostgreSQL backups
After=postgresql.service
[Service]
Type=oneshot
ExecStart=/usr/bin/flock -w 300 /var/lock/ballpark-backup.lock /usr/bin/python3 /opt/ballpark-recovery/recovery.py backup daily
UMask=0077
Nice=15
CPUQuota=40%
MemoryMax=256M
TimeoutStartSec=900
''')
 pathlib.Path('/etc/systemd/system/ballpark-backup.timer').write_text('''[Unit]
Description=Daily Ballpark database backups
[Timer]
OnCalendar=*-*-* 10:00:00 UTC
RandomizedDelaySec=900
Persistent=true
[Install]
WantedBy=timers.target
''')
 run(['systemctl','daemon-reload']);run(['systemctl','enable','--now','ballpark-backup.timer'])
 print('Daily encrypted backup timer configured.',flush=True)
if __name__=='__main__':
 if os.geteuid()!=0:raise SystemExit('Requires root')
 try:
  action=sys.argv[1]
  if action=='setup':setup()
  elif action=='backup':backup(sys.argv[2])
  elif action=='prepare':prepare()
  elif action=='rollback':rollback()
  elif action=='verify-restore':verify_restore()
  else:raise RuntimeError('Unknown recovery operation')
 except Exception as error:
  print('Recovery operation failed: '+type(error).__name__,flush=True);raise SystemExit(1)
