WITH new_bundle AS (
  INSERT INTO "Bundle" ("id", "name", "entries")
  VALUES (
    gen_random_uuid()::text,
    'Ressourcenmanager',
    '[
      {"permission":"resource.read"},
      {"permission":"resource.book"},
      {"permission":"resource.approve"},
      {"permission":"resource.manage"}
    ]'::jsonb
  )
  ON CONFLICT ("name") DO NOTHING
  RETURNING "id", "name", "entries"
)
INSERT INTO "BundleRevision" ("id", "bundleId", "name", "entries")
SELECT gen_random_uuid()::text, "id", "name", "entries"
FROM new_bundle;
