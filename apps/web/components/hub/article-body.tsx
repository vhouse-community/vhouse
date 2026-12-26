import { ArticleMarkdown } from './article-markdown';
import { textDirection, textLanguage } from '../../lib/text-direction';
import styles from './article-body.module.css';

export function ArticleBody({ body }: { body: string }) {
  return <article lang={textLanguage(body)} className={styles.article} dir={textDirection(body)}>
    <ArticleMarkdown body={body} />
  </article>;
}
