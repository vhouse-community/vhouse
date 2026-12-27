-- Automatic English and Russian text could keep a brand name in Persian letters. The translation worker
-- writes such fields again, and the current text stays on the site until then. A row where only a maker's
-- own text has Persian letters is simply marked complete again.
UPDATE "ProjectTranslation"
SET "complete" = false
WHERE "locale" <> 'fa' AND "complete"
  AND concat_ws(' ', "name", "tagline", "description", "tags"::text, jsonb_path_query_array("links", '$[*].label')::text, "skills"::text)
    ~ '[\u0620-\u064A\u066E-\u06D3]';
