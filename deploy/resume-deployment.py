"""Resume this deployment from a trusted computer with direct SSH connectivity.
Requires DOPPLER_TOKEN; fetches all other credentials from ballpark/prd.
"""
import base64,hashlib,io,json,os,pathlib,secrets,shutil,subprocess,sys,tempfile,urllib.request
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
    for line in out:print(line,end='')
    error=err.read().decode()
    status=out.channel.recv_exit_status()
    if error:print(error,file=sys.stderr,end='')
    if status:raise RuntimeError('Remote step failed with exit code '+str(status))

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
    ssh=paramiko.SSHClient()
    for host in access['hostKeys']:
        parts=host['publicKey'].split()
        kind,encoded=(parts[0],parts[1]) if len(parts)>1 else (host['algorithm'],host['publicKey'])
        key=paramiko.PKey.from_type_string(kind,base64.b64decode(encoded))
        ssh.get_host_keys().add(ip,key.get_name(),key)
    private=paramiko.RSAKey.from_private_key(io.StringIO(data['BALLPARK_SSH_PRIVATE_KEY']))
    ssh.connect(ip,username=access['username'],pkey=private,allow_agent=False,look_for_keys=False,timeout=15)
    try:
        print('SSH connected with AWS-verified host keys.')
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
            updates['APP_URL']='https://'+ip
            doppler('POST',updates);data.update(updates)
            appenv={k:data[k] for k in ['DATABASE_URL','APP_URL','SESSION_SECRET','ADMIN_PASSWORD_HASH']}
            appenv.update(RESET_HOUR_UTC='0',NEXT_PUBLIC_GA_ID=data.get('NEXT_PUBLIC_GA_ID',''),PORT='3001')
            with sftp.open('/tmp/ballpark-runtime.json','w') as f:
                f.chmod(0o600)
                f.write(json.dumps({'ip':ip,'env':appenv}))
            sftp.chmod('/tmp/ballpark-runtime.json',0o600);sftp.close()
            command(ssh,'sudo python3 /tmp/ballpark-install.py 2>&1')
            command(ssh,'rm -f /tmp/ballpark-push.py /tmp/ballpark-install.py /tmp/ballpark-bootstrap.sh /tmp/ballpark.bundle')
        with urllib.request.urlopen('https://'+ip+'/api/health',timeout=30) as response:
            if json.load(response).get('status')!='ok':raise RuntimeError('Public HTTPS health check failed')
        print('Deployed:',REPO,'→','https://'+ip)
        print('Admin password is stored only in Doppler as BALLPARK_ADMIN_PASSWORD.')
    finally:ssh.close()

if __name__=='__main__':main()
