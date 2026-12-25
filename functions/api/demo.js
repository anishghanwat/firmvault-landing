// Cloudflare Pages Function: POST /api/demo
// Sends each demo request to a Slack-compatible incoming webhook.
// Set DEMO_WEBHOOK_URL as an encrypted variable in the Pages project settings.
const LIMITS = { name: 100, firm: 150, phone: 20, email: 254, type: 60, team: 10, whatsapp: 3, plan: 120, enquiry: 20, source: 20, note: 200 };
const reply = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return reply(403, { ok: false });

  let input;
  try { input = await request.json(); } catch { return reply(400, { ok: false }); }
  if (!input || typeof input !== 'object') return reply(400, { ok: false });
  // Only bots fill in the hidden field. Answer as normal so they don't retry.
  if (input.website) return reply(200, { ok: true });

  const lead = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    lead[key] = String(input[key] ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  }
  const digits = lead.phone.replace(/\D/g, '').length;
  // The chat demo asks for a number first, then a name and firm as a follow-up.
  const fromChat = lead.source === 'chat';
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email);
  if ((!fromChat && (!lead.name || !lead.firm || !emailOk)) || digits < 10 || digits > 15) return reply(400, { ok: false });
  if (!env.DEMO_WEBHOOK_URL) {
    console.error('DEMO_WEBHOOK_URL is not set, so a demo request was not delivered.');
    return reply(503, { ok: false });
  }

  const title = !fromChat ? `New FirmVault ${lead.enquiry || 'demo'} request` : lead.note ? 'More details from a chat demo lead' : 'New lead from the FirmVault chat demo';
  const lines = [title];
  if (lead.name) lines.push(`Name: ${lead.name}`);
  if (lead.firm) lines.push(`Firm: ${lead.firm}`);
  lines.push(`${fromChat ? 'WhatsApp' : 'Mobile'}: ${lead.phone}`);
  if (lead.note) lines.push(`Name and firm: ${lead.note}`);
  if (lead.email) lines.push(`Email: ${lead.email}`);
  if (!fromChat) lines.push(`Agreed to WhatsApp messages: ${lead.whatsapp === 'Yes' ? 'Yes' : 'No. Call or email instead.'}`);
  if (lead.type) lines.push(`Firm type: ${lead.type}`);
  if (lead.team) lines.push(`Team size: ${lead.team}`);
  if (lead.plan) lines.push(`Plan: ${lead.plan}`);
  if (lead.source && !fromChat) lines.push(`Sent from: ${lead.source}`);
  try {
    const sent = await fetch(env.DEMO_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: escape(lines.join('\n')) }),
    });
    if (!sent.ok) throw new Error(`Webhook answered ${sent.status}`);
  } catch (error) {
    console.error('Demo request was not delivered.', error);
    return reply(502, { ok: false });
  }
  return reply(200, { ok: true });
}
