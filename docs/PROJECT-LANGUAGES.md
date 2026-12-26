# Project languages

A project's `tagline` and `description` can exist in every site language: Persian (`fa`), English (`en`) and Russian (`ru`). Names and tags are not translated.

`Project.tagline` and `Project.description` hold the original text, and `Project.language` records its language. `ProjectTranslation` holds the other languages, one row each, with a `source`:

- `maker`: written by the owner or their assistant. Nothing replaces it automatically.
- `auto`: written by the translation worker. It is deleted when the original text changes, then written again.

## Who has to supply what

- **Website form:** one language is enough. "Other languages" is an optional, collapsed section.
- **MCP:** `prepare_project` and `publish_deployment_project` need `language` and a translation for each other language. `prepare_project_update` needs them only when the tagline or description changes. Edits made in the browser review are not held to this rule.

## Translation worker

`ProjectTranslationWorker` runs inside the API. Every minute it takes up to five projects that lack a language and has them translated through [OpenRouter](https://openrouter.ai). It covers existing projects, new ones entered by hand and `auto` text dropped after an edit.

Set `PROJECT_TRANSLATION_OPENROUTER_KEY` to turn it on. In production that is `production.env`; restart the API afterwards. The API logs whether translation is on or off when it starts. Use an ordinary OpenRouter key with a credit limit of 0, never a management key: a zero limit still allows free models and rejects every paid one.

The built-in models are free and are tried in order: `particle-ai/particle-1:free`, `nvidia/nemotron-3.5-super-vl:free`, `z-ai/glm-5.3:free`. If OpenRouter withdraws them, set `PROJECT_TRANSLATION_MODELS` to a comma-separated list. Each must support structured outputs.

An account that has bought less than $10 of credit gets 20 free requests a minute and 50 a day, shared by all its keys. One project takes one request. Project text is public and goes to the model's provider, which may keep it or train on it.

A failed project is retried after 5 minutes, then at growing intervals up to a day. A bad key, used-up quota or outage pauses the worker for 15 minutes, doubling up to 4 hours while it lasts. If the maker saves the project during a translation, the result is discarded. A translation does not change `updatedAt`.

To see what is missing in production:

```sql
SELECT p.slug, p.language, array_agg(t.locale || ':' || t.source) AS translations
FROM "Project" p LEFT JOIN "ProjectTranslation" t ON t."projectId" = p.id
GROUP BY p.id ORDER BY p."createdAt" DESC;
```

## API

`GET /projects`, `GET /projects/:slug` and `GET /makers/:handle` accept `?locale=fa|en|ru`. With it, `tagline` and `description` are in that language when a translation exists, along with `translatedBy` and `original`. Without it, or with an unknown value, they return the original text and all `translations`, which is what the edit form uses.
