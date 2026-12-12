import { Prisma } from "@prisma/client";
import type { Database } from "../../database";

type SongSearchRow = {
  id: string;
  fileName: string;
  title: string;
  author: string;
  melody: string;
};

/** Full-text and fuzzy song search, ranked by title matches first. */
export function searchSongIndex(
  db: Database,
  query: { term: string; tag: string | null },
  window: { offset: number; limit: number },
) {
  const { term, tag } = query;
  const literal = "%" + term.replace(/[\\%_]/g, "\\$&") + "%";
  return db.rawRead<SongSearchRow>(
    "songs",
    Prisma.sql`
      SELECT id, "fileName", title, author, melody
      FROM "Song"
      CROSS JOIN (
        SELECT plainto_tsquery('public.german_unaccent'::regconfig, ${term}) AS terms,
               public.song_search_text(${term}) AS pattern,
               public.song_search_text(${literal}) AS literal
      ) AS query
      WHERE ("search" @@ query.terms
        OR public.song_search_text(title || ' ' || author || ' ' || melody || ' ' || lyrics) LIKE query.literal
        OR public.song_search_text(title || ' ' || author || ' ' || melody || ' ' || lyrics) %> query.pattern)
        AND (${tag}::text IS NULL OR EXISTS (
          SELECT 1 FROM "SongTagAssignment" assignment
          WHERE assignment."songId" = "Song".id
            AND assignment."tagId" = ${tag}::text
            AND assignment."archivedAt" IS NULL
        ))
      ORDER BY (public.song_search_text(title) LIKE query.literal) DESC,
               (public.song_search_text(title) %> query.pattern) DESC,
               ts_rank_cd("search", query.terms) DESC,
               word_similarity(query.pattern, public.song_search_text(title || ' ' || author || ' ' || melody || ' ' || lyrics)) DESC,
               title, id
      OFFSET ${window.offset} LIMIT ${window.limit}
    `,
  );
}
