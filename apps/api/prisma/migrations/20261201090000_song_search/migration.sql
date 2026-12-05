CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TEXT SEARCH CONFIGURATION public.german_unaccent (COPY = pg_catalog.german);
ALTER TEXT SEARCH CONFIGURATION public.german_unaccent
  ALTER MAPPING FOR word, hword, hword_part
  WITH public.unaccent, pg_catalog.german_stem;

-- Pin the dictionary so the expression index and queries use identical normalization.
CREATE FUNCTION public.song_search_text(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, value)); $$;

ALTER TABLE "Song" ADD COLUMN "search" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('public.german_unaccent'::regconfig, title), 'A') ||
  setweight(to_tsvector('public.german_unaccent'::regconfig, author || ' ' || melody), 'B') ||
  setweight(to_tsvector('public.german_unaccent'::regconfig, lyrics), 'C')
) STORED;
CREATE INDEX "Song_search_idx" ON "Song" USING GIN ("search");
CREATE INDEX "Song_search_trigram_idx" ON "Song" USING GIN (
  public.song_search_text(title || ' ' || author || ' ' || melody || ' ' || lyrics) gin_trgm_ops
);
