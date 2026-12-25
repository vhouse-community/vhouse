'use client';

import { useMcpEndpointState } from './use-mcp-endpoint';
import { useEffect, useRef, useState } from 'react';
import Link from "../ui/locale-link";
import { Tabs } from 'radix-ui';
import { ArrowUpRight, Bot, Check, Copy, FilePenLine, FolderOpen, FolderPlus, Link2, LoaderCircle, RefreshCw, Rocket, Trash2, X, ShieldCheck, Terminal, UserRound, type LucideIcon } from 'lucide-react';
import { api } from '../../lib/api';
import type { Maker } from '../../lib/types';
import { agentSetupPrompt, agentTasks, vhouseOnboardingPrompt, type AgentTask } from '../../lib/agent-tasks';
import { direction, translator } from '../../lib/locale';
import { Status, LoadError, isApiStatus, useResource } from './shared';
import { useFormats, useLocale, useTranslator } from '../ui/locale-provider';
import s from './agent.module.css';

type Connection = { id: string; name: string; expiresAt: string | null };
export type AgentDraft = { id: string; kind: string; status: string; agentName?: string; payload: Record<string, unknown>; revision: number; expiresAt: string; createdAt: string; result?: { url?: string } | null };
const requests: { key: AgentTask; icon: LucideIcon; summary: string }[] = [
  { key: 'deployment', icon: Rocket, summary: 'Get a free Cloudflare preview and a private link to claim it within 60 minutes.' },
  { key: 'project', icon: FolderPlus, summary: 'Turn your idea or repository into a project listing for review.' },
  { key: 'my_projects', icon: FolderOpen, summary: 'Review your projects and find details worth updating.' },
  { key: 'project_update', icon: FilePenLine, summary: 'Draft changes to a project description, images or links.' },
  { key: 'profile', icon: UserRound, summary: 'Refresh your bio, skills and collaboration interests.' },
  { key: 'project_delete', icon: Trash2, summary: 'Prepare a deletion request. You confirm it on V-House.' },
];

function RequestCard({ item, endpoint, selected }: { item: typeof requests[number]; endpoint: string; selected: boolean }) {
  const t = useTranslator();
  const dialog = useRef<HTMLDialogElement>(null);
  const { key, icon: Icon, summary } = item;
  const title = t(agentTasks[key].title);
  const prompt = endpoint ? agentSetupPrompt(key, endpoint, t) : '';
  return <article className={s.promptCard} data-selected={selected || undefined} data-task={key}>
    <h3><span className={s.promptIcon}><Icon size={19} aria-hidden /></span>{title}</h3>
    <p>{t(summary)}</p>
    <div className={s.requestActions}>
      <CopyButton value={prompt} compact label="Copy request" accessibleLabel={t('Copy request for {name}', { name: title })} />
      <button type="button" className={s.previewAction} aria-haspopup="dialog" disabled={!prompt}
        aria-label={t('View request for {name}', { name: title })} onClick={() => dialog.current?.showModal()}>{t('View text')}</button>
    </div>
    <dialog ref={dialog} className={s.requestDialog} aria-label={title}>
      <header><strong>{title}</strong><button type="button" className="icon-button" aria-label={t('Close')} onClick={() => dialog.current?.close()}><X size={18} aria-hidden /></button></header>
      <div tabIndex={0} dir="auto" className={s.requestText}>{prompt}</div>
      <CopyButton value={prompt} label="Copy request" />
    </dialog>
  </article>;
}

function OnboardingCard({ endpoint }: { endpoint: string }) {
  const t = useTranslator();
  const dialog = useRef<HTMLDialogElement>(null);
  const locale=useLocale();
  const [promptLanguage,setPromptLanguage]=useState<'en'|'fa'|'ru'>(locale);
  const prompt = vhouseOnboardingPrompt(endpoint,promptLanguage==='ru'?t:translator(promptLanguage),promptLanguage==='ru'?'ru':undefined);
  const title = t('Connect V-House and install the project skill');
  return <article className={s.promptCard} data-task="onboarding">
    <h3><span className={s.promptIcon}><Bot size={19} aria-hidden /></span>{title}</h3>
    <p>{t('One prompt connects your AI and guides you to install the project skill where supported. Quiet updates are off until you choose them. You stay in control of publishing.')}</p>
    <label className={s.promptLanguage}>{t('Prompt language')} <select value={promptLanguage} onChange={event=>setPromptLanguage(event.target.value as 'en'|'fa'|'ru')}><option value="en">English</option><option value="fa">فارسی</option><option value="ru">Русский</option></select></label>
    <div className={s.requestActions}>
      <CopyButton value={prompt} compact label="Copy onboarding prompt" />
      <button type="button" className={s.previewAction} aria-haspopup="dialog" disabled={!prompt} aria-label={t('View onboarding prompt')} onClick={() => dialog.current?.showModal()}>{t('View text')}</button>
    </div>
    <dialog ref={dialog} className={s.requestDialog} aria-label={title}>
      <header><strong>{title}</strong><button type="button" className="icon-button" aria-label={t('Close')} onClick={()=>dialog.current?.close()}><X size={18} aria-hidden /></button></header>
      <div tabIndex={0} dir="auto" className={s.requestText}>{prompt}</div>
      <CopyButton value={prompt} label="Copy onboarding prompt" />
    </dialog>
  </article>;
}

function CopyButton({ value, label, compact = false, iconOnly = false, accessibleLabel }: { value: string; label: string; compact?: boolean; iconOnly?: boolean; accessibleLabel?: string }) {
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
    <button className={iconOnly ? 'icon-button' : `button ${compact ? '' : 'primary'}`} type="button" disabled={!value} onClick={copy} aria-label={copied ? t('Copied') : accessibleLabel ?? t(label)} title={iconOnly ? accessibleLabel ?? t(label) : undefined}>
      {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}{!iconOnly && t(copied ? 'Copied' : label)}
    </button>
    <span className={s.copyFeedback} role="status">{copied && iconOnly ? t('Copied to clipboard.') : error}</span>
    {error && <textarea readOnly dir="auto" aria-label={t(label)} value={value} onFocus={event => event.currentTarget.select()} />}
  </div>;
}

const clientSetups = {
  codex: {
    label: 'Codex',
    snippet: (url: string) => `codex mcp add vhouse --url ${url}`,
    instruction: 'Run this in your terminal.',
    signIn: 'If the browser opens in a separate session, run codex mcp login vhouse --no-browser. Open the printed link in your browser and paste the final callback URL into the same terminal after approving.',
  },
  'claude-code': {
    label: 'Claude Code',
    snippet: (url: string) => `claude mcp add --transport http vhouse ${url}`,
    instruction: 'Run this in your terminal.',
    signIn: 'In Claude Code, open /mcp, select vhouse, and choose Authenticate.',
  },
  cursor: {
    label: 'Cursor',
    snippet: (url: string) => JSON.stringify({ mcpServers: { vhouse: { type: 'http', url } } }, null, 2),
    instruction: 'Add the vhouse entry to ~/.cursor/mcp.json.',
    signIn: 'Open the MCP settings in Cursor and connect to vhouse.',
  },
  'vs-code': {
    label: 'VS Code',
    snippet: (url: string) => JSON.stringify({ servers: { vhouse: { type: 'http', url } } }, null, 2),
    instruction: 'Add the vhouse entry to .vscode/mcp.json.',
    signIn: 'In VS Code, start vhouse from the MCP server list.',
  },
  claude: {
    label: 'Claude web / desktop',
    snippet: (url: string) => url,
    instruction: 'Open Settings → Connectors → Add custom connector and paste this address.',
    signIn: 'Choose Connect on the vhouse connector.',
  },
  other: {
    label: 'Other MCP client',
    snippet: (url: string) => url,
    instruction: 'Add a Streamable HTTP server with this address in your MCP client.',
    signIn: 'Start the connection from your MCP client.',
  },
};
function ClientSetup({ endpoint }: { endpoint: string }) {
  const t = useTranslator();
  const dir = direction(useLocale());

  return <Tabs.Root className={s.clientSetup} defaultValue="codex" dir={dir}>
    <Tabs.List className={s.clientTabs} aria-label={t('MCP client')}>
      {Object.entries(clientSetups).map(([id, setup]) => <Tabs.Trigger className={s.clientTab} key={id} value={id}>{t(setup.label)}</Tabs.Trigger>)}
    </Tabs.List>
    {Object.entries(clientSetups).map(([id, setup]) => {
      const snippet = endpoint ? setup.snippet(endpoint) : '';
      return <Tabs.Content className={s.clientContent} key={id} value={id}>
        <p>{t(setup.instruction)}</p>
        <div className={s.snippet}>
          <pre className={s.code} dir="ltr"><code>{snippet || t('Loading server address…')}</code></pre>
          <CopyButton value={snippet} label="Copy setup" compact />
        </div>
        <p>{t(setup.signIn)}</p>
        <p className={s.approvalNote}><ShieldCheck size={15} aria-hidden />{t('Sign in to vhouse, review the permissions, and allow the connection.')}</p>
      </Tabs.Content>;
    })}
  </Tabs.Root>;
}

export function McpSetup({ task }: { task?: string }) {
  const t = useTranslator(), f = useFormats();
  const [version, setVersion] = useState(0), [busyId, setBusyId] = useState<string | null>(null), [error, setError] = useState('');
  const {endpoint,failed,retry} = useMcpEndpointState();
  const connections = useResource<Connection[]>('/agent/connections', version);
  const drafts = useResource<AgentDraft[]>('/agent/drafts', version);
  const me = useResource<Maker | null>('/auth/me', version);
  const selectedKey: AgentTask | undefined = task && Object.hasOwn(agentTasks, task) ? task as AgentTask : undefined;
  const signInUrl = `/login?next=${encodeURIComponent(selectedKey ? `/mcp?task=${selectedKey}` : '/mcp')}`;
  const signedOut = isApiStatus(connections.error, 401);
  const pending = drafts.data?.filter(d => d.status === 'pending' && Date.parse(d.expiresAt) > Date.now()) ?? [];
  async function revoke(id: string) {
    setBusyId(id); setError('');
    try { await api(`/agent/connections/${encodeURIComponent(id)}`, { method: 'DELETE' }); setVersion(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Please try again.')); }
    finally { setBusyId(null); }
  }
  return <div className={`shell ${s.setupPage}`}>
    <header className={s.setupHeading}>
      <div>
        <h1>MCP</h1>
        <p>{t('Connect your AI assistant to V-House.')}</p>
      </div>
      <div className={s.setupActions}>
        <a className="button primary" href="#connect-agent"><Link2 size={16} aria-hidden />{t('Connect a client')}</a>
        <Link className="button" href="/mcp/drafts"><FilePenLine size={16} aria-hidden />{t('Review drafts')}{pending.length > 0 && <span className={s.count}>{f.formatNumber(pending.length)}</span>}</Link>
      </div>
    </header>

    <div className={s.workspace}>
      <section id="agent-tasks" className={s.setupSection} aria-labelledby="tasks-heading">
        <div className={s.setupSectionHeading} id="agent-request">
          <h2 id="tasks-heading">{t(selectedKey ? 'What would you like to do?' : 'One prompt to get started')}</h2>
          <p>{t(selectedKey ? 'Copy a request and send it to your assistant. Each request includes the setup instructions.' : 'Copy this prompt into your AI coding assistant. It connects V-House and guides you through project-level skill setup.')}</p>
        </div>
        {failed && <LoadError onRetry={retry}>{t('Could not verify the MCP server address. Retry before copying an onboarding prompt.')}</LoadError>}
        <div className={s.promptGrid}>
          {selectedKey ? requests.filter(item=>item.key===selectedKey).map(item => <RequestCard key={item.key} item={item} endpoint={endpoint} selected />) : <OnboardingCard endpoint={endpoint} />}
        </div>
      </section>

      <section className={s.capabilities} aria-labelledby="capabilities-heading">
        <h2 id="capabilities-heading">{t('MCP permissions')}</h2>
        <div><FolderPlus size={19} aria-hidden /><p>{t('Read your own projects and profile, public projects and community, and verified project analytics where supported.')}</p></div>
        <div><ShieldCheck size={19} aria-hidden /><p>{t('Review project and community changes before they go live. Private inbox and deployment require separate permission.')}</p></div>
        {me.data?.canUseAdminMcp && <div><Bot size={19} aria-hidden /><p><strong>{t('Admin MCP tools are active for your roles.')}</strong> {t('Your connected assistant can manage blog posts, articles, projects, users, roles, community moderation, newsletter, advertising, and subscriptions according to your role permissions.')}</p></div>}
      </section>

      <section className={s.setupSection} id="connect-agent" aria-labelledby="connect-heading">
        <div className={s.setupSectionHeading}>
          <h2 id="connect-heading"><Terminal size={22} strokeWidth={1.6} aria-hidden />{t('Connect a client')}</h2>
          <p>{t('Choose your client and connect with your vhouse account using OAuth.')}</p>
        </div>
        <div className={s.endpoint}>
          <div className={s.consoleHeading}><label htmlFor="mcp-endpoint">{t('MCP server address')}</label><span dir="ltr">Streamable HTTP</span></div>
          <div className={s.endpointControl}>
            <input id="mcp-endpoint" dir="ltr" readOnly value={endpoint} placeholder={t('Loading server address…')} />
            <CopyButton value={endpoint} label="Copy address" compact />
          </div>
        </div>
        <ClientSetup endpoint={endpoint} />
      </section>

      <section id="agent-connections" className={s.panel} aria-labelledby="connections-heading">
        <div className={s.managementHeading}>
          <h2 id="connections-heading">{t('Connected clients')}</h2>
          <button className="icon-button" type="button" onClick={() => setVersion(v => v + 1)} aria-label={t('Refresh connections')}><RefreshCw size={17} aria-hidden /></button>
        </div>
        {error && <Status error>{error}</Status>}
        {signedOut ? <div className={s.signedOut}><div><p>{t('Sign in to manage your connections.')}</p></div><Link className="button primary" href={signInUrl}>{t('Sign in')}</Link></div>
          : connections.error ? <LoadError onRetry={() => setVersion(v => v + 1)}>{connections.error instanceof Error ? connections.error.message : t('Please try again.')}</LoadError>
          : !connections.data ? <Status>{t('Loading…')}</Status>
          : !connections.data.length ? <div className={s.signedOut}><div><p>{t('Add vhouse to an MCP client and authorize it to see the connection here.')}</p></div><a className="button" href="#connect-agent">{t('Connect a client')}</a></div>
          : <table className={s.connectionsTable} aria-labelledby="connections-heading">
            <thead><tr><th scope="col">{t('MCP client')}</th><th scope="col">{t('Connection expiry')}</th><th scope="col">{t('Actions')}</th></tr></thead>
            <tbody>{connections.data.map(connection => <tr key={connection.id}>
              <td><bdi>{connection.name}</bdi></td>
              <td>{connection.expiresAt ? f.formatDate(connection.expiresAt) : t('Not set')}</td>
              <td><button className="button" type="button" disabled={busyId !== null} onClick={() => revoke(connection.id)}>
                {busyId === connection.id && <LoaderCircle size={15} aria-hidden />}{t(busyId === connection.id ? 'Disconnecting…' : 'Disconnect')}
              </button></td>
            </tr>)}</tbody>
          </table>}
      </section>

    </div>
  </div>;
}

export function DraftList({ drafts }: { drafts: AgentDraft[] }) {
  const t = useTranslator(), f = useFormats();
  return <div className={s.draftList}>{drafts.length ? drafts.map(d => {
    const title = typeof d.payload.name === 'string' ? d.payload.name : typeof d.payload.title === 'string' ? d.payload.title : t(`Agent action: ${d.kind}`);
    return <article className={s.draftRow} key={d.id}><span className={s.draftIcon}><FilePenLine size={18} strokeWidth={1.6} aria-hidden /></span><div><h3><Link href={`/mcp/drafts/${d.id}`}><bdi>{title}</bdi></Link></h3><p><span data-status={d.status}>{t(`Agent status: ${d.status}`)}</span><span> · {f.formatDate(d.createdAt)}</span></p><p className={s.draftAgent}><Bot size={13} aria-hidden />{t('Prepared by')} <bdi>{d.agentName ?? t('MCP client')}</bdi></p></div><ArrowUpRight size={16} className={s.directional} aria-hidden /></article>;
  }) : <Status>{t('No agent drafts yet.')}</Status>}</div>;
}
