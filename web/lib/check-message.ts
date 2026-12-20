// PLAN-0003 T1 (ADR-0105 decision 2): the one place where a sentence written by the database may reach a form.
//
// A check of ours in the database (the holding check: "You hold 20 on that date") refuses a change with an error code
// of our own, CHECK_CODE, and a sentence written for the person. The data API hands both on as `code` and `message`
// (recorded in tests/fixtures/deferred-check-error.json; tests/db/test_deferred_check_text.py holds the real data API
// to that file). For that code — and only for it — the sentence is shown as it is. Every other error (a broken
// constraint, a missing grant, a network failure) carries internal database text, which is never shown: the form gets
// the site's generic line instead.

/** The SQLSTATE our own checks raise. "PF" is a class PostgreSQL and PL/pgSQL do not use (theirs include P0 and 23);
 *  and it is neither a code the data API gives a meaning of its own (PT…, PGRST…) nor one the site already reads
 *  (42501 not allowed, 23505 already there, 22023 a refused argument). */
export const CHECK_CODE = "PF001";

/** The site's line for a change that did not work, whatever the reason. */
export const SORRY = "That did not work — reload the page and try again.";

// a sentence for a form: one line, no control characters, short enough to read
const MAX_LENGTH = 200;
const ONE_LINE = /^[^\u0000-\u001f\u007f]+$/;

/** What the form shows for a refused change: the database's own sentence for CHECK_CODE, SORRY for anything else. */
export function checkMessage(error: unknown): string {
  if (typeof error !== "object" || error === null) return SORRY;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (code !== CHECK_CODE || typeof message !== "string") return SORRY;
  const sentence = message.trim();
  if (!sentence || sentence.length > MAX_LENGTH || !ONE_LINE.test(sentence)) return SORRY;
  return sentence;
}
