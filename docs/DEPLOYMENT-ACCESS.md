# Deployment access

Doppler access has been verified for project `ballpark`, config `prd`. Secret names used are `GITHUB_ACCESS_TOKEN`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_REGION`. Credentials are fetched only into process memory and are never committed. The configured AWS region is `us-east-1`.

## AWS

The authenticated IAM principal is `AIAgentIdentity`. AWS explicitly denied Lightsail read operations because no identity-based policy allowed them. An AWS account administrator can attach the policy in `deploy/aws-lightsail-policy.json` to that identity. It grants listed Lightsail deployment operations in `us-east-1`; it does not grant IAM administration, instance deletion, unrelated AWS services, or general AWS administrator access. The writes cover Lightsail resources in that region, so they are not a substitute for operational care around existing projects. Review or narrow the policy using your organization's existing policies as appropriate.

If Lightsail has never been initialized in this account, an administrator may also need to initialize its service-linked role. Do not grant the deployment agent broad IAM access to work around that.

For a Route 53-hosted domain, `deploy/aws-route53-policy.example.json` shows separate optional DNS permissions. Replace the hosted-zone placeholder with the chosen zone before use. This example is not required when DNS is managed elsewhere. Domain/subdomain selection is still needed before DNS records or public HTTPS can be configured.

## GitHub

The intended private repository is `geocorbin/ballpark`. Repository creation has been rejected by the GitHub API. This environment supplies the connected GitHub integration credential even when a request provides a different Authorization token: a read-only request with a deliberately invalid token still authenticated as `geocorbin`. Consequently, the Doppler-stored classic personal access token has not been independently validated; the observed creation rejection belongs to the managed GitHub integration path. Do not replace the Doppler token solely on that evidence. The connection must support the required repository operations, or the owner can create an empty private repository and grant the integration access. Access must allow writing the source. The optional GitHub Actions workflow also requires workflow-write access. A repository owner can alternatively create an empty private repository and grant the connected GitHub integration access to it.

Never paste personal access tokens, AWS secret keys, or SSH private keys into chat. Update the existing Doppler configuration or the environment's secret settings.
