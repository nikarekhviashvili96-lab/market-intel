"""D-096: after one Pension Fund request fails to connect, the rest of the run's requests to it fail at once."""

from __future__ import annotations

import httpx
import pytest

from ingest.georgia import PFG_NAVS, PFG_NEWS_LIST, PFG_PORTFOLIOS, _get, _post
from ingest.job import SourceError


def _client(handler, calls):
    def wrapped(request):
        calls.append(request.url.host)
        return handler(request)

    return httpx.Client(transport=httpx.MockTransport(wrapped))


def _timeout(request):
    raise httpx.ConnectTimeout("t", request=request)


def test_second_request_to_the_fund_is_skipped_after_a_connect_timeout():
    calls: list[str] = []
    client = _client(_timeout, calls)
    with pytest.raises(SourceError, match="ConnectTimeout"):
        _get(client, PFG_NAVS)
    with pytest.raises(SourceError, match="skipped"):
        _get(client, PFG_NEWS_LIST)  # the other host of the same domain
    with pytest.raises(SourceError, match="skipped"):
        _post(client, PFG_PORTFOLIOS, {"portfolioIds": [1]})
    assert calls == ["api7.pensions.ge"]  # only the first one went out


def test_other_hosts_are_not_affected():
    calls: list[str] = []
    client = _client(_timeout, calls)
    with pytest.raises(SourceError, match="ConnectTimeout"):
        _get(client, PFG_NAVS)
    with pytest.raises(SourceError, match="ConnectTimeout"):
        _get(client, "https://nbg.gov.ge/x")
    assert calls == ["api7.pensions.ge", "nbg.gov.ge"]


def test_a_read_timeout_or_http_error_does_not_trigger_the_skip():
    calls: list[str] = []

    def handler(request):
        if len(calls) == 1:
            raise httpx.ReadTimeout("r", request=request)
        return httpx.Response(500)

    client = _client(handler, calls)
    with pytest.raises(SourceError, match="ReadTimeout"):
        _get(client, PFG_NAVS)
    with pytest.raises(SourceError, match="HTTP 500"):
        _get(client, PFG_NAVS)
    assert len(calls) == 2


def test_a_working_fund_is_unaffected():
    calls: list[str] = []
    client = _client(lambda r: httpx.Response(200, json=[]), calls)
    assert _get(client, PFG_NAVS).status_code == 200
    assert _get(client, PFG_NEWS_LIST).status_code == 200
