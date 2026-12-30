-- ZPay rebrand (Zippy brand kit): new stores default to the ZPay violet.
ALTER TABLE "Store" ALTER COLUMN "brandColor" SET DEFAULT '#8544FA';
-- Stores that never customized their color follow the rebrand.
UPDATE "Store" SET "brandColor" = '#8544FA' WHERE lower("brandColor") = '#1a56db';
-- Default themes auto-created before the rebrand (untouched Stripe preset) become the ZPay theme.
UPDATE "Theme"
SET "name" = 'ZPay',
    "config" = jsonb_set(jsonb_set("config"::jsonb, '{colors,accent}', '"#8544FA"'), '{font}', '"jakarta"')
WHERE "isDefault" = true AND "name" = 'Stripe Checkout' AND "config"::jsonb #>> '{colors,accent}' = '#0074d4';
