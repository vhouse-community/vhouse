'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Check, ChevronDown, Copy, KeyRound, LoaderCircle, ShieldCheck, Terminal } from 'lucide-react';
import { ApiError, api } from '../../lib/api';
import { useTranslator } from '../ui/locale-provider';
import { agentTasks, type AgentTask } from '../../lib/agent-tasks';
import s from './agent.module.css';

type CreatedAgentApiKey = { id: string; token: string };

export function AgentHint({ task }: { task: AgentTask }) {
  const t = useTranslator();
  const titleId = useId();
  const pathname = usePathname() ?? '/';
  const copyButton = useRef<HTMLButtonElement>(null);
  const [feedback, setFeedback] = useState<'copied' | 'error' | null>(null);
  const [endpoint, setEndpoint] = useState('');
  const [createdKey, setCreatedKey] = useState<CreatedAgentApiKey | null>(null);
  const [creating, setCreating] = useState(false);
  const [keyError, setKeyError] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const prompt = t(agentTasks[task].prompt);
  const domain = endpoint ? new URL(endpoint).origin : '';
  const completePrompt = [
    `${t('Domain')}: ${domain || t('Loading server address…')}`,
    `${t('MCP server address')}: ${endpoint || t('Loading server address…')}`,
    `${t('API key')}: ${createdKey?.token || t('Create a key below to add it here')}`,
    t('Use this key as a Bearer token in the Authorization header.'),
    prompt,
  ].join('\n\n');
  const ready = Boolean(createdKey && endpoint);

  useEffect(() => { setEndpoint(`${window.location.origin}/api/mcp`); }, []);
  useEffect(() => { setFeedback(null); setKeyError(''); }, [prompt]);
  useEffect(() => { if (ready) copyButton.current?.focus(); }, [createdKey?.id, endpoint, ready]);
  useEffect(() => { if (!feedback) return; const timer = setTimeout(() => setFeedback(null), 4000); return () => clearTimeout(timer); }, [feedback]);

  async function createKey() {
    setCreating(true);
    setKeyError('');
    setNeedsSignIn(false);
    try {
      const key = await api<CreatedAgentApiKey>('/agent/api-keys', {
        method: 'POST',
        body: JSON.stringify({ name: t('Vhouse agent setup') }),
      });
      setCreatedKey(key);
      setFeedback(null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setNeedsSignIn(true);
      else setKeyError(error instanceof Error ? error.message : t('Please try again.'));
    } finally {
      setCreating(false);
    }
  }

  async function copy() {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(completePrompt);
      setFeedback('copied');
    } catch {
      setFeedback('error');
    }
  }

  return <aside className={s.hint} aria-labelledby={titleId}>
    <div className={s.hintIntro}>
      <span className={s.hintMark} aria-hidden><Terminal size={20} strokeWidth={1.5} /></span>
      <div className={s.hintIdentity}><span className={s.hintEyebrow}>{t('You + your agent')}</span><h2 id={titleId}>{t(agentTasks[task].title)}</h2></div>
      <Link className={s.hintConnect} href={`/mcp?task=${task}`}>{t('Connect your agent')}<ArrowUpRight size={15} className={s.directional} aria-hidden /></Link>
    </div>
    <details className={s.hintDetails} onToggle={() => setFeedback(null)}>
      <summary><Copy size={14} aria-hidden /><span>{t('Get a ready-to-use request')}</span><ChevronDown size={16} className={s.hintChevron} aria-hidden /></summary>
      <div className={s.hintRequest}>
        <p className={s.hintPrompt} dir="auto">{completePrompt}</p>
        <div className={s.hintRequestActions}>
          {ready ? <>
            <button ref={copyButton} type="button" className="button primary" onClick={copy}>{feedback === 'copied' ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}{t(feedback === 'copied' ? 'Copied' : 'Copy complete prompt')}</button>
            <button type="button" className="button" onClick={() => { setCreatedKey(null); setFeedback(null); }}>{t('I saved this key')}</button>
            <span><ShieldCheck size={14} aria-hidden />{t('The complete prompt is ready. Copy it now; this key is shown only once.')}</span>
          </> : needsSignIn ? <Link className="button primary" href={`/login?next=${encodeURIComponent(pathname)}`}>{t('Sign in to create your key')}</Link> : <>
            <button type="button" className="button primary" disabled={creating || !endpoint} onClick={createKey}>{creating ? <LoaderCircle size={15} aria-hidden /> : <KeyRound size={15} aria-hidden />}{t(creating ? 'Creating key…' : 'Create API key and prepare full prompt')}</button>
            <span><ShieldCheck size={14} aria-hidden />{t('This creates a personal key shown only once. Keep it private.')}</span>
          </>}
        </div>
        <p className={s.hintFeedback} role={keyError ? 'alert' : 'status'}>{keyError || (feedback === 'copied' ? t('Copied to clipboard.') : feedback === 'error' ? t('Copy is unavailable. Select and copy the text instead.') : '')}</p>
      </div>
    </details>
  </aside>;
}
