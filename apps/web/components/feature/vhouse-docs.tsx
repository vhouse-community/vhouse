'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, Copy, Check, Search } from 'lucide-react';
import { docSections, docsLabels, docsRelease, matchingDocSections, type DocsLanguage } from '../../lib/vhouse-docs';
import { localePath } from '../../lib/locale-path';
import { docsTranslator } from '../../lib/vhouse-docs-prompts';
import { agentSetupPrompt, agentTasks, type AgentTask } from '../../lib/agent-tasks';
import s from './vhouse-docs.module.css';

const languageNames = {en:'English',fa:'فارسی',ru:'Русский'};
const platformIds = new Set(['about','discover','launch','profile','community','account','analytics','learning']);
const localizedPath = (href:string, language:DocsLanguage) => localePath(href,language==='fa'?'fa':'en');

function CopyPrompt({ text, language }: {text:string;language:DocsLanguage}) {
  const [copied,setCopied]=useState(false), [failed,setFailed]=useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text);setCopied(true);setFailed(false); }
    catch { setFailed(true); }
  }
  const copyLabel = {en:'Copy full request',fa:'کپی درخواست کامل',ru:'Копировать полный запрос'}[language];
  return <>
    <button type="button" className="button" onClick={copy}><Copy size={15} aria-hidden/>{copyLabel}</button>
    <span role="status" className={s.copyStatus}>{copied && <><Check size={15} aria-hidden/>{({en:'Copied',fa:'کپی شد',ru:'Скопировано'})[language]}</>}</span>
    {failed && <textarea aria-label={copyLabel} value={text} readOnly dir="auto" onFocus={event=>event.currentTarget.select()}/>}
  </>;
}

function TaskPrompts({ language }: {language:DocsLanguage}) {
  const t=docsTranslator(language);
  const title={en:'Six ready-to-use task requests',fa:'شش درخواست آماده برای کار',ru:'Шесть готовых запросов'}[language];
  return <section className={s.article} id="task-prompts">
    <h2>{title}</h2>
    <p>{{en:'Connect once using the universal prompt. These are optional task-specific requests, not six separate setups. Read the full request before sending it to your assistant.',fa:'با پرامپت واحد یک‌بار متصل شوید. این موارد درخواست‌های اختیاری برای کارهای مشخص‌اند، نه شش اتصال جدا. متن کامل را پیش از ارسال بخوانید.',ru:'Подключитесь один раз через единый запрос. Это дополнительные запросы для отдельных задач, а не шесть отдельных подключений. Перед отправкой прочтите полный текст.'}[language]}</p>
    <div className={s.taskGrid}>{(Object.keys(agentTasks) as AgentTask[]).map(key=>{
      const text=agentSetupPrompt(key,docsRelease.endpoint,t);
      return <details key={key} className={s.task}><summary>{t(agentTasks[key].title)}</summary>
        <pre className={s.prompt} dir="auto">{text}</pre>
        <CopyPrompt text={text} language={language}/>
      </details>;
    })}</div>
  </section>;
}

export function VhouseDocs({language, mcpEntry=false}: {language:DocsLanguage;mcpEntry?:boolean}) {
  const [query,setQuery]=useState('');
  const label = (key:keyof typeof docsLabels)=>docsLabels[key][language];
  const matched=matchingDocSections(language,query);
  const sections=mcpEntry ? [...matched.filter(section=>!platformIds.has(section.id)),...matched.filter(section=>platformIds.has(section.id))] : matched;
  const hasTasks=!query.trim()||['prompt','request','پرامپت','درخواست','запрос','промпт'].some(word=>query.toLowerCase().includes(word));
  const currentRoute=mcpEntry?'/mcp/docs':'/docs';
  const heading= mcpEntry ? {en:'V-House MCP documentation',fa:'مستندات MCP وی‌هاوس',ru:'Документация MCP V-House'}[language] : label('title');
  return <div lang={language} dir={language==='fa'?'rtl':'ltr'} className={`shell ${s.page}`} id="docs-top">
    <header className={s.header}>
      <div className={s.crumbs}><BookOpen size={18} aria-hidden/><Link href={localizedPath('/docs',language)}>{label('title')}</Link>{mcpEntry&&<span> / MCP</span>}</div>
      <div className={s.headingRow}>
        <div><h1>{heading}</h1><p>{label('lead')}</p></div>
        <div className={s.language} role="group" aria-label={label('language')}>
          {(Object.keys(languageNames) as DocsLanguage[]).map(lang=><Link key={lang} href={localizedPath(currentRoute,lang)+'?lang='+lang} hrefLang={lang} lang={lang} dir={lang==='fa'?'rtl':'ltr'} aria-current={language===lang?'page':undefined}>{languageNames[lang]}</Link>)}
        </div>
      </div>
      <div className={s.toolbar}><Link className="button primary" href={localizedPath('/mcp#agent-request',language)}>{label('connect')} <ArrowUpRight size={16} aria-hidden/></Link><Link className="button" href={localizedPath(mcpEntry?'/docs':'/mcp/docs',language)}>{mcpEntry?label('title'):'MCP'}</Link>
        <a className="button" href={'/docs/guide.md?lang='+language}>Markdown</a><a className="button" href="/docs/llms.txt">llms.txt</a>
        <span className={s.release}>{label('release')} <bdi>{docsRelease.server}</bdi> · {label('skill')} <bdi>{docsRelease.skill}</bdi></span></div>
      <div className={s.search}>
        <label htmlFor="docs-search"><Search size={18} aria-hidden/>{label('search')}</label>
        <div className={s.searchInput}><input id="docs-search" type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={label('placeholder')}/>{query&&<button type="button" className="button" onClick={()=>setQuery('')}>{label('clear')}</button>}</div>
        {query.trim()&&<p role="status">{label('result')}: {sections.length+(hasTasks?1:0)}</p>}
      </div>
    </header>
    <div className={s.grid}>
      <nav aria-label={label('contents')} className={s.nav}>
        <div className={s.navInner}><h2>{label('contents')}</h2>
          {(mcpEntry?[false,true]:[true,false]).map(platform=>{
            const items=sections.filter(item=>platformIds.has(item.id)===platform);
            if(!items.length) return null;
            return <div key={String(platform)}><h3>{platform?label('platform'):label('mcp')}</h3><ul>{items.map(item=><li key={item.id}><a href={'#'+item.id}>{item.title[language]}</a></li>)}
              {!platform&&hasTasks&&<li><a href="#task-prompts">{{en:'Task requests',fa:'درخواست‌های کار',ru:'Запросы задач'}[language]}</a></li>}</ul></div>;
          })}
        </div>
      </nav>
      <div className={s.reading}>
        {!sections.length&&!hasTasks&&<p role="status" className={s.empty}>{label('noResults')}</p>}
        {sections.map(section=><section key={section.id} id={section.id} className={s.article}>
          <h2>{section.title[language]} <a href={'#'+section.id} aria-label={section.title[language]+' — permalink'} className={s.anchor}>#</a></h2>
          <p className={s.subtitle}>{section.subtitle[language]}</p>
          {section.body.map((paragraph,i)=><p key={i}>{paragraph[language]}</p>)}
          {section.code&&<pre className={s.code} dir="ltr"><code>{section.code}</code></pre>}
          {section.example&&<aside className={s.example}><h3>{label('example')}</h3><p>{section.example[language]}</p></aside>}
          {section.tools&&<div className={s.tools}><h3>{label('tools')}</h3><ul>{section.tools.map(tool=><li key={tool}><code dir="ltr">{tool}</code></li>)}</ul></div>}
          {section.links&&<div className={s.links}><h3>{label('links')}</h3><ul>{section.links.map(item=><li key={item.href}><Link href={localizedPath(item.href,language)}>{item.label[language]}{item.href.startsWith('https:')&&<ArrowUpRight size={14} aria-hidden/>}</Link></li>)}</ul></div>}
        </section>)}
        {hasTasks&&<TaskPrompts language={language}/>}
        <a className={s.top} href="#docs-top">{label('top')} ↑</a>
      </div>
    </div>
  </div>;
}
