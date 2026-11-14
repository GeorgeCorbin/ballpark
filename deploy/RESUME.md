# Resume the prepared Ballpark deployment

The application is **not live yet**. Infrastructure already created in the sandbox account:

- Instance: `ballpark-prod`, Ubuntu 24.04, `small_3_0` (2 GB), `us-east-1a`.
- Static IP: `54.157.124.40`, attached as `ballpark-static-ip`.
- SSH key pair: `ballpark-deploy`; its private key is stored in Doppler `ballpark/prd` as `BALLPARK_SSH_PRIVATE_KEY`.
- Ports 22, 80, and 443 are open in the Lightsail firewall. PostgreSQL and Next.js must stay on loopback.
- AWS lists the instance at $12/month. No snapshots or managed database have been provisioned.
- Bootstrap instructions were submitted as launch user data; their completion has not been verified because this workspace cannot connect using SSH.

The managed workspace can make proxied HTTP API calls, but direct TCP connections fail and its TCP proxy is unavailable. Its GitHub integration also substitutes a different account's authentication. **The intended repository is `GeorgeCorbin/ballpark`, not `geocorbin/ballpark`.** The resume command uses your Doppler token from the deployment host's normal Git connection instead of that integration.

Run the following from a trusted Mac/Linux computer with Python 3.10+, Git, and outbound SSH access. Use the complete source archive containing `ballpark-main.bundle`, or a Git checkout. From its `ballpark` directory:

```bash
python3 -m venv .deploy-venv
.deploy-venv/bin/pip install -r deploy/requirements.txt
# In bash, enter the Doppler token without displaying it or saving it in shell history:
read -r -s -p 'Doppler token: ' DOPPLER_TOKEN
export DOPPLER_TOKEN
printf '\n'
.deploy-venv/bin/python deploy/resume-deployment.py
```

The command reads `ballpark/prd`, uses the baseline AWS credentials **only** for `sts:AssumeRole` into `arn:aws:iam::793545131910:role/AIAgentExecutionRole`, and uses temporary role credentials for every Lightsail operation. It verifies the server's SSH host keys against AWS metadata. It then verifies that the Doppler GitHub token authenticates as GeorgeCorbin, pushes the prepared main branch without force, and installs the application on the dedicated server.

It generates database/session/admin secrets if absent and stores them in Doppler. It does not print or persist the GitHub personal token on the server. Admin login is `/admin`; its generated password is stored as `BALLPARK_ADMIN_PASSWORD` in Doppler.

The installer uses PostgreSQL, PM2 with a dedicated systemd service, a separate Nginx site, and a trusted Let's Encrypt IP certificate. IP certificates last about six days, so it configures renewal checks every six hours plus an Nginx reload hook, and runs a renewal dry run. It reports success only after the public HTTPS health endpoint succeeds. A Cloudflare domain can be added later without replacing the instance.

This resume workflow has passed syntax and credential-helper/password-hash compatibility checks. It has **not** passed an end-to-end deployment test; SSH connectivity blocks that validation in the managed workspace. If the original bootstrap failed, inspect `/var/log/ballpark-bootstrap.log` through Lightsail's browser SSH before retrying.

After deployment, schedule more reviewed daily challenges, set the operator's privacy/contact details, configure off-host PostgreSQL backups, and restrict SSH to your administrator network. See `docs/DEPLOYMENT.md` for operations guidance.
