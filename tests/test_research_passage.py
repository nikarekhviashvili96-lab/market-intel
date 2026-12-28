"""The whole article or paragraph around a quotation (the owner's order of 2026-12-28, point 6), cut by code from the kept
text."""

from __future__ import annotations

from pathlib import Path

import pytest

from ingest.research import extract, kept

FEES = "The Bank may set fees for supervision once a year"
LAW = ("The law\n\nChapter II\nArticle 5\nFees\n\n" + FEES + ".\nThey are paid by banks, unless the Council says\notherwise.\n\nArticle 6. Appeals\n"
       "A decision may be challenged in court.\n" + FEES + ", but not in court.")


def text_of(folder: Path, words: str, headings: tuple[str, ...] = ("Chapter II", "Article 5", "Fees", "Article 6. Appeals")) -> kept.Text:
    outline = sorted([words.index(h + "\n"), h] for h in headings if h + "\n" in words)
    kept.keep(folder, 1, {"title": "", "text": words, "outline": outline, "links": [], "base": None})
    return kept.Text(folder, 1, "https://bank.gov.uz/law")


def said(text: kept.Text, found: kept.Passage | None) -> str:
    assert found is not None
    return text.text[found.start:found.end]


def test_the_whole_article_with_its_headings(tmp_path: Path) -> None:
    text = text_of(tmp_path, LAW)
    found = text.passage("They are paid by banks")
    assert said(text, found) == LAW[LAW.index("Chapter II"):LAW.index("\n\nArticle 6")]
    assert found is not None and (found.heading, found.is_cut) == ("Chapter II — Article 5 — Fees", False)
    assert text.passage("nobody wrote this sentence into it") is None and text.passage("") is None


def test_the_last_article_and_the_words_before_the_first_heading(tmp_path: Path) -> None:
    text = text_of(tmp_path, LAW)
    assert said(text, text.passage("may be challenged in court")) == LAW[LAW.index("Article 6"):]
    before = text.passage("The law")
    assert said(text, before) == "The law" and before is not None and before.heading == ""


def test_a_quotation_is_found_as_the_check_finds_it(tmp_path: Path) -> None:
    text = text_of(tmp_path, "Article 5\nUnder  article 15¹ the “Bank” pays 5 % —\n\nor more … each ﬁscal year.\n")
    [(start, end)] = text.quote_places('article 15^1 the "Bank" pays 5 % - or more ... each fiscal year')
    assert text.text[start:end] == "article 15¹ the “Bank” pays 5 % —\n\nor more … each ﬁscal year"
    [(start, end)] = text.quote_places("or more")
    assert text.text[start:end] == "or more"
    assert text.quote_places("or mor") == []  # a piece of a word is no quotation


def test_a_quotation_over_two_articles_gets_both(tmp_path: Path) -> None:
    text = text_of(tmp_path, LAW)
    whole = said(text, text.passage("otherwise. Article 6. Appeals A decision may be challenged"))
    assert whole.startswith("Chapter II") and whole.endswith("not in court.")


def test_the_place_that_was_read_then_the_article_named_then_the_first(tmp_path: Path) -> None:
    text = text_of(tmp_path, LAW)
    five, six = LAW.index(FEES), LAW.rindex(FEES)

    def where(**given: object) -> str:
        return said(text, text.passage(FEES, **given))[:9]  # type: ignore[arg-type]

    assert where() == "Chapter I"
    assert where(article="Article 6") == "Article 6" and where(article="5") == "Chapter I"
    assert where(article="7") == "Chapter I"
    assert where(read=[(six - 10, len(LAW))]) == "Article 6"
    assert where(read=[(six - 10, len(LAW))], article="5") == "Article 6"  # what was not read is no place of the quotation
    assert where(read=[(five, five + 3)]) == "Chapter I"


@pytest.mark.parametrize("at", [0, 3, 700, 2_990, 2_999])
def test_a_long_article_is_cut_around_the_quotation(tmp_path: Path, at: int) -> None:
    lines = [f"Paragraph {n} says what is said." for n in range(3_000)]
    text = text_of(tmp_path, "Article 5\n" + "\n".join(lines) + "\nArticle 6. Appeals\nEnd.")
    found = text.passage(lines[at])
    whole = said(text, found)
    assert found is not None and found.is_cut and found.heading == "Article 5"
    assert lines[at] in whole and 5_900 < len(whole) <= kept.MOST_AROUND
    assert "Appeals" not in whole
    assert found.start == 0 or text.text[found.start - 1].isspace()  # no piece of a word at either edge
    assert text.text[found.end].isspace()


def test_a_text_without_headings_or_without_spaces(tmp_path: Path) -> None:
    text = text_of(tmp_path, "A short page.\nIt says little.")
    assert said(text, text.passage("It says little")) == text.text
    text = text_of(tmp_path, "银行" * 5_000 + "。 The one line. " + "银行" * 5_000)
    assert said(text, text.passage("The one line")) == "The one line."


def test_with_the_outline_the_reader_makes(tmp_path: Path) -> None:
    page = extract.take_apart(("<h2>Chapter II</h2><p>Article 5. Fees</p><p>" + FEES + ".</p><p>More of it.</p><h2>Annex</h2><p>End.</p>").encode(), "html", None)
    kept.keep(tmp_path, 1, page)
    text = kept.Text(tmp_path, 1, "https://bank.gov.uz/law")
    found = text.passage(FEES, article="5")
    assert said(text, found).split("\n")[0] == "Chapter II" and said(text, found).endswith("More of it.")
