# Question suggestions by email

The homepage footer's **Suggest a question** button and the About page's **Send it our way** button open the same accessible scorebook-style modal. Players enter a question (10–300 characters), an optional estimate (120 characters), and an optional HTTP(S) source link (500 characters). No contact details or account are required. Escape and the close button dismiss it; failed submissions retain the text for retry. Success appears only after the server confirms the SMTP relay accepted the message.

`POST /api/suggestions` validates the JSON body, requires the site's Origin, caps streamed bodies at 8 KiB, and sends a plain-text email to the fixed `info@ballparkit.xyz` inbox. The sender and subject come from server configuration, never from the visitor. Links are included as text and are never fetched by the server. A successful relay response does not guarantee inbox delivery; check the mail provider's delivery logs/spam handling if mail is missing.

Suggestions are not added to the database question bank or published automatically. Review the email, verify sources, and add eligible content through the existing admin process.

## Before deploying

Configure an existing outbound SMTP account or relay; no paid mail provider is provisioned by this change. Cloudflare Email Routing receives/forwards mail and does not by itself supply the SMTP credentials this endpoint needs. Any sending limits or charges are those of the SMTP account you choose.

Set these **server-only** values locally or in Doppler `ballpark/prd` before deploying:

```dotenv
SMTP_URL=smtps://URL_ENCODED_USERNAME:URL_ENCODED_PASSWORD@smtp.example.com:465
SMTP_FROM=suggestions@your-verified-domain.example
```

- URL-encode the entire username and password, including characters such as `@`, `#`, `$` and spaces. Do not put credentials in command arguments, commits, browser configuration or `NEXT_PUBLIC_*` variables. SMTP URLs with paths, queries or fragments are rejected.
- `smtps://` uses implicit TLS (default port 465). `smtp://` requires STARTTLS for remote hosts (default port 587). Certificate verification remains enabled. An explicitly configured loopback relay may run without TLS; that is how the local test sink works.
- Use a sender address authorized by the existing SMTP provider. Publish any SPF/DKIM records it requires. The recipient remains `info@ballparkit.xyz`; ensure its existing inbound routing works.
- The existing deployment copies only `SMTP_URL` and `SMTP_FROM` from Doppler into the protected runtime environment. Missing or invalid mail configuration produces a clear 503 error and an email-contact fallback rather than pretending the message was sent.
- Do not merge/deploy expecting live delivery until these values are configured. This PR does not change live secrets or send test mail to the real inbox.

## Abuse limits and privacy

Limits use the existing PostgreSQL rate-limit table: three attempts per network address in a one-hour window and 100 overall in a 24-hour window. Windows start with the first attempt; neither follows the daily game reset. Network addresses are HMAC-hashed using `SESSION_SECRET`; raw addresses and suggestion contents are not included in application logs or outgoing emails. As elsewhere in the app, Nginx must overwrite `X-Real-IP` and the Next.js port must remain private. Database outages fail closed. The standard maintenance task removes expired counters.

Only the email contains the submitted content; no suggestion payload is stored in game tables or analytics. Inbox and SMTP-provider retention apply to those messages. The form does not collect a visitor's name or email address.

## Verification

Unit tests cover validation, unsafe URL schemes, recipient/header injection, relay failure, missing configuration, TLS choices, encoded credentials, body-size limits, origin checks, private rate keys and outage responses. A real loopback SMTP server verifies message contents and envelope recipients without forwarding mail.

Playwright starts `scripts/testing/smtp-server.mjs` on loopback ports 11025 (SMTP) and 11026 (test-only capture API). The Next test process is explicitly pointed at that sink. Browser checks exercise the About and footer entry points, form validation, accessibility, one email for duplicate clicks, success/dismissal, retained input after failure and malformed/network-error responses. The sink is not a production service or public application endpoint.
