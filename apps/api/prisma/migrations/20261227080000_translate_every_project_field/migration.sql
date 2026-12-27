-- Translations now cover the name, tags, link labels and agent skills too, and each field can be missing on its own.
-- "source" stays because the previous release still reads and writes it while this one starts.
ALTER TABLE "ProjectTranslation"
    ALTER COLUMN "tagline" DROP NOT NULL,
    ALTER COLUMN "description" DROP NOT NULL,
    ALTER COLUMN "source" SET DEFAULT 'auto',
    ADD COLUMN "name" TEXT,
    ADD COLUMN "tags" JSONB,
    ADD COLUMN "links" JSONB,
    ADD COLUMN "skills" JSONB,
    ADD COLUMN "makerFields" JSONB NOT NULL DEFAULT '[]',
    ADD COLUMN "complete" BOOLEAN NOT NULL DEFAULT false;

UPDATE "ProjectTranslation" SET "makerFields" = '["tagline", "description"]' WHERE "source" = 'maker';

-- Automatic English and Russian text used to keep Persian and Arabic digits.
UPDATE "ProjectTranslation"
SET "tagline" = translate("tagline", '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'),
    "description" = translate("description", '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
WHERE "source" = 'auto' AND "locale" <> 'fa';
