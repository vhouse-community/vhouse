# Project languages

Every text field a maker writes about a project can exist in every site language: Persian (`fa`), English (`en`) and Russian (`ru`). The fields are `name`, `tagline`, `description`, `tags`, the labels in `links`, and the name and notes of each skill in `aiStack`. Models and agents in the AI stack are product names and are not translated. Build updates, discussions and comments stay in their author's language.

`Project` holds the original text, and `Project.language` records its language. `ProjectTranslation` holds the other languages, one row each:

- A field is null until someone writes it.
- `makerFields` lists the fields written by the owner or their assistant. Nothing replaces those automatically.
- The other fields were written by the translation worker. Each is cleared when its original changes, then written again.
- `complete` is false while a field the project uses is still missing, or while automatic English or Russian text has Persian letters in it.

Names written in Latin letters stay as they are. Names in another script are written the way they sound, and ordinary words around them are translated.

## Who has to supply what

- **Website form:** one language is enough. "Other languages" is an optional, collapsed section, and each field in it can be left empty.
- **MCP:** `prepare_project` and `publish_deployment_project` need `language` and every field in each other language: the same number of tags in the same order, `{url, label}` for each link that has a label, and `{id, name, notes}` for each skill. `prepare_project_update` needs only the fields it changes. Edits made in the browser review are not held to this rule.

## Translation worker

`ProjectTranslationWorker` runs inside the API. Every minute it takes up to five projects with a missing field and has only those fields translated through [OpenRouter](https://openrouter.ai). It covers existing projects, new ones entered by hand and automatic text cleared after an edit.

Set `PROJECT_TRANSLATION_OPENROUTER_KEY` to turn it on. In production that is `production.env`; restart the API afterwards. The API logs whether translation is on or off when it starts. Use an ordinary OpenRouter key with a credit limit of 0, never a management key: a zero limit still allows free models and rejects every paid one.

The built-in models are free and are tried in order: `particle-ai/particle-1:free`, `nvidia/nemotron-3.5-super-vl:free`, `z-ai/glm-5.3:free`. If OpenRouter withdraws them, set `PROJECT_TRANSLATION_MODELS` to a comma-separated list. Each must support structured outputs.

An account that has bought less than $10 of credit gets 20 free requests a minute and 50 a day, shared by all its keys. One project takes one request. Project text is public and goes to the model's provider, which may keep it or train on it.

A failed project is retried after 5 minutes, then at growing intervals up to a day. A bad key, used-up quota or outage pauses the worker for 15 minutes, doubling up to 4 hours while it lasts. A translation that leaves Persian letters in English or Russian text counts as failed twice; the third is saved as it is, since a listing may quote Persian on purpose. The text already on the site stays until its replacement is saved. If the maker saves the project during a translation, the result is discarded. A translation does not change `updatedAt`.

To see what is missing in production:

```sql
SELECT p.slug, p.language, array_agg(t.locale || ':' || t.complete) AS translations
FROM "Project" p LEFT JOIN "ProjectTranslation" t ON t."projectId" = p.id
GROUP BY p.id ORDER BY p."createdAt" DESC;
```

## API

`GET /projects`, `GET /projects/:slug` and `GET /makers/:handle` accept `?locale=fa|en|ru`. With it, the text is in that language once both the tagline and the description exist in it, along with `translatedBy` and `original`. Without it, or with an unknown value, they return the original text and all `translations`, which is what the edit form uses.

Posts, the community feed, AI tool pages, the watchlist and the weekly recap accept `?locale=` too. It translates the names of the projects they mention.
