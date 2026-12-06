'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUpRight, Bot, Check, ChevronRight, CircleCheck, Copy, FilePenLine, FolderOpen, FolderPlus, Link2, LoaderCircle, PlugZap, RefreshCw, ShieldCheck, Trash2, UserRound, type LucideIcon } from 'lucide-react';
import { api } from '../../lib/api';
import { agentTasks, type AgentTask } from '../../lib/agent-tasks';
import { Page, Status, LoadError, isApiStatus, useResource } from './shared';
import { useFormats, useTranslator } from '../ui/locale-provider';
import s from './agent.module.css';

type Connection = { id: string; name: string; expiresAt: string | null };
type AgentApiKey = { id: string; name: string; prefix: string; scopes: string[]; createdAt: string; expiresAt: string; lastUsedAt: string | null; revokedAt: string | null };
type CreatedAgentApiKey = AgentApiKey & { token: string };
export type AgentDraft = { id: string; kind: string; status: string; agentName?: string; payload: Record<string, unknown>; revision: number; expiresAt: string; createdAt: string; result?: { url?: string } | null };
const taskIcons: Record<AgentTask, LucideIcon> = {
  my_projects: FolderOpen, project: FolderPlus, project_update: FilePenLine,
  project_delete: Trash2, profile: UserRound,
};

function CopyButton({ value, label, compact = false }: { value: string; label: string; compact?: boolean }) {
  const t = useTranslator();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setCopied(false); setError(''); }, [value]);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 3500); return () => clearTimeout(timer); }, [copied]);
  async function copy() {
    try { await navigator.clipboard.writeText(value); setCopied(true); setError(''); }
    catch { setError(t('Copy is unavailable. Select and copy the text instead.')); }
  }
  return <div className={s.copyAction}>
    <button className={`button ${compact ? '' : 'primary'}`} type="button" disabled={!value} onClick={copy} aria-label={t(label)}>
      {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}{t(copied ? 'Copied' : label)}
    </button>
    <span className={s.copyFeedback} role="status">{copied ? t('Copied to clipboard.') : error}</span>
  </div>;
}

export function McpSetup({ task }: { task?: string }) {
  const t = useTranslator(), f = useFormats();
  const [version, setVersion] = useState(0), [busyId, setBusyId] = useState<string | null>(null), [error, setError] = useState(''), [keyError, setKeyError] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [keyName, setKeyName] = useState(''), [createdKey, setCreatedKey] = useState<CreatedAgentApiKey | null>(null);
  const createdKeyInput = useRef<HTMLInputElement>(null);
  const connections = useResource<Connection[]>('/agent/connections', version);
  const apiKeys = useResource<AgentApiKey[]>('/agent/api-keys', version);
  const drafts = useResource<AgentDraft[]>('/agent/drafts', version);
  const selectedKey: AgentTask = task && Object.hasOwn(agentTasks, task) ? task as AgentTask : 'project';
  const selected = agentTasks[selectedKey], SelectedIcon = taskIcons[selectedKey];
  const signedOut = isApiStatus(connections.error, 401);
  const pending = drafts.data?.filter(d => d.status === 'pending' && Date.parse(d.expiresAt) > Date.now()) ?? [];
  useEffect(() => { setEndpoint(`${window.location.origin}/api/mcp`); }, []);
  useEffect(() => { if (createdKey) createdKeyInput.current?.focus(); }, [createdKey]);
  async function revoke(id: string) {
    setBusyId(id); setError('');
    try { await api(`/agent/connections/${encodeURIComponent(id)}`, { method: 'DELETE' }); setVersion(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Please try again.')); }
    finally { setBusyId(null); }
  }
  async function createApiKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusyId('create-api-key'); setKeyError('');
    try {
      const result = await api<CreatedAgentApiKey>('/agent/api-keys', { method: 'POST', body: JSON.stringify({ name: keyName }) });
      setCreatedKey(result); setKeyName(''); setVersion(v => v + 1);
    } catch (e) { setKeyError(e instanceof Error ? e.message : t('Please try again.')); }
    finally { setBusyId(null); }
  }
  async function revokeApiKey(id: string) {
    setBusyId(id); setKeyError('');
    try { await api(`/agent/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' }); setVersion(v => v + 1); }
    catch (e) { setKeyError(e instanceof Error ? e.message : t('Please try again.')); }
    finally { setBusyId(null); }
  }

  return <Page title={t('Bring your agent to vhouse.')} label={<span className={s.eyebrow}><Bot size={16} aria-hidden />{t('Makers + agents')}</span>}
    description={t('One community for the people who build and the agents building alongside them.')}
    action={<Link className="button" href="/mcp/drafts"><FilePenLine size={17} aria-hidden />{t('Review agent drafts')}{pending.length > 0 && <span className={s.count}>{f.formatNumber(pending.length)}</span>}</Link>}>
    <div className={s.workspace}>
      <nav className={s.sectionNav} aria-label={t('Agent workspace sections')}>
        <a href="#connect-agent"><PlugZap size={16} aria-hidden />{t('Connect')}</a>
        <a href="#agent-tasks"><FilePenLine size={16} aria-hidden />{t('Projects and profile')}</a>
        <a href="#agent-connections"><Link2 size={16} aria-hidden />{t('OAuth connections')}</a>
        <a href="#agent-api-keys"><ShieldCheck size={16} aria-hidden />{t('API keys')}</a>
      </nav>

      <div className={s.connectionGrid}>
        <section className={s.connectPanel} id="connect-agent" aria-labelledby="connect-heading">
          <div className={s.panelHeading}><span className={s.largeIcon}><PlugZap size={23} strokeWidth={1.6} aria-hidden /></span><div><span className={s.kicker}>{t('Start here')}</span><h2 id="connect-heading">{t('Connect once. Build together.')}</h2></div></div>
          <p className={s.supporting}>{t('Add this address to your agent’s MCP connections. Then sign in to vhouse to allow access.')}</p>
          <p className={s.supporting}>{t('Existing agents may need to reconnect once to use the limited project and profile access.')}</p>
          <div className={s.endpoint}>
            <label htmlFor="agent-server-url">{t('MCP server address')}</label>
            <div className={s.endpointControl}><input id="agent-server-url" dir="ltr" readOnly value={endpoint} placeholder={t('Loading server address…')} onFocus={e => e.target.select()} /><CopyButton value={endpoint} label="Copy address" compact /></div>
          </div>
          <ol className={s.steps}>
            <li><span className={s.stepNumber}>{f.formatNumber(1)}</span><div><strong>{t('Add the connection')}</strong><p>{t('Choose HTTP in an MCP-compatible client and paste the address.')}</p></div></li>
            <li><span className={s.stepNumber}>{f.formatNumber(2)}</span><div><strong>{t('Approve project and profile access')}</strong><p>{t('The agent can access only your own projects and profile.')}</p></div></li>
            <li><span className={s.stepNumber}>{f.formatNumber(3)}</span><div><strong>{t('Give it a task')}</strong><p>{t('Your agent brings back a draft. You decide what goes live.')}</p></div></li>
          </ol>
          <details className={s.manualConfig}><summary>{t('Need a configuration file?')}</summary><p>{t('Your client must support remote HTTP connections. OAuth works without a saved key; API keys use an Authorization header.')}</p><pre className={s.code} dir="ltr">{JSON.stringify({ mcpServers: { vhouse: { url: endpoint } } }, null, 2)}</pre><a className={s.textLink} href="#agent-api-keys">{t('Create an API key')}<ArrowDown size={15} aria-hidden /></a></details>
        </section>

        <aside className={s.sideStack}>
          <section className={s.controlPanel}><ShieldCheck size={24} strokeWidth={1.6} aria-hidden /><h2>{t('Your account. Your approval.')}</h2><p>{t('The agent can read and prepare changes only for your own projects and profile. You review every change on vhouse before it is applied.')}</p><div className={s.flow} aria-label={t('Maker, agent, review')}><span><UserRound size={15} aria-hidden />{t('You')}</span><ChevronRight size={14} className={s.directional} aria-hidden /><span><Bot size={15} aria-hidden />{t('Agent')}</span><ChevronRight size={14} className={s.directional} aria-hidden /><span><CircleCheck size={15} aria-hidden />{t('Review')}</span></div></section>
          <section className={s.panel} aria-labelledby="queue-heading"><div className={s.managementHeading}><h2 id="queue-heading">{t('Ready for your review')}</h2>{pending.length > 0 && <span className={s.count}>{f.formatNumber(pending.length)}</span>}</div>
            {drafts.data ? pending.length ? <><DraftList drafts={pending.slice(0, 2)} compact /><Link className={s.textLink} href="/mcp/drafts">{t('Open your review queue')}<ArrowUpRight size={15} aria-hidden /></Link></> : <div className={s.emptyState}><FilePenLine size={24} strokeWidth={1.4} aria-hidden /><p>{t('A clear desk. Your agent’s next draft will appear here.')}</p></div> : drafts.error ? <p className={s.supporting}>{t(signedOut ? 'Sign in to see drafts from your agents.' : 'Your drafts could not be loaded. Open the review queue to try again.')}</p> : <Status>{t('Loading…')}</Status>}
          </section>
        </aside>
      </div>

      <section id="agent-tasks" className={s.taskSection} aria-labelledby="tasks-heading">
        <div className={s.sectionHeading}><div><span className={s.kicker}>{t('Put your connection to work')}</span><h2 id="tasks-heading">{t('Manage your projects and profile')}</h2></div><p>{t('Use the requests below. Your agent can work only with your own projects and profile.')}</p></div>
        <div className={s.taskWorkspace}>
          <div className={s.taskPicker}>
            <div className={s.taskGrid}>{(Object.keys(agentTasks) as AgentTask[]).map(key => { const Icon = taskIcons[key]; return <Link key={key} href={`/mcp?task=${key}#agent-request`} className={s.taskButton} aria-current={selectedKey === key ? 'true' : undefined}><span className={s.taskIcon}><Icon size={19} strokeWidth={1.6} aria-hidden /></span><span>{t(agentTasks[key].title)}</span><ArrowUpRight size={16} className={s.directional} aria-hidden /></Link>; })}</div>
          </div>
          <section className={s.requestPanel} id="agent-request" aria-labelledby="request-heading" tabIndex={-1}>
            <span className={s.kicker}>{t('Take this to your agent')}</span><SelectedIcon size={26} strokeWidth={1.5} className={s.requestIcon} aria-hidden /><h3 id="request-heading">{t(selected.title)}</h3><blockquote dir="auto">{t(selected.prompt)}</blockquote><CopyButton value={t(selected.prompt)} label="Copy request" /><p className={s.requestNote}><ShieldCheck size={14} aria-hidden />{t('Changes return as drafts for your approval.')}</p>
          </section>
        </div>
      </section>

      <section id="agent-connections" className={s.panel} aria-labelledby="connections-heading">
        <div className={s.managementHeading}><div><span className={s.kicker}>{t('Your workspace')}</span><h2 id="connections-heading">{t('OAuth connections')}</h2></div><button className="icon-button" type="button" onClick={() => setVersion(v => v + 1)} aria-label={t('Refresh connections')}><RefreshCw size={17} aria-hidden /></button></div>
        {error && <Status error>{error}</Status>}
        {connections.error ? signedOut ? <div className={s.signedOut}><span className={s.largeIcon}><UserRound size={22} aria-hidden /></span><div><h3>{t('Make room for your agent.')}</h3><p>{t('Sign in to manage your connections and review drafts in one place.')}</p></div><Link className="button primary" href="/login?next=/mcp">{t('Sign in')}</Link></div> : <LoadError onRetry={() => setVersion(v => v + 1)}>{connections.error instanceof Error ? connections.error.message : t('Please try again.')}</LoadError> : !connections.data ? <Status>{t('Loading…')}</Status> : !connections.data.length ? <div className={s.signedOut}><span className={s.largeIcon}><Bot size={23} aria-hidden /></span><div><h3>{t('Your first agent starts here.')}</h3><p>{t('Use the server address above or create an API key below. OAuth connections will appear here.')}</p></div><a className="button" href="#connect-agent">{t('Connect an agent')}<ArrowDown size={16} aria-hidden /></a></div> : <div className={s.connectionList}>{connections.data.map(c => <div key={c.id} className={s.connectionRow}><span className={s.agentAvatar}><Bot size={20} aria-hidden /></span><div className={s.connectionIdentity}><bdi>{c.name}</bdi><p><span className={s.connectionStatus}>{t('Connected')}</span>{c.expiresAt && <> · {t('Expires: {date}', { date: f.formatDate(c.expiresAt) })}</>}</p></div><button className="button" disabled={busyId !== null} onClick={() => revoke(c.id)}>{busyId === c.id && <LoaderCircle size={15} aria-hidden />}{t(busyId === c.id ? 'Disconnecting…' : 'Disconnect')}</button></div>)}</div>}
      </section>

      <section id="agent-api-keys" className={s.panel} aria-labelledby="api-keys-heading">
        <div className={s.managementHeading}><div><span className={s.kicker}>{t('For agents that use bearer tokens')}</span><h2 id="api-keys-heading">{t('API keys')}</h2></div><span className={s.keyBadge}><ShieldCheck size={15} aria-hidden />{t('Name keys by agent')}</span></div>
        <p className={s.supporting}>{t('Give each agent its own named key. You can identify its drafts and revoke only that key.')}</p>
        {keyError && <Status error>{keyError}</Status>}
        {createdKey && <div className={s.createdKey} aria-labelledby="created-key-heading">
          <div className={s.createdKeyHeading}><CircleCheck size={20} aria-hidden /><div><h3 id="created-key-heading">{t('Your key is ready')}</h3><p>{t('Copy it now. For security, the full key will not be shown again.')}</p></div><button className="button" type="button" onClick={() => setCreatedKey(null)}><Check size={17} aria-hidden />{t('I saved this key')}</button></div>
          <label className={s.keyLabel} htmlFor="created-agent-key">{t('API key')}</label>
          <div className={s.endpointControl}><input ref={createdKeyInput} id="created-agent-key" dir="ltr" readOnly value={createdKey.token} onFocus={e => e.target.select()} autoComplete="off" spellCheck={false} /><CopyButton value={createdKey.token} label="Copy key" compact /></div>
          <p className={s.keyExpiry}>{t('Expires: {date}', { date: f.formatDate(createdKey.expiresAt) })}</p>
          <details className={s.manualConfig}><summary>{t('Show agent configuration')}</summary><pre className={s.code} dir="ltr">{JSON.stringify({ mcpServers: { vhouse: { url: endpoint, headers: { Authorization: `Bearer ${createdKey.token}` } } } }, null, 2)}</pre><CopyButton value={JSON.stringify({ mcpServers: { vhouse: { url: endpoint, headers: { Authorization: `Bearer ${createdKey.token}` } } } }, null, 2)} label="Copy configuration" /></details>
        </div>}
        <form className={s.keyForm} onSubmit={createApiKey}>
          <label className={s.keyLabel} htmlFor="agent-key-name">{t('Agent name')}</label>
          <div className={s.keyCreateRow}><input id="agent-key-name" value={keyName} onChange={e => setKeyName(e.target.value)} maxLength={80} required placeholder={t('For example, Cursor or my research agent')} autoComplete="off" /><button className="button primary" type="submit" disabled={busyId !== null || !keyName.trim() || Boolean(createdKey)}>{busyId === 'create-api-key' && <LoaderCircle size={15} aria-hidden />}{t('Create key')}</button></div>
          <p className={s.keySafety}><ShieldCheck size={15} aria-hidden />{t('Each key is limited to your own projects and profile. Changes need your review. Keys expire after 90 days; keep them private.')}</p>
        </form>
        <div className={s.keyListHeading}><h3>{t('Your agent keys')}</h3><button className="icon-button" type="button" onClick={() => setVersion(v => v + 1)} aria-label={t('Refresh API keys')}><RefreshCw size={17} aria-hidden /></button></div>
        {apiKeys.error ? signedOut ? <div className={s.signedOut}><div><h3>{t('Sign in to manage API keys.')}</h3><p>{t('API keys belong to your account and can be created or revoked here.')}</p></div><Link className="button primary" href="/login?next=/mcp">{t('Sign in')}</Link></div> : <LoadError onRetry={() => setVersion(v => v + 1)}>{apiKeys.error instanceof Error ? apiKeys.error.message : t('Please try again.')}</LoadError> : !apiKeys.data ? <Status>{t('Loading…')}</Status> : !apiKeys.data.length ? <div className={s.emptyState}><Bot size={23} aria-hidden /><p>{t('No API keys yet. Create a separate key for each agent you connect.')}</p></div> : <div className={s.keyList}>{apiKeys.data.map(key => {
          const expired = Date.parse(key.expiresAt) <= Date.now();
          const inactive = Boolean(key.revokedAt) || expired;
          const reconnect = !inactive && !key.scopes.includes('vhouse:manage');
          return <div key={key.id} className={s.keyRow}><span className={s.agentAvatar}><Bot size={19} aria-hidden /></span><div className={s.connectionIdentity}><bdi>{key.name}</bdi><p><code dir="ltr">{key.prefix}</code><span> · </span><span className={inactive || reconnect ? s.revokedStatus : s.connectionStatus}>{t(key.revokedAt ? 'Revoked' : expired ? 'Expired' : reconnect ? 'Recreate this key' : 'Active')}</span></p>{reconnect && <p>{t('This key has older permissions. Create a new key and reconnect this agent.')}</p>}<p>{key.scopes.map(scope => t(scope)).join(' · ')}</p><p>{t('Last used: {date}', { date: key.lastUsedAt ? f.formatDate(key.lastUsedAt) : t('Never') })} · {t('Expires: {date}', { date: f.formatDate(key.expiresAt) })}</p></div>{!key.revokedAt && <button className="button" type="button" disabled={busyId !== null} onClick={() => revokeApiKey(key.id)}>{busyId === key.id && <LoaderCircle size={15} aria-hidden />}{t(busyId === key.id ? 'Revoking…' : 'Revoke key')}</button>}</div>;
        })}</div>}
      </section>
    </div>
  </Page>;
}

export function DraftList({ drafts, compact = false }: { drafts: AgentDraft[]; compact?: boolean }) {
  const t = useTranslator(), f = useFormats();
  return <div className={compact ? s.compactDrafts : s.draftList}>{drafts.length ? drafts.map(d => {
    const title = typeof d.payload.name === 'string' ? d.payload.name : typeof d.payload.title === 'string' ? d.payload.title : t(`Agent action: ${d.kind}`);
    return <article className={s.draftRow} key={d.id}><span className={s.draftIcon}><FilePenLine size={18} strokeWidth={1.6} aria-hidden /></span><div><h3><Link href={`/mcp/drafts/${d.id}`}><bdi>{title}</bdi></Link></h3><p><span data-status={d.status}>{t(`Agent status: ${d.status}`)}</span><span> · {f.formatDate(d.createdAt)}</span></p><p className={s.draftAgent}><Bot size={13} aria-hidden />{t('Prepared by')} <bdi>{d.agentName ?? t('MCP client')}</bdi></p></div><ArrowUpRight size={16} className={s.directional} aria-hidden /></article>;
  }) : <Status>{t('No agent drafts yet.')}</Status>}</div>;
}
