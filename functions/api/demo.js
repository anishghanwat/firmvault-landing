// Cloudflare Pages Function: POST /api/demo
// Saves each demo or trial request in D1, then tells the team on Slack and by email.
// The visitor sees success only once the request is saved. See README.md for the DB binding, the secrets and the email address.
const LIMITS = { name: 100, firm: 150, phone: 20, email: 254, type: 60, team: 10, whatsapp: 3, plan: 120, enquiry: 20, source: 20, note: 200 };
const CONSENT_VERSION = '2026-12-25'; // Change this when the WhatsApp consent wording on the form changes.
const MAX_BODY = 10_000;
const MAX_PER_PHONE_PER_HOUR = 6;
const MAX_SLACK_ATTEMPTS = 20;
const MAX_EMAIL_ATTEMPTS = 3;
const reply = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function onRequestPost({ request, env, waitUntil }) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return reply(403, { ok: false });

  let input;
  try {
    const body = await request.text();
    if (body.length > MAX_BODY) return reply(413, { ok: false });
    input = JSON.parse(body);
  } catch { return reply(400, { ok: false }); }
  if (!input || typeof input !== 'object') return reply(400, { ok: false });
  // Only bots fill in the hidden field. Answer as normal so they don't retry.
  if (input.website) return reply(200, { ok: true });

  const lead = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    lead[key] = String(input[key] ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  }
  let digits = lead.phone.replace(/\D/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  // The chat demo asks for a number first, then a name and firm as a follow-up.
  const fromChat = lead.source === 'chat';
  // Step one of the form: a name and number, saved in case the visitor doesn't finish.
  const started = !fromChat && input.stage === 'started';
  if (started) lead.firm = lead.email = '';
  // The visitor spotted a mistake after sending, and the page that sent the request is replacing its details.
  const corrected = !fromChat && input.stage === 'corrected';
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email);
  if ((!fromChat && (!lead.name || (!started && (!lead.firm || !emailOk)))) || digits.length < 10 || digits.length > 15) return reply(400, { ok: false });

  if (!env.DB) {
    console.error('The DB binding is missing, so a request could not be saved.');
    return reply(503, { ok: false });
  }

  // The page keeps one id per request, so a retry is saved once and step two completes the row from step one.
  // A completed request changes only when its own page corrects it within an hour.
  const id = /^[0-9a-f-]{36}$/.test(input.id) ? input.id : crypto.randomUUID();
  const now = new Date().toISOString();
  let changed;
  try {
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM leads WHERE phone_digits = ? AND created_at > ? AND id <> ?').bind(digits, hourAgo, id).first();
    if (recent.n >= MAX_PER_PHONE_PER_HOUR) return reply(429, { ok: false });
    const saved = await env.DB.prepare(`INSERT INTO leads
      (id, created_at, enquiry, source, name, firm, email, phone, phone_digits, firm_type, team_size, plan, note, whatsapp_consent, consent_version)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET
        name = excluded.name, firm = excluded.firm, email = excluded.email, phone = excluded.phone, phone_digits = excluded.phone_digits,
        firm_type = excluded.firm_type, team_size = excluded.team_size, plan = excluded.plan, whatsapp_consent = excluded.whatsapp_consent,
        consent_version = excluded.consent_version, slack_sent_at = NULL, slack_tried_at = NULL, slack_attempts = 0
      WHERE leads.email = '' AND leads.source <> 'chat' AND excluded.source = leads.source
        AND (excluded.email <> '' OR excluded.name <> leads.name OR excluded.phone_digits <> leads.phone_digits OR excluded.whatsapp_consent <> leads.whatsapp_consent)
        OR (? = 1 AND leads.email <> '' AND leads.created_at > ? AND leads.source <> 'chat' AND excluded.source = leads.source
          AND (excluded.name <> leads.name OR excluded.firm <> leads.firm OR excluded.email <> leads.email OR excluded.phone_digits <> leads.phone_digits
            OR excluded.firm_type <> leads.firm_type OR excluded.team_size <> leads.team_size OR excluded.plan <> leads.plan OR excluded.whatsapp_consent <> leads.whatsapp_consent))`)
      .bind(id, now, lead.enquiry || (fromChat ? 'chat' : 'demo'), lead.source, lead.name, lead.firm, lead.email, lead.phone, digits, lead.type, lead.team, lead.plan, lead.note,
        fromChat ? null : Number(lead.whatsapp === 'Yes'), fromChat ? null : CONSENT_VERSION, Number(corrected), hourAgo).run();
    changed = saved.meta.changes === 1;
    if (corrected && !changed) {
      // Nothing differed, or it was too late. Say which, so a correction is never lost without the visitor knowing.
      const same = await env.DB.prepare('SELECT 1 AS same FROM leads WHERE id = ? AND name = ? AND firm = ? AND email = ? AND phone_digits = ? AND firm_type = ? AND team_size = ? AND plan = ? AND whatsapp_consent = ?')
        .bind(id, lead.name, lead.firm, lead.email, digits, lead.type, lead.team, lead.plan, Number(lead.whatsapp === 'Yes')).first();
      if (!same) return reply(409, { ok: false });
    }
  } catch (error) {
    console.error('A request could not be saved.', error);
    return reply(500, { ok: false });
  }

  // Slack and email happen after the reply, so a slow or broken service never costs the visitor or the lead.
  // They run separately, so one failing doesn't stop the other.
  if (changed) {
    waitUntil(notify(env, id, corrected));
    waitUntil(sendEmail(env, id, corrected));
  }
  return reply(200, { ok: true, id });
}

// Send this request to Slack. If that works, also send a few that failed earlier.
async function notify(env, id, corrected) {
  if (!env.DEMO_WEBHOOK_URL) {
    console.error(`DEMO_WEBHOOK_URL is not set. Request ${id} is saved but Slack was not told.`);
    return;
  }
  try {
    if (!await sendToSlack(env, id, corrected)) return;
    const recently = new Date(Date.now() - 60_000).toISOString();
    const { results } = await env.DB.prepare(`SELECT id FROM leads WHERE slack_sent_at IS NULL AND slack_attempts < ? AND created_at < ? AND (slack_tried_at IS NULL OR slack_tried_at < ?)
      ORDER BY created_at LIMIT 5`).bind(MAX_SLACK_ATTEMPTS, recently, recently).all();
    for (const waiting of results) if (!await sendToSlack(env, waiting.id)) return;
  } catch (error) {
    console.error('Could not update the Slack status of a request.', error);
  }
}

async function sendToSlack(env, id, corrected = false) {
  const row = await env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first();
  if (!row || row.slack_sent_at) return true;
  // Claim it first, so two visitors at once don't both send it.
  const claim = await env.DB.prepare('UPDATE leads SET slack_attempts = slack_attempts + 1, slack_tried_at = ? WHERE id = ? AND slack_attempts = ?')
    .bind(new Date().toISOString(), id, row.slack_attempts).run();
  if (claim.meta.changes !== 1) return true;
  try {
    const sent = await fetch(env.DEMO_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: escape(message(row, corrected)) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!sent.ok) throw new Error(`Webhook answered ${sent.status}`);
  } catch (error) {
    console.error(`Request ${id} is saved but Slack was not told.`, error);
    return false;
  }
  await env.DB.prepare('UPDATE leads SET slack_sent_at = ? WHERE id = ? AND email = ? AND phone = ? AND name = ?').bind(new Date().toISOString(), id, row.email, row.phone, row.name).run();
  return true;
}

// Email this request to the team through Resend. Unlike Slack, an email that still fails after a few quick tries isn't sent later.
async function sendEmail(env, id, corrected) {
  if (!env.RESEND_API_KEY || !env.LEADS_EMAIL_TO) {
    console.error(`RESEND_API_KEY or LEADS_EMAIL_TO is not set. Request ${id} is saved but no email was sent.`);
    return;
  }
  try {
    const row = await env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first();
    if (!row) return;
    const text = message({ ...row, slack_attempts: 0 }, corrected);
    const email = {
      from: env.LEADS_EMAIL_FROM || 'FirmVault website <onboarding@resend.dev>',
      to: [env.LEADS_EMAIL_TO],
      subject: [text.split(/[.\n]/)[0], row.name, row.firm || row.note].filter(Boolean).join(' - ').slice(0, 200),
      text,
    };
    // Lets the team press Reply to answer the visitor. Skipped for an unusual address, which could make Resend refuse the email.
    if (/^[\w.+-]+@[a-z\d-]+(\.[a-z\d-]+)+$/i.test(row.email)) email.reply_to = row.email;
    // The same key on every try, so a try that seemed to fail but didn't can't send the email twice.
    const key = crypto.randomUUID();
    for (let attempt = 1; ; attempt++) {
      let problem;
      try {
        const sent = await fetch(env.RESEND_API_URL || 'https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
          body: JSON.stringify(email),
          signal: AbortSignal.timeout(7_000),
        });
        if (sent.ok) return;
        problem = new Error(`Resend answered ${sent.status}`);
        // Other answers, such as a wrong key, won't change on another try.
        if (sent.status !== 429 && sent.status < 500) throw Object.assign(problem, { final: true });
      } catch (error) { problem = error; }
      if (problem.final || attempt >= MAX_EMAIL_ATTEMPTS) throw problem;
      await new Promise(done => setTimeout(done, attempt * 1000));
    }
  } catch (error) {
    console.error(`Request ${id} is saved but no email was sent.`, error);
  }
}

function message(row, corrected) {
  const fromChat = row.source === 'chat';
  const unfinished = !fromChat && !row.email;
  const lines = [unfinished ? `FirmVault ${row.enquiry} request started. If they finish, their firm and email will follow under the same lead ID.` : !fromChat ? `FirmVault ${row.enquiry} request${corrected ? ' corrected by the visitor. Use these details instead of the earlier ones.' : ''}` : row.note ? 'More details from a chat demo lead' : 'New lead from the FirmVault chat demo'];
  if (row.name) lines.push(`Name: ${row.name}`);
  if (row.firm) lines.push(`Firm: ${row.firm}`);
  lines.push(`${fromChat ? 'WhatsApp' : 'Mobile'}: ${row.phone}`);
  if (row.note) lines.push(`Name and firm: ${row.note}`);
  if (row.email) lines.push(`Email: ${row.email}`);
  if (!fromChat) lines.push(`Agreed to WhatsApp messages: ${row.whatsapp_consent ? 'Yes' : 'No. Call or email instead.'}`);
  if (row.firm_type) lines.push(`Firm type: ${row.firm_type}`);
  if (row.team_size) lines.push(`Team size: ${row.team_size}`);
  if (row.plan) lines.push(`Plan: ${row.plan}`);
  if (row.source && !fromChat) lines.push(`Sent from: ${row.source}`);
  if (row.slack_attempts > 0) lines.push(`Received: ${row.created_at} (delayed)`);
  lines.push(`Lead ID: ${row.id}`);
  return lines.join('\n');
}
