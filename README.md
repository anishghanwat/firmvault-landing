# firmvault-landing

The firmvault.app website: plain HTML, CSS and JavaScript, with no build step.

## Run it on your computer

With Node 22.13 or newer, run `node dev.mjs` and open http://localhost:3000. The form works: requests are saved in `.local/leads.db`, which stays out of Git, and the Slack message and email are printed in the terminal instead of being sent. Other local servers show the pages, but the form can't save there.

## Deploy on Cloudflare Pages

1. Connect this repository. Leave the build command empty and set the output directory to `/`.
2. Create a D1 database, for example `firmvault-leads`. Open its Console and run the contents of `functions/schema.sql`.
3. In the Pages project settings, add a D1 binding named `DB` that points to that database.
4. Add an encrypted variable, `DEMO_WEBHOOK_URL`, holding a Slack incoming webhook address. Never commit it.
5. For email, create a [Resend](https://resend.com) account and an API key that can only send. Add an encrypted variable, `RESEND_API_KEY`, holding the key, and a text variable, `LEADS_EMAIL_TO`, holding the address that gets the emails. Until a domain is verified in Resend, that must be the address of the Resend account itself. After verifying one, set `LEADS_EMAIL_FROM` to an address on it.
6. Redeploy, then send a test request from `/book-demo/`. Check that it is in the database, in Slack and in the inbox.

Use a separate database for preview deployments, so test requests don't mix with real ones.

## How requests are handled

`functions/api/demo.js` handles `POST /api/demo`. It saves the request in the `leads` table, answers the visitor, then posts to Slack and sends an email. Slack and email are separate: either works without the other.

The form has two steps. Step one (name and mobile) is saved and sent as "request started". Step two adds the firm and email to the same row and sends again with the same lead ID.

After sending, a visitor can change their details from the same page for up to an hour. The row is updated and the team gets "corrected by the visitor" with the same lead ID. Later than that, the change is saved as a new request.

- If the request can't be saved, or `DB` is missing, the page tries once more, then asks the visitor to try again. Their details stay in the form.
- If Slack fails, the request stays saved. It is sent again after the next request that does reach Slack.
- If the email fails, it is tried up to three times within a few seconds, then not again. The request stays saved.

Useful queries for the database Console:

```sql
-- Latest requests
SELECT created_at, enquiry, name, firm, phone, email, note FROM leads ORDER BY created_at DESC LIMIT 50;

-- Started but not finished
SELECT created_at, enquiry, name, phone, whatsapp_consent FROM leads WHERE email = '' AND source <> 'chat' ORDER BY created_at DESC;

-- Saved, but not yet in Slack
SELECT * FROM leads WHERE slack_sent_at IS NULL;

-- Someone asks us to delete their details (delete the Slack message and email too)
DELETE FROM leads WHERE email = 'person@example.com' OR phone_digits LIKE '%9876543210';
```
