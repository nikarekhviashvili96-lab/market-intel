-- SPEC-0026 REQ-2613; the owner's order of 2026-12-31 (D-769 point 4: a better choice of peers) — room for the score of a proposed peer and for
-- three more words of evidence (ingest/companies/peer_score.py): 'named by it' (the peer names the company as a competitor in its own annual
-- report), 'named together' (two or more other companies name both as competitors in one passage of their reports) and 'same business'
-- (the two descriptions of the business are alike).
--
-- Adds: two nullable columns on companies.peer_proposals, six on companies.filers, the two columns at the end of the view
-- peer_proposals_current, and the job's right to fill them. Widens: three checks of companies.peer_proposals, so that every row that is
-- there still passes: no row is touched, none is refused that was taken before. No table, role, policy or function changes.
--
-- The three checks carry the names PostgreSQL gave them in 20261231000500 (one of a column, two of the table, in their order). Should a
-- database have named them otherwise, the first statement fails and nothing of this file is applied: NOT YET RUN AGAINST A DATABASE.
--
-- The job writes the new words company by company, once enough reports are read (peers.Peers.write); until then nothing a reader sees changes.
-- `names` of a filer may from now on carry the passages of each naming as a third member: [["the SEC's number", "the quote", [3, 7]], …]; and
-- `report` and `names` are filled for other companies too, not only for those on the site.
--
-- Undo: a later migration that puts the three older checks back (possible only while no row carries a new word or is weak under an old one),
-- gives the view its columns of 20261231000500 again and drops the eight columns.

alter table companies.peer_proposals drop constraint peer_proposals_evidence_check;
alter table companies.peer_proposals drop constraint peer_proposals_check;
alter table companies.peer_proposals drop constraint peer_proposals_check1;

alter table companies.peer_proposals
  add constraint peer_proposals_evidence_check
    check (evidence in ('named', 'named by it', 'named together', 'same business', 'same code', 'related code', 'same code, other size', 'broad code', 'size')),
  -- a naming or a likeness of the business is never weak; a far size, a wide group or the size alone always is; the same or a neighbouring
  -- code is weak under the new rule (nothing but code and size speaks) and was not under the older one
  add constraint peer_proposals_weak_check
    check ((not weak or evidence not in ('named', 'named by it', 'named together', 'same business')) and (weak or evidence not in ('same code, other size', 'broad code', 'size'))),
  -- the quote is the naming, from whichever report it stands in: the company's, the peer's, or for 'named together' a third company's that
  -- names both (its sentence on the peer, with the link to that report)
  -- not "peer_proposals_quote_check": that is the name PostgreSQL gave the check of the column `quote` in 20261231000500, which stays
  add constraint peer_proposals_quote_evidence_check
    check ((evidence in ('named', 'named by it', 'named together')) = (quote is not null) and (quote is null) = (link is null)),
  add column score numeric check (score >= 0 and score <= 115),  -- the sum of the parts; empty: proposed by the older rule
  -- {"names it": "30.0", "sells": "12.5", …}: the points of each part that spoke, as text
  add column parts text check (jsonb_typeof(parts::jsonb) = 'object' and length(parts) <= 1000),
  -- not "peer_proposals_score_check": that is the name PostgreSQL gives the check of the column `score` above
  add constraint peer_proposals_score_parts_check check ((score is null) = (parts is null));

-- What the score needs of a company of the SEC's list; each may be empty.
alter table companies.filers
  add column public_float numeric check (public_float > 0 and public_float < 'infinity'),  -- US dollars, the SEC's dei:EntityPublicFloat; its day differs by company
  add column margin numeric check (margin > -100 and margin < 100),  -- operating income of the year by its revenue
  add column growth numeric check (growth > -1 and growth < 1000),  -- revenue of the year by the one before, less one
  -- of its description of the business (Item 1 of the annual report in `report`): {"word": how often, …}, its words of plain letters
  -- (at most 2,000 of them), of which at most 40 words weigh in a likeness; never the text. Empty object: read, and no description found
  add column words text check (jsonb_typeof(words::jsonb) = 'object' and length(words) <= 30000),
  -- the day its annual report last gave the words and the names, and the day that was last tried, whatever came: written before the report
  -- is asked, so that one that ends the run is not met again at once
  add column read_on date,
  add column tried_on date;

create or replace view companies.peer_proposals_current with (security_invoker = true) as
select p.* from companies.peer_proposals p
where p.created_at = (select max(n.created_at) from companies.peer_proposals n where n.company_id = p.company_id);

grant insert (score, parts) on companies.peer_proposals to ingest_writer;
grant insert (public_float, margin, growth, words, read_on, tried_on) on companies.filers to ingest_writer;
