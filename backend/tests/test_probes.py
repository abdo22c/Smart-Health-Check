import asyncio

import httpx
import pytest

from backend import probes


@pytest.mark.parametrize(
    "host",
    [
        "127.0.0.1",
        "localhost",
        "169.254.169.254",
        "168.63.129.16",
        "10.0.0.8",
        "192.168.0.1",
        "100.100.100.200",
        "[::1]",
        "[fd00::1]",
        "[::ffff:127.0.0.1]",
        "metadata.google.internal",
        "224.0.0.1",
    ],
)
def test_nonpublic(host):
    with pytest.raises(ValueError):
        probes.approved_url(f"https://{host}/")


@pytest.mark.parametrize(
    "url",
    [
        "http://example.com/",
        "https://a:b@example.com/",
        "https://example.com:444/",
        "https://example.com/?token=1",
    ],
)
def test_disallowed_options(url):
    with pytest.raises(ValueError):
        probes.approved_url(url)


def test_mixed_dns_answer(monkeypatch):
    async def resolve(*args, **kwargs):
        return [(None, None, None, None, (ip, 443)) for ip in ("1.1.1.1", "127.0.0.1")]

    monkeypatch.setattr(asyncio.BaseEventLoop, "getaddrinfo", resolve)
    with pytest.raises(ValueError):
        asyncio.run(probes.request_status("https://example.com/"))


def test_redirect_never_followed(monkeypatch):
    requests = []
    real_client = httpx.AsyncClient

    async def resolve(*args, **kwargs):
        return [(None, None, None, None, ("1.1.1.1", 443))]

    def redirect(req):
        requests.append(req)
        assert req.url.host == "1.1.1.1"
        assert req.headers["host"] == req.extensions["sni_hostname"] == "example.com"
        assert req.extensions["timeout"]["read"] == 5
        return httpx.Response(302, headers={"Location": "http://localhost/"})

    monkeypatch.setattr(asyncio.BaseEventLoop, "getaddrinfo", resolve)
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(redirect), **kw),
    )
    url = "https://example.com/"
    code, _ms, error = asyncio.run(probes.probe(url, [url]))
    assert code == 302 and error and len(requests) == 1


def test_timeout(monkeypatch):
    async def timeout(url, seconds):
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(probes, "request_status", timeout)
    assert "5 s" in asyncio.run(probes.probe("test", ["test"]))[2]
