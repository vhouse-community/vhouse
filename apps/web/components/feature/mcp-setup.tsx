'use client';

import { useMcpEndpointState } from './use-mcp-endpoint';
import { useEffect, useId, useRef, useState } from 'react';
import Link from "../ui/locale-link";
import { Tabs } from 'radix-ui';
import { ArrowUpRight, BookOpen, Bot, Check, ChevronDown, ClipboardPaste, Code2, Copy, FilePenLine, FolderOpen, FolderPlus, LoaderCircle, RefreshCw, Rocket, Trash2, X, ShieldCheck, Terminal, UserRound, type LucideIcon } from 'lucide-react';
import { api } from '../../lib/api';
import type { Maker } from '../../lib/types';
import { agentSetupPrompt, agentTasks, vhouseOnboardingPrompt, type AgentTask } from '../../lib/agent-tasks';
import { direction, translator, type Locale } from '../../lib/locale';
import { localePath } from '../../lib/locale-path';
import { FilterSelect } from "../ui/select";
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

function OnboardingCard({ endpoint, failed }: { endpoint: string; failed: boolean }) {
  const t = useTranslator();
  const [promptLanguage, setPromptLanguage] = useState<Locale>('en');
  const [expanded, setExpanded] = useState(false);
  const promptId = useId();
  const prompt = vhouseOnboardingPrompt(endpoint, translator(promptLanguage));
  return <div className={s.onboardingMain}>
    <article className={s.onboardingCard} data-task="onboarding" aria-labelledby="onboarding-heading">
      <div className={s.onboardingTop}>
        <h2 id="onboarding-heading">{t('One prompt to get started')}</h2>
      </div>
      <div className={s.onboardingActions}>
        <CopyButton value={prompt} label="Copy onboarding prompt" />
        <div className={s.languageControl}>
          <FilterSelect label={t('Prompt language')} value={promptLanguage}
            onChange={value => { if (value === 'en' || value === 'fa' || value === 'ru') setPromptLanguage(value); }}
            options={[['en','English'], ['fa','فارسی'], ['ru','Русский']]} />
        </div>
      </div>
      {prompt ? <>
        <div id={promptId} data-onboarding-prompt data-expanded={expanded} lang={promptLanguage} dir={direction(promptLanguage)} className={s.onboardingPrompt}>{prompt}</div>
        <button type="button" className={s.promptExpand} aria-expanded={expanded} aria-controls={promptId} onClick={() => setExpanded(value => !value)}>
          {t(expanded ? 'Collapse prompt' : 'Expand prompt')}<ChevronDown size={16} aria-hidden />
        </button>
      </> : !failed && <Status>{t('Loading server address…')}</Status>}
    </article>
    <p className={s.onboardingNote}>* {t('Connects V-House to your AI and enables its project skill where supported. You stay in control of what gets published.')}</p>
  </div>;
}

function CommunityExample() {
  const t = useTranslator();
  const video = useRef<HTMLVideoElement>(null);
  const [mediaMode, setMediaMode] = useState<'poster'|'video'|'fallback'>('poster');
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false, started = false, disposed = false;
    const fallback = () => {
      if (disposed || preference.matches || !started) return;
      element.pause();
      setMediaMode('fallback');
    };
    const sync = () => {
      if (preference.matches) {
        element.pause();
        if (element.currentTime) element.currentTime = 0;
        started = false;
        setMediaMode('poster');
      } else if (visible && !started) {
        started = true;
        // Some video engines decode VP9 but discard its transparency. Keep the
        // transparent poster visible until the actual decoded frame passes.
        void element.play().then(() => {
          if (disposed || preference.matches) { element.pause(); return; }
          const probe = document.createElement('canvas');
          probe.width = probe.height = 1;
          const context = probe.getContext('2d');
          if (!context || !element.videoWidth) { fallback(); return; }
          context.drawImage(element, 0, 0, 1, 1, 0, 0, 1, 1);
          if (context.getImageData(0, 0, 1, 1).data[3] < 16) setMediaMode('video');
          else fallback();
        }).catch(fallback);
      }
    };
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }, { threshold: .25 }) : undefined;
    if (observer) observer.observe(element); else { visible = true; sync(); }
    preference.addEventListener('change', sync);
    element.addEventListener('error', fallback);
    return () => { disposed = true; observer?.disconnect(); preference.removeEventListener('change', sync); element.removeEventListener('error', fallback); element.pause(); };
  }, []);
  return <aside className={s.communityExample} aria-labelledby="community-example">
    <div className={s.exampleHeader}>
      <div><strong id="community-example">{t('See how it works')}</strong><span>{t('Illustrative example')}</span></div>
    </div>
    <figure className={s.laptopDemo}>
      <div className={s.laptopFrame} data-media-mode={mediaMode} aria-hidden="true">
        <picture className={s.walkthroughPoster}>
          <source type="image/webp" srcSet={mediaMode === 'fallback' ? '/mcp-walkthrough-fallback.webp' : '/mcp-walkthrough.webp'} />
          <img src="/mcp-walkthrough-poster.png" alt="" width={960} height={600} />
        </picture>
        <video ref={video} className={s.walkthroughVideo} src="/mcp-walkthrough.webm" poster="/mcp-walkthrough.webp"
          muted playsInline preload="none" width={960} height={600} />
      </div>
      <figcaption>{t('Copy the prompt, paste it into your AI, send it, then sign in and approve.')}</figcaption>
    </figure>
    <p className={s.exampleNote}>{t('For example, after you connect and opt in, your AI could let you know about a new bug report and offer to prepare a reply. Notifications depend on your client.')}</p>
  </aside>;
}

function SetupSteps() {
  const t = useTranslator();
  const steps = [
    { icon: Copy, title: 'Copy the prompt', description: 'Choose your language and copy the single onboarding prompt.' },
    { icon: ClipboardPaste, title: 'Paste into your AI', description: 'Open the project in your AI client and send the prompt.' },
    { icon: ShieldCheck, title: 'Sign in and approve', description: 'Approve the sign-in started by your AI connector; no separate website setup.' },
  ];
  return <ol className={s.steps} aria-label={t('How to connect')}>
    {steps.map(({icon:Icon,title,description}, i) => <li key={title}>
      <span className={s.stepNumber} aria-hidden>{String(i + 1).padStart(2,'0')}<Icon size={15} /></span>
      <div><strong>{t(title)}</strong><p>{t(description)}</p></div>
    </li>)}
  </ol>;
}

function McpFaq() {
  const t = useTranslator();
  const items = [
    ["What is MCP?", "MCP (Model Context Protocol) is a standard connection between an AI assistant and other apps. V-House MCP gives a compatible assistant access to the V-House tools you authorize."],
    ["Which AI assistants can I use?", "Use a coding assistant or chat app that supports remote MCP and browser authorization. ChatGPT and Claude custom apps may depend on your plan and workspace settings. If your AI does not support MCP, you can still use V-House in the browser."],
    ["How do I connect and use the project skill?", "Your AI configures the connector and starts its own OAuth sign-in. Choose Google, GitHub or email where available, approve, and return to your AI. It verifies access before installing the English-language Skill where supported. Some clients require a session restart; ordinary website sign-in does not connect MCP."],
    ["Can my AI publish changes by itself?", "Ordinary project and community changes are prepared as drafts for your approval on V-House. Private inbox, deployment and other sensitive tools require separate permissions. Connecting alone does not authorize publishing."],
    ["Does connecting cost money?", "Connecting does not authorize purchases or paid hosting. Your AI client may have its own subscription, usage limits or token charges. Review its plan and any hosting costs before proceeding."],
    ["Will my AI stay up to date without interrupting me?", "The remote MCP server updates on V-House. Compatible clients can refresh tools and offer skill updates. Alerts are off by default; useful feedback, milestones and relevant launches require your opt-in, and background checks require client support and separate approval."],
    ["What if I cannot connect or want to disconnect?", "Retry server-address verification, confirm remote MCP support, then reconnect and complete browser authorization. To revoke access, sign in and select Disconnect under Connected clients. Revocation does not undo approved changes."],
  ];
  return <section className={s.faq} aria-labelledby="mcp-faq-heading">
    <h2 id="mcp-faq-heading">{t('Frequently asked questions')}</h2>
    <div className={s.faqItems}>
      {items.map(([question,answer]) => <details key={question}>
        <summary><span>{t(question)}</span><ChevronDown size={17} aria-hidden /></summary>
        <p>{t(answer)}</p>
      </details>)}
    </div>
  </section>;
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
  chatgpt: {
    label: 'ChatGPT',
    snippet: (url: string) => url,
    instruction: 'In ChatGPT, open Settings → Apps. Where custom MCP apps are available, enable developer mode in the advanced settings and create a custom app using this server address.',
    signIn: 'Connect the app and approve access in your browser. Custom app availability depends on your plan, workspace settings and admin permissions. Use another compatible client if unavailable.',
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
  const t = useTranslator(), f = useFormats(), locale = useLocale();
  const [version, setVersion] = useState(0), [busyId, setBusyId] = useState<string | null>(null), [error, setError] = useState('');
  const {endpoint,failed,retry} = useMcpEndpointState();
  const manualSetup = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const reveal = () => { if (window.location.hash === '#connect-agent' && manualSetup.current) manualSetup.current.open = true; };
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, []);
  function showManualSetup() { if (manualSetup.current) manualSetup.current.open = true; }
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
    <nav className={s.landingHeading} aria-label={t('MCP resources')}>
      <div className={s.headingLinks}>
        <Link href="/docs"><BookOpen size={17} aria-hidden />{t('Documentation')}</Link>
        <Link href="/mcp/drafts"><FilePenLine size={17} aria-hidden />{t('Review drafts')}{pending.length > 0 && <span className={s.count}>{f.formatNumber(pending.length)}</span>}</Link>
      </div>
    </nav>

    <div className={s.workspace}>
      <section id="agent-tasks" className={s.setupSection} aria-labelledby="tasks-heading">
        <div className={s.landingIntro} id="agent-request">
          <h1 id="tasks-heading">{selectedKey ? t('What would you like to do?') : <><span className={s.protocolMark} aria-hidden /><span>V-House MCP <span className={s.connectorLabel}>({t('Connector')})</span></span></>}</h1>
          {!selectedKey && <p className={s.landingTagline}>{t('Build your project. Stay connected to the community.')}</p>}
          <p>{t(selectedKey ? 'Copy a request and send it to your assistant. Each request includes the setup instructions.' : 'MCP (Model Context Protocol) lets your AI connect to other apps, like a plugin or connector. Launch projects, get feedback, and stay connected to the V-House community without leaving your AI.')}</p>
        </div>
        {failed && <LoadError onRetry={retry}>{t('Could not verify the MCP server address. Retry before copying an onboarding prompt.')}</LoadError>}
        {selectedKey ? <div className={s.promptGrid}>
          {requests.filter(item => item.key === selectedKey).map(item => <RequestCard key={item.key} item={item} endpoint={endpoint} selected />)}
          <Link href="/mcp#agent-request" className={s.textLink}>{t('Back to universal onboarding')}</Link>
        </div> : <>
          <div className={s.onboardingLayout}><OnboardingCard endpoint={endpoint} failed={failed} /><CommunityExample /></div>
          <SetupSteps />
        </>}
      </section>

      <section className={s.capabilities} aria-labelledby="capabilities-heading">
        <h2 id="capabilities-heading">{t('MCP permissions')}</h2>
        <div><FolderPlus size={19} aria-hidden /><p>{t('Read your own projects and profile, public projects and community, and verified project analytics where supported.')}</p></div>
        <div><ShieldCheck size={19} aria-hidden /><p>{t('Review project and community changes before they go live. Private inbox and deployment require separate permission.')}<a className={s.textLink} href={localePath('/mcp/access',locale)}>{t('MCP access')}</a></p></div>
        {me.data?.canUseAdminMcp && <div><Bot size={19} aria-hidden /><p><strong>{t('Administrator access is available for eligible roles; enable it separately when connecting.')}</strong> {t('MCP connections may perform administrative actions only with a separate administrator grant and current role permissions.')}</p></div>}
      </section>

      <section className={s.documentationLinks} aria-labelledby="docs-heading">
        <div>
          <h2 id="docs-heading"><BookOpen size={20} aria-hidden />{t('Explore the documentation')}</h2>
          <p>{t('Find setup guides, example prompts, every capability, the project skill and troubleshooting.')}</p>
        </div>
        <div className={s.docsActions}>
          <Link className="button" href="/mcp/docs">{t('MCP guide')} <ArrowUpRight size={15} className={s.directional} aria-hidden /></Link>
          <Link className="button" href="/docs">{t('All V-House docs')} <ArrowUpRight size={15} className={s.directional} aria-hidden /></Link>
        </div>
        <div className={s.agentDocs}><Code2 size={16} aria-hidden /><span>{t('For AI agents:')}</span><a href="/docs/llms.txt">llms.txt</a><a href="/docs/guide.md">{t('Markdown guide')}</a></div>
      </section>

      <details ref={manualSetup} className={s.manualSetup} id="connect-agent">
        <summary className={s.manualSummary}>
          <Terminal size={20} strokeWidth={1.6} aria-hidden />
          <div><strong>{t('Manual client setup')}</strong><span>{t('Choose your client and connect with your vhouse account using OAuth.')}</span></div>
          <ChevronDown size={18} className={s.manualChevron} aria-hidden />
        </summary>
        <div className={s.manualBody}>
        <div className={s.endpoint}>
          <div className={s.consoleHeading}><label htmlFor="mcp-endpoint">{t('MCP server address')}</label><span dir="ltr">Streamable HTTP</span></div>
          <div className={s.endpointControl}>
            <input id="mcp-endpoint" dir="ltr" readOnly value={endpoint} placeholder={t('Loading server address…')} />
            <CopyButton value={endpoint} label="Copy address" compact />
          </div>
        </div>
        <ClientSetup endpoint={endpoint} />
        </div>
      </details>

      <section id="agent-connections" className={s.panel} aria-labelledby="connections-heading">
        <div className={s.managementHeading}>
          <h2 id="connections-heading">{t('Connected clients')}</h2>
          <button className="icon-button" type="button" onClick={() => setVersion(v => v + 1)} aria-label={t('Refresh connections')}><RefreshCw size={17} aria-hidden /></button>
        </div>
        {error && <Status error>{error}</Status>}
        {signedOut ? <div className={s.signedOut}><div><p>{t('Sign in to manage your connections.')}</p></div><Link className="button primary" href={signInUrl}>{t('Sign in')}</Link></div>
          : connections.error ? <LoadError onRetry={() => setVersion(v => v + 1)}>{connections.error instanceof Error ? connections.error.message : t('Please try again.')}</LoadError>
          : !connections.data ? <Status>{t('Loading…')}</Status>
          : !connections.data.length ? <div className={s.signedOut}><div><p>{t('Add vhouse to an MCP client and authorize it to see the connection here.')}</p></div><a className="button" href="#connect-agent" onClick={showManualSetup}>{t('Connect a client')}</a></div>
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

      <McpFaq />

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
