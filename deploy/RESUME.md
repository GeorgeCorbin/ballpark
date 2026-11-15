# Resume the prepared Ballpark deployment

The application is **live at https://54.157.124.40**. Deployment, trusted HTTPS, certificate renewal, and the complete daily game were verified on 2026-11-14 (UTC). Infrastructure in the sandbox account:

- Instance: `ballpark-prod`, Ubuntu 24.04, `small_3_0` (2 GB), `us-east-1a`.
- Static IP: `54.157.124.40`, attached as `ballpark-static-ip`.
- SSH key pair: `ballpark-deploy`; its private key is stored in Doppler `ballpark/prd` as `BALLPARK_SSH_PRIVATE_KEY`.
- Ports 22, 80, and 443 are open in the Lightsail firewall. PostgreSQL and Next.js must stay on loopback.
- AWS lists the instance at $12/month. No snapshots or managed database have been provisioned.
- The initial launch script did not execute. GitHub Actions repaired bootstrap over SSH and completed the production installation.

The managed workspace can make HTTP API calls but cannot make direct SSH connections. The code is now pushed to the correct private repository, `GeorgeCorbin/ballpark`.

## Preferred: GitHub Actions

The workflow **Deploy Ballpark to Lightsail** (`.github/workflows/deploy.yml`) performs the deployment from a GitHub-hosted runner. Its one-time prerequisite is the encrypted repository Actions secret `DOPPLER_TOKEN`. Copy its value from Doppler `ballpark/prd`, key `BALLPARK_GITHUB_ACTIONS_DOPPLER_TOKEN`; this is a service token scoped to that config. Do not put the value in code, a workflow input, or chat.

The encrypted secret is configured and the workflow has succeeded. Pushes to `main` now automatically deploy after `Validate Ballpark` succeeds for that exact revision. Superseded revisions are skipped. Manual operations remain available on `main`. It uses the role and installer described below; it does not push code again or require a personal GitHub token for checkout. At preparation time, the connected API credential allowed pushing code and reading workflow runs but rejected Actions-secret management with HTTP 403, so the initial secret entry required the repository owner.

## Alternative: a trusted computer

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

The workflow passed a complete deployment and a separate live verification. The verification exercised HTTPS, homepage rendering, persistent cookies and deadlines, one-time references, answer protection, all five rounds, and final-score persistence. It removed only its own anonymous test records. A read-only inspection verified the certificate issuer and IP SAN. The managed workspace still cannot use direct SSH, so GitHub-hosted runners perform deployment.

Workflow operations: `deploy` installs the release; `verify` tests the live game and cleans its test identity; `inspect` reads service/certificate status without changing the app. IP certificates use Let’s Encrypt’s short-lived profile; the systemd renewal timer checks every six hours and reloads Nginx after renewal.

Successful deployment: https://github.com/GeorgeCorbin/ballpark/actions/runs/43564226622

Successful live verification: https://github.com/GeorgeCorbin/ballpark/actions/runs/43565161824

Successful server inspection: https://github.com/GeorgeCorbin/ballpark/actions/runs/43565175846

After deployment, schedule more reviewed daily challenges, set the operator's privacy/contact details, configure off-host PostgreSQL backups, and restrict SSH to your administrator network. See `docs/DEPLOYMENT.md` for operations guidance.
