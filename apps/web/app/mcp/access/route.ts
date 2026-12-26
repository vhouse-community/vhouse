import { randomBytes } from 'node:crypto';
import { getLocale } from '../../../lib/locale-server';
import { direction, translator } from '../../../lib/locale';
import { localePath } from '../../../lib/locale-path';

// Credentials must never be shown in the tracked React document. A route handler
// returns a fresh, first-party-only HTML document outside the shared app layout.
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const strings = [
  'MCP access','Project and community access','Deployment access','Private inbox access','Administrator access',
  'No MCP scopes granted','Connection expiry','Not set','Disconnect','No OAuth connections yet','Refresh connections',
  'Key status','Revoked','Active','Expired','Expires','Last used','Never','Revoke API key','No API keys yet','Newer keys','Older keys',
  'Administrator grant is inactive because your current role does not permit it.',
  'Disconnect this OAuth client? Its access and refresh tokens will stop working.','Revoke this API key? It will stop working immediately.',
  'Access revoked','Please try again.','Loading…','Reveal key','Hide key','Copy key','Copied','Key copied.',
  'Copy is unavailable. Select and copy the key manually.','Your session changed. Review the current account before creating a key.',
  'The key receipt was cleared to protect your credentials. Revoke the unused key if you did not save it.','Account',
] as const;

export async function GET() {
  const locale=await getLocale(),translate=translator(locale),t=(value:string)=>escape(translate(value));
  const nonce=randomBytes(24).toString('base64');
  const labels=escape(JSON.stringify(Object.fromEntries(strings.map(key=>[key,translate(key)]))));
  const setup=escape(localePath('/mcp',locale));
  const signIn=escape(localePath('/login?next='+encodeURIComponent(localePath('/mcp/access',locale)),locale));
  const html=`<!doctype html>
<html lang="${locale}" dir="${direction(locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${t('MCP access')} · vhouse</title><link rel="stylesheet" href="/mcp-access.css"></head>
<body><main data-labels="${labels}">
<header><a href="${setup}" class="back">vhouse · ${t('MCP setup')}</a><h1>${t('MCP access')}</h1><p>${t('Review OAuth connections and manage named API keys. Choose only the access your assistant needs.')}</p></header>
<p id="notice" role="status" aria-live="polite">${t('Loading…')}</p><p id="error" role="alert" hidden></p>
<section id="signed-out" hidden><p>${t('Sign in to manage your connections.')}</p><a class="button primary" href="${signIn}">${t('Sign in')}</a></section>
<div id="signed-in" hidden>
<p class="account"><strong>${t('Account')}:</strong> <bdi id="account"></bdi></p>
<section aria-labelledby="oauth-access-heading"><div class="heading"><h2 id="oauth-access-heading">${t('Connected clients')}</h2><button id="refresh" type="button">${t('Refresh connections')}</button></div>
<p>${t('OAuth is recommended. Client names are supplied by the connected app; they are not verified identities.')}</p><ul id="connections" class="records"></ul></section>
<section aria-labelledby="create-key-heading"><h2 id="create-key-heading">${t('Create a named API key')}</h2>
<p>${t('Use keys only for clients that support a secure Authorization header. Keys expire after 90 days. Make a separate key per client and revoke unused keys.')}</p>
<form id="key-form" autocomplete="off"><label for="mcp-key-name">${t('API key name')}</label><input id="mcp-key-name" name="name" required maxlength="80">
<fieldset><legend>${t('Permissions')}</legend><p><strong>${t('Project and community access')}</strong> — ${t('Read and prepare drafts. Ordinary public changes require browser approval.')}</p>
<label><input type="checkbox" name="allowDeployments"><span><strong>${t('Deployment access')}</strong><br>${t('Hosting actions may consume credits. Enable only for deployment tasks.')}</span></label>
<label><input type="checkbox" name="allowInbox"><span><strong>${t('Private inbox access')}</strong><br>${t('Read your private notifications; marking one read still requires browser approval.')}</span></label>
<label id="admin-option" hidden><input type="checkbox" name="allowAdmin" disabled><span><strong>${t('Administrator access')}</strong><br>${t('Role-permitted admin actions may apply immediately. Enable only for trusted administration clients.')}</span></label>
</fieldset><button class="primary" id="create" type="submit">${t('Create API key')}</button></form>
<div id="receipt" class="receipt" hidden><strong>${t('Your API key is shown once')}</strong><p>${t('Copy it into your trusted MCP client’s secure credential settings. Do not paste it into chat, source code or public configuration. After closing this notice, the full key cannot be retrieved.')}</p>
<div id="revealed" hidden><label for="one-time-mcp-key">${t('New API key')}</label><input id="one-time-mcp-key" type="text" readonly autocomplete="off" spellcheck="false" dir="ltr"></div>
<div class="controls"><button id="reveal" type="button">${t('Reveal key')}</button><button id="copy" class="primary" type="button">${t('Copy key')}</button><button id="dismiss" type="button">${t('I saved the key — close')}</button></div><p id="receipt-status" role="status" aria-live="polite"></p></div>
</section>
<section aria-labelledby="keys-heading"><h2 id="keys-heading">${t('Existing API keys')}</h2><ul id="keys" class="records"></ul><div class="controls"><button id="newer" type="button" hidden>${t('Newer keys')}</button><button id="older" type="button" hidden>${t('Older keys')}</button></div></section>
</div><noscript>${t('Please try again.')}</noscript></main>
<script nonce="${nonce}" src="/mcp-access.js" defer></script></body></html>`;
  return new Response(html,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; worker-src 'none'`,
    'Cross-Origin-Opener-Policy':'same-origin','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',
  }});
}
