/**
 * Files that still break a structure rule from eslint.config.mjs.
 *
 * The list only shrinks and is empty now: every file meets the rules. Keep it
 * that way. scripts/quality/legacy.test.mjs fails when a listed file meets its
 * rule, when a rule keeps an empty list, or when the list grows compared with
 * master. Never add entries: split or simplify the new code instead.
 */
export const legacy = {};
