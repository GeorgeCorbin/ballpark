"""Runner-side analytics deployment; invoked only after role-assumed SSH setup."""
import base64, datetime, json, os, pathlib, secrets, shlex, uuid
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def install(ssh,data,doppler,command,root):
    updates={}
    encrypted=os.environ.get('ANALYTICS_BOOTSTRAP','')
    if encrypted:
        envelope=json.loads(base64.b64decode(encrypted))
        key=serialization.load_pem_private_key(data['BALLPARK_SSH_PRIVATE_KEY'].encode(),password=None)
        aes=key.decrypt(base64.b64decode(envelope['key']),padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None))
        token=AESGCM(aes).decrypt(base64.b64decode(envelope['nonce']),base64.b64decode(envelope['data']),b'ballpark-analytics').decode()
        updates['BALLPARK_ANALYTICS_TUNNEL_TOKEN']=token
    for key in ['BALLPARK_UMAMI_DB_PASSWORD','BALLPARK_UMAMI_APP_SECRET','BALLPARK_UMAMI_2FA_KEY','BALLPARK_ANALYTICS_HASH_SECRET','ANALYTICS_TEST_SECRET']:
        if not data.get(key):updates[key]=secrets.token_hex(32)
    if not data.get('BALLPARK_UMAMI_ADMIN_PASSWORD'):updates['BALLPARK_UMAMI_ADMIN_PASSWORD']=secrets.token_urlsafe(30)
    if not data.get('BALLPARK_UMAMI_WEBSITE_ID'):updates['BALLPARK_UMAMI_WEBSITE_ID']=str(uuid.uuid4())
    if not data.get('BALLPARK_ANALYTICS_STARTED_AT'):updates['BALLPARK_ANALYTICS_STARTED_AT']=datetime.datetime.now(datetime.timezone.utc).isoformat()
    updates['ANALYTICS_ENABLED']='1'
    doppler('POST',updates);data.update(updates)
    if not data.get('BALLPARK_ANALYTICS_TUNNEL_TOKEN'):raise RuntimeError('Tunnel bootstrap credential is required')
    config={k:data[k] for k in ['DATABASE_URL','BALLPARK_UMAMI_DB_PASSWORD','BALLPARK_UMAMI_APP_SECRET','BALLPARK_UMAMI_2FA_KEY','BALLPARK_UMAMI_ADMIN_PASSWORD','BALLPARK_UMAMI_WEBSITE_ID','BALLPARK_ANALYTICS_HASH_SECRET','BALLPARK_ANALYTICS_STARTED_AT','BALLPARK_ANALYTICS_TUNNEL_TOKEN']}
    config['RESET_TIME_ZONE']=data.get('RESET_TIME_ZONE','America/Los_Angeles')
    sftp=ssh.open_sftp()
    for source,dest in [('deploy/install-analytics.py','/tmp/ballpark-install-analytics.py'),('scripts/analytics/sync.py','/tmp/ballpark-analytics-sync.py')]:sftp.put(str(root/source),dest)
    with sftp.open('/tmp/ballpark-analytics-runtime.json','w') as f:
        f.chmod(0o600);f.write(json.dumps(config))
    sftp.close()
    command(ssh,'sudo flock -w 30 /var/lock/ballpark-deploy.lock python3 /tmp/ballpark-install-analytics.py 2>&1')
    print('Analytics installed. Umami username: admin. Password stored in Doppler BALLPARK_UMAMI_ADMIN_PASSWORD. No secrets printed.')
