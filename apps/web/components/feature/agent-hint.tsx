'use client';

import { useMcpEndpoint } from './use-mcp-endpoint';
import { useEffect, useId, useState, type ReactNode } from 'react';
import Link from "../ui/locale-link";
import { ArrowUpRight, Check, ChevronDown, Copy, ShieldCheck, Terminal } from 'lucide-react';
import { useTranslator } from '../ui/locale-provider';
import { agentTaskPrompt, agentSetupPrompt, agentTasks, type AgentTask } from '../../lib/agent-tasks';
import s from './agent.module.css';

export function AgentHint({ task, note }: { task: AgentTask; note?: ReactNode }) {
  const t = useTranslator();
  const titleId = useId();
  const setupPath = `/mcp?task=${task}`;
  const [feedback, setFeedback] = useState<'copied' | 'error' | null>(null);
  const setupUrl = useMcpEndpoint();
  const prompt = setupUrl ? agentSetupPrompt(task, setupUrl, t) : agentTaskPrompt(task, t);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setFeedback('copied');
    } catch {
      setFeedback('error');
    }
  }

  return <aside className={s.hint} aria-labelledby={titleId}>
    <div className={s.hintIntro}>
      <span className={s.hintMark} aria-hidden><Terminal size={20} strokeWidth={1.5} /></span>
      <div className={s.hintIdentity}><h2 id={titleId}>{t(agentTasks[task].title)}</h2></div>
      <Link className={s.hintConnect} href={setupPath}>MCP<ArrowUpRight size={15} className={s.directional} aria-hidden /></Link>
    </div>
    <details className={s.hintDetails} onToggle={() => setFeedback(null)}>
      <summary><Copy size={14} aria-hidden /><span>{t('Get a ready-to-use request')}</span><ChevronDown size={16} className={s.hintChevron} aria-hidden /></summary>
      <div className={s.hintRequest}>
        <p className={s.hintPrompt} dir="auto">{prompt}</p>
        <div className={s.hintRequestActions}>
          <button type="button" className="button primary" onClick={copy} disabled={!setupUrl}>
            {feedback === 'copied' ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
            {t(feedback === 'copied' ? 'Copied' : 'Copy request')}
          </button>
          <span><ShieldCheck size={14} aria-hidden />{t('Changes return as drafts for your approval.')}</span>
        </div>
        <p className={s.hintFeedback} role="status">{feedback === 'copied' ? t('Copied to clipboard.') : feedback === 'error' ? t('Copy is unavailable. Select and copy the text instead.') : ''}</p>
      </div>
    </details>
    {note && <p className={s.hintNote}>{note}</p>}
  </aside>;
}
