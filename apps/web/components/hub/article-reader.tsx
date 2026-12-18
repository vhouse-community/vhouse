import dynamic from 'next/dynamic';
import { textDirection } from '../../lib/text-direction';
import s from './hub.module.css';

export const ArticleBody = dynamic(() => import('./article-body')
  .then(module => module.ArticleBody)
  // Keep the article readable as escaped text if a reader chunk fails to load.
  .catch(() => PlainArticle));

export function PlainArticle({ body }: { body: string }) {
  return <article className={s.body} dir={textDirection(body)}>{body}</article>;
}
