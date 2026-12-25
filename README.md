# firmvault-landing

The firmvault.app website: plain HTML, CSS and JavaScript, with no build step.

## Deploy on Cloudflare Pages

1. Connect this repository. Leave the build command empty and set the output directory to `/`.
2. Add an encrypted variable, `DEMO_WEBHOOK_URL`, holding a Slack incoming webhook address. Never commit it.
3. Redeploy, then send a test request from `/book-demo/`.

`functions/api/demo.js` handles `POST /api/demo` and passes each demo request to that webhook. If it is missing or fails, the booking page offers the visitor a ready-made email instead.
