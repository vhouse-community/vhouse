# Notifications

Notifications belong to a member, not a browser language, sender or MCP agent. The inbox is the authoritative record. Reading it never marks it read, including opening a notice’s destination. The inbox revalidates the current account when the window regains focus/session changes and rejects stale-account actions. The inbox pages older entries with a stable cursor (ordering only; every page is scoped to the authenticated member), maintains the complete unread count on the existing bell/menu, and can be refreshed without changing read state. Members can explicitly mark a single notice or all notices as read in their inbox; an MCP client needs its separately granted inbox scope and browser approval to mark a specific notice.

## Current events

New events carry a stable recipient/event key, typed kind, plain actor name, optional public title, and safe internal destination. The underlying community action and inbox rows are committed in the same database transaction. A failed write rolls back both. The unique recipient/event key prevents one event from being saved twice; retries that deliberately create distinct posts/replies/messages still create distinct events.

| Event | Recipients | English title | فارسی | Русский |
| --- | --- | --- | --- | --- |
| `post_published` | Author's followers | New publication | نوشتهٔ جدید | Новая публикация |
| `project_feedback` | Current owner/co-owners of a public project when a non-owner posts project-specific feedback, discussion or help; replaces any overlapping followed-maker notice | Project discussion | گفت‌وگوی جدید دربارهٔ پروژه | Обсуждение проекта |
| `discussion_reply` | Discussion author (flat reply), or parent reply author (nested reply) | New reply | پاسخ جدید | Новый ответ |
| `maker_followed` | Followed maker; re-following is suppressed for 24h | New follower | دنبال‌کنندهٔ جدید | Новый подписчик |
| `direct_message` | Message recipient | New message | پیام جدید | Новое сообщение |

No self-notification, no notification before a reviewed MCP draft is confirmed, no notification for a hidden target discussion. Private message bodies are never stored in notices. Public group posts, bookmarks, routine individual votes, membership changes, views and unrelated project launches do not fan out to the inbox. Nested replies notify only the author of their exact reply target, not all project owners; relevant public project discussions/help and replies are available through quiet project signals. MCP project signals are distinct, optional reads of relevant public discussion and milestone activity, not unsolicited messages to an inactive assistant. Existing retained cursors move forward; new public-help coverage does not backfill activity before a retained checkpoint.

## Language and existing rows

The signed-in member explicitly sets their account notification language (English, فارسی, Русский) in the notification-language setting or by choosing a language in the display-language menu. The menu can also switch display language only if the account save fails. Opening a language-prefixed route, a time zone, IP address, browser language, or a different user's preference never writes this field. Display locale remains a browser preference and can differ. For an account without a preference, the web inbox follows the current display locale; an MCP read defaults to English. A recipient's current account choice controls the grammatical frame when a typed event is read, while names and titles keep their original language. Old/unrecognized notifications remain plain original text, without guessing actor or title from their wording. Unsafe legacy destinations become non-clickable. The current MCP tool surface and read-only behavior are unchanged.

## Migration and rollback

Production migration `20261226010000_notification_events` adds nullable fields to the existing User and Notification tables and a unique index on (recipient, event key). It neither rewrites historical data nor creates notifications. Multiple historical rows with null keys remain valid. Apply the migration before the new API. The previous API can still read and write the original required fields; if rolling back the application, retain the additive columns/index so notices and language choices are preserved.

The optional unread-count index migration `20261226011000_notification_unread_index` only adds a (userId, read) index; no rows change. PostgreSQL's ordinary index build may briefly block notification writes. Check table size and expected lock duration before applying it to a large established installation; schedule a low-traffic rollout if needed.
