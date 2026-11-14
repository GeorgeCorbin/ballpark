#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
exec > >(tee -a /var/log/ballpark-bootstrap.log) 2>&1
apt-get -o Dpkg::Lock::Timeout=600 update
apt-get -o Dpkg::Lock::Timeout=600 install -y nginx postgresql git curl ca-certificates xz-utils python3-venv unzip
if ! id ballpark >/dev/null 2>&1; then useradd --system --create-home --home-dir /var/lib/ballpark --shell /bin/bash ballpark; fi
install -d -o ballpark -g ballpark -m 750 /srv/ballpark
python3 - <<'PY'
import json,urllib.request,hashlib,tarfile,os
with urllib.request.urlopen('https://nodejs.org/dist/index.json') as r: releases=json.load(r)
v=next(x['version'] for x in releases if x['version'].startswith('v24.') and x.get('lts'))
name=f'node-{v}-linux-x64.tar.xz';base=f'https://nodejs.org/dist/{v}/'
with urllib.request.urlopen(base+'SHASUMS256.txt') as r: sums=r.read().decode()
expected=next(line.split()[0] for line in sums.splitlines() if line.split()[-1]==name)
with urllib.request.urlopen(base+name) as r: content=r.read()
assert hashlib.sha256(content).hexdigest()==expected
path='/tmp/'+name
with open(path,'wb') as f:f.write(content)
with tarfile.open(path) as archive:archive.extractall('/opt',filter='data')
for tool in ['node','npm','npx']:
 dest='/usr/local/bin/'+tool
 if os.path.lexists(dest):os.unlink(dest)
 os.symlink('/opt/'+name.removesuffix('.tar.xz')+'/bin/'+tool,dest)
print('Installed verified Node release',v)
PY
npm install --global --prefix /usr/local pm2
python3 -m venv /opt/certbot
/opt/certbot/bin/pip install certbot certbot-nginx
if ! swapon --noheadings | grep -q '/swapfile'; then
 fallocate -l 2G /swapfile
 chmod 600 /swapfile
 mkswap /swapfile
 swapon /swapfile
 echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
systemctl enable --now nginx postgresql
printf 'ready\n' > /var/lib/ballpark/bootstrap-ready
