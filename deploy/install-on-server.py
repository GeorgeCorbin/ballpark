"""Install a prepared Ballpark release on its dedicated Ubuntu Lightsail instance.
Invoked over SSH by resume-deployment.py; never accepts secrets as arguments.
"""
import json,os,pathlib,re,shutil,subprocess,sys,urllib.parse

def run(args,**kwargs):
    subprocess.run(args,check=True,**kwargs)

def postgres(sql):
    return subprocess.check_output(['sudo','-u','postgres','psql','-d','postgres','-At','-v','ON_ERROR_STOP=1'],input=sql.encode()).decode().strip()

if os.geteuid()!=0:raise SystemExit('This installer requires sudo on the dedicated Ballpark instance.')
config_path=pathlib.Path('/tmp/ballpark-runtime.json')
config=json.loads(config_path.read_text())
ip=config['ip'];env=config['env'];root=pathlib.Path('/srv/ballpark')
domain_ready=urllib.parse.urlparse(env['APP_URL']).hostname=='ballparkit.xyz'
if not re.fullmatch(r'\d+\.\d+\.\d+\.\d+',ip):raise SystemExit('Expected a public IPv4 address')
if not pathlib.Path('/var/lib/ballpark/bootstrap-ready').exists():
    subprocess.run(['cloud-init','status','--wait'],check=False)
if not pathlib.Path('/var/lib/ballpark/bootstrap-ready').exists():
    print('Initial bootstrap did not complete. Recent bootstrap output:',flush=True)
    previous=pathlib.Path('/var/log/ballpark-bootstrap.log')
    if previous.exists():print('\n'.join(previous.read_text(errors='replace').splitlines()[-60:]),flush=True)
    else:print('No bootstrap log was created by launch user data.',flush=True)
    bootstrap=pathlib.Path('/tmp/ballpark-bootstrap.sh')
    if not bootstrap.is_file():raise SystemExit('Missing verified bootstrap script')
    print('Repairing dedicated Ballpark server bootstrap.',flush=True)
    run(['bash',str(bootstrap)])
if not pathlib.Path('/var/lib/ballpark/bootstrap-ready').exists():raise SystemExit('Bootstrap repair did not create its readiness marker')
if not (root/'.git').exists():
    if any(root.iterdir()):raise SystemExit('Refusing to replace an unexpected nonempty application directory')
    run(['sudo','-u','ballpark','git','clone','--branch','main','/tmp/ballpark.bundle',str(root)])
else:
    # chmod changes must not block source updates; actual content edits still do.
    run(['sudo','-u','ballpark','git','-C',str(root),'diff','--summary'])
    run(['sudo','-u','ballpark','git','-C',str(root),'config','core.fileMode','false'])
    run(['sudo','-u','ballpark','git','-C',str(root),'fetch','/tmp/ballpark.bundle','main'])
    existing=subprocess.run(['sudo','-u','ballpark','git','-C',str(root),'show-ref','--verify','--quiet','refs/heads/main']).returncode==0
    if existing:
        run(['sudo','-u','ballpark','git','-C',str(root),'checkout','main'])
        run(['sudo','-u','ballpark','git','-C',str(root),'merge','--ff-only','FETCH_HEAD'])
    else:
        run(['sudo','-u','ballpark','git','-C',str(root),'checkout','-b','main','FETCH_HEAD'])
run(['sudo','-u','ballpark','git','-C',str(root),'remote','set-url','origin','https://github.com/GeorgeCorbin/ballpark.git'])
# No password is placed in a process argument or printed SQL output.
password=urllib.parse.unquote(urllib.parse.urlparse(env['DATABASE_URL']).password)
if not postgres("SELECT 1 FROM pg_roles WHERE rolname='ballpark';"):
    postgres("CREATE ROLE ballpark LOGIN PASSWORD '"+password.replace("'","''")+"';")
if not postgres("SELECT 1 FROM pg_database WHERE datname='ballpark';"):
    run(['sudo','-u','postgres','createdb','--owner=ballpark','ballpark'])
path=root/'.env'
if path.exists():os.chmod(path,0o600)
fd=os.open(path,os.O_CREAT|os.O_TRUNC|os.O_WRONLY,0o600)
with os.fdopen(fd,'w') as f:
    for k,v in env.items():f.write(k+'='+str(v)+'\n')
os.chmod(path,0o600);shutil.chown(path,user='ballpark',group='ballpark')
config_path.unlink()
for command in [['npm','ci'],['npm','run','db:migrate'],['npm','run','db:seed'],['npm','run','build']]:
    run(['sudo','-u','ballpark','env','HOME=/var/lib/ballpark',*command],cwd=root)
run(['npm','install','--global','--prefix','/usr/local','pm2'])
pm2=['sudo','-u','ballpark','env','HOME=/var/lib/ballpark','PM2_HOME=/var/lib/ballpark/.pm2','BALLPARK_DIR=/srv/ballpark','PORT=3001','/usr/local/bin/pm2']
# After recovery PM2 may serve an immutable snapshot. Recreate the named app
# explicitly when changing cwd; PM2 reload alone can retain the old directory.
# PM2 can print a CLI/daemon version notice before JSON after npm upgrades.
# Quiet mode suppresses notices while jlist still writes its JSON payload.
apps=json.loads(subprocess.check_output([*pm2,'jlist','--silent']))
if any(app.get('name')=='ballpark' and app.get('pm2_env',{}).get('pm_cwd')!=str(root) for app in apps):
    run([*pm2,'delete','ballpark'])
run([*pm2,'startOrReload','deploy/ecosystem.config.cjs','--update-env'],cwd=root)
run([*pm2,'save'])
pathlib.Path('/etc/systemd/system/pm2-ballpark.service').write_text('''[Unit]
Description=Ballpark PM2 process manager
After=network.target postgresql.service
[Service]
Type=forking
User=ballpark
Environment=PATH=/usr/local/bin:/usr/bin:/bin
Environment=PM2_HOME=/var/lib/ballpark/.pm2
PIDFile=/var/lib/ballpark/.pm2/pm2.pid
ExecStart=/usr/local/bin/pm2 resurrect
ExecReload=/usr/local/bin/pm2 reload all
ExecStop=/usr/local/bin/pm2 kill
Restart=on-failure
[Install]
WantedBy=multi-user.target
''')
acme=pathlib.Path('/var/www/ballpark-acme');acme.mkdir(parents=True,exist_ok=True);acme.chmod(0o755)
site=pathlib.Path('/etc/nginx/sites-available/ballpark')
http=f'''server {{
 listen 80;
 server_name {ip} ballparkit.xyz www.ballparkit.xyz;
 client_max_body_size 128k;
 location /.well-known/acme-challenge/ {{ root /var/www/ballpark-acme; }}
 location / {{ return 301 https://$host$request_uri; }}
}}
'''
https=f'''server {{
 listen 443 ssl;
 server_name ballparkit.xyz;
 ssl_certificate /etc/letsencrypt/live/ballpark-ip/fullchain.pem;
 ssl_certificate_key /etc/letsencrypt/live/ballpark-ip/privkey.pem;
 ssl_protocols TLSv1.2 TLSv1.3;
 client_max_body_size 128k;
 location / {{
  proxy_pass http://127.0.0.1:3001;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_read_timeout 30s;
 }}
}}
'''
fallback=https.replace('server_name ballparkit.xyz;',f'server_name {ip} ballparkit.xyz www.ballparkit.xyz;')
site.write_text(http+(fallback if pathlib.Path('/etc/letsencrypt/live/ballpark-ip/fullchain.pem').exists() else ''))
link=pathlib.Path('/etc/nginx/sites-enabled/ballpark')
if not link.exists():link.symlink_to(site)
run(['nginx','-t']);run(['systemctl','reload','nginx'])
certbot='/opt/certbot/bin/certbot'
cert=['certonly','--non-interactive','--agree-tos','--register-unsafely-without-email','--preferred-profile','shortlived','--webroot','--webroot-path',str(acme),'--ip-address',ip,'-d','ballparkit.xyz','-d','www.ballparkit.xyz','--expand']
if not domain_ready:
    cert=cert[:cert.index('-d')]+['--expand']
    https=https.replace('server_name ballparkit.xyz;',f'server_name {ip} ballparkit.xyz www.ballparkit.xyz;')
# Validate the challenge path against staging before requesting a trusted certificate.
run([certbot,*cert,'--staging','--cert-name','ballpark-ip-staging'])
run([certbot,*cert,'--cert-name','ballpark-ip'])
redirect=f'''server {{
 listen 443 ssl;
 server_name {ip} www.ballparkit.xyz;
 ssl_certificate /etc/letsencrypt/live/ballpark-ip/fullchain.pem;
 ssl_certificate_key /etc/letsencrypt/live/ballpark-ip/privkey.pem;
 return 301 https://ballparkit.xyz$request_uri;
}}
'''
site.write_text(http+https+(redirect if domain_ready else ''))
run(['nginx','-t']);run(['systemctl','reload','nginx'])
pathlib.Path('/etc/systemd/system/ballpark-certbot-renew.service').write_text('''[Unit]
Description=Renew Ballpark IP certificate
[Service]
Type=oneshot
ExecStart=/opt/certbot/bin/certbot renew --cert-name ballpark-ip --quiet --deploy-hook "/usr/sbin/nginx -t && /usr/bin/systemctl reload nginx"
''')
pathlib.Path('/etc/systemd/system/ballpark-certbot-renew.timer').write_text('''[Unit]
Description=Check Ballpark certificate renewal every six hours
[Timer]
OnCalendar=*-*-* 00,06,12,18:00:00
RandomizedDelaySec=900
Persistent=true
[Install]
WantedBy=timers.target
''')
run(['systemctl','daemon-reload'])
run(['systemctl','enable','pm2-ballpark','ballpark-certbot-renew.timer'])
if subprocess.run(['systemctl','is-active','--quiet','pm2-ballpark']).returncode!=0:
    run([*pm2,'kill'])
    run(['systemctl','start','pm2-ballpark'])
run(['systemctl','start','ballpark-certbot-renew.timer'])
run([certbot,'renew','--cert-name','ballpark-ip','--dry-run','--no-random-sleep-on-renew'])
run(['curl','--fail','--silent','--connect-to',ip+':443:127.0.0.1:443','https://'+ip+'/api/health'])
print('\nBallpark production server is healthy at https://'+ip)
