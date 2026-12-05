'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Bot, Check, ChevronDown, Copy, ShieldCheck, Sparkles, UserRound } from 'lucide-react';
import { useTranslator } from '../ui/locale-provider';
import { agentTasks, type AgentTask } from '../../lib/agent-tasks';
import s from './agent.module.css';

export function AgentHint({ task }: { task: AgentTask }) {
  const t = useTranslator();
  const titleId = useId();
  const [feedback, setFeedback] = useState<'copied' | 'error' | null>(null);
  const prompt = t(agentTasks[task].prompt);
  useEffect(() => { setFeedback(null); }, [prompt]);
  useEffect(() => { if (!feedback) return; const timer = setTimeout(() => setFeedback(null), 4000); return () => clearTimeout(timer); }, [feedback]);
  async function copy() {
    try { await navigator.clipboard.writeText(prompt); setFeedback('copied'); }
    catch { setFeedback('error'); }
  }
  return <aside className={s.hint} aria-labelledby={titleId}>
    <div className={s.hintIntro}>
      <div className={s.hintDuo} aria-hidden><span><UserRound size={20} strokeWidth={1.6} /></span><span><Bot size={23} strokeWidth={1.6} /></span><Sparkles className={s.hintSpark} size={13} /></div>
      <div className={s.hintIdentity}><span className={s.hintEyebrow}>{t('You + your agent')}</span><h2 id={titleId}>{t(agentTasks[task].title)}</h2><p>{t('A little help for your next move. The final say stays with you.')}</p></div>
      <Link className={s.hintConnect} href={`/mcp?task=${task}`}>{t('Connect your agent')}<ArrowUpRight size={15} className={s.directional} aria-hidden /></Link>
    </div>
    <details className={s.hintDetails} onToggle={() => setFeedback(null)}>
      <summary><Sparkles size={15} aria-hidden /><span>{t('Get a ready-to-use request')}</span><ChevronDown size={16} className={s.hintChevron} aria-hidden /></summary>
      <div className={s.hintRequest}>
        <p className={s.hintPrompt} dir="auto">{prompt}</p>
        <div className={s.hintRequestActions}><button type="button" className="button primary" onClick={copy}>{feedback === 'copied' ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}{t(feedback === 'copied' ? 'Copied' : 'Copy request')}</button><span><ShieldCheck size={14} aria-hidden />{t('Paste into your connected agent. Review changes here.')}</span></div>
        <p className={s.hintFeedback} role="status">{feedback === 'copied' ? t('Copied to clipboard.') : feedback === 'error' ? t('Copy is unavailable. Select and copy the text instead.') : ''}</p>
      </div>
    </details>
  </aside>;
}
