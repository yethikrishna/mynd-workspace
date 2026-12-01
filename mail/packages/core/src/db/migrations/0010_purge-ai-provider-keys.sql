UPDATE "ai_settings"
SET "encrypted_api_key" = NULL,
    "api_key_hint" = NULL
WHERE "encrypted_api_key" IS NOT NULL
   OR "api_key_hint" IS NOT NULL;
