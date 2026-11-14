# Deployment access

Doppler project `ballpark`, config `prd`, stores `GITHUB_ACCESS_TOKEN`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_REGION`. Fetch secret values only into process memory or protected application configuration; never commit them. The configured region is `us-east-1`.

## AWS execution role

The baseline credentials must only call `sts:AssumeRole` for:

`arn:aws:iam::793545131910:role/AIAgentExecutionRole`

Use the returned temporary access key, secret key, and session token for **every** Lightsail request. Do not use the baseline IAM principal for Lightsail operations or modify its permissions. The execution role already grants `lightsail:*` in the sandbox account.

For AWS CLI users, configure a role profile whose `role_arn` is the ARN above and whose `source_profile` is the baseline profile. Use that execution profile explicitly for all deployment commands. SDK callers should use an assumed-role session with automatic refresh for long deployments. Verify the assumed-role identity before provisioning.

The intended instance is `ballpark-prod`, using Ubuntu 24.04, the 2 GB `small_3_0` bundle in `us-east-1a`, with a dedicated `ballpark-static-ip`. The bundle is listed by AWS at $12/month; additional snapshots or other resources are billed separately. Keep PostgreSQL and the application port private; expose Nginx on 80/443. A dedicated deployment key is stored securely, never in this repository.

The execution role does not currently grant Route 53 access. The owner plans to register a domain with Cloudflare later. Until then, public IP certificates are supported by Let's Encrypt's short-lived profile with Certbot 5.4+ using HTTP webroot validation. Such certificates require frequent automated renewal and an Nginx reload hook. A later Cloudflare domain can point to the same static IP.

## GitHub

The owner-specified repository is `https://github.com/GeorgeCorbin/ballpark.git` (private). Do not substitute the connected integration's `geocorbin` account for the owner's account.

This managed environment supplies a connected GitHub integration credential even when a request provides a different Authorization token. Its integration cannot currently resolve the owner-specified private repository. The classic personal access token stored in Doppler must be verified independently on the deployment host as part of its normal Git setup; validate the authenticated username before using it. Keep tokens out of Git remote URLs, command arguments, logs, and committed configuration. Prefer a repository-scoped deploy credential for ongoing pull access rather than persisting a broad personal token on the host.

Never paste access tokens, AWS secret keys, or SSH private keys into chat. Update Doppler or the environment's secret settings.
