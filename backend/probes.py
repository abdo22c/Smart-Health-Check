"""Small, closed list of public HTTPS targets. No user-supplied request options."""

import asyncio
import ipaddress
import socket
import time

import httpx


def public_ip(value: str):
    ip = ipaddress.ip_address(value)
    # Restrict IPv6 to native global unicast. Also exclude Azure's platform VIP.
    if (
        not ip.is_global
        or ip.is_multicast
        or ip.is_reserved
        or str(ip) == "168.63.129.16"
        or (
            ip.version == 6
            and (
                ip not in ipaddress.ip_network("2000::/3") or ip.sixtofour or ip.teredo
            )
        )
    ):
        raise ValueError("Adresse réseau interdite")
    return ip


def approved_url(value: str) -> httpx.URL:
    url = httpx.URL(value)
    host = url.host.lower().rstrip(".")
    if (
        url.scheme != "https"
        or url.port is not None
        or url.userinfo
        or url.fragment
        or url.query
        or not host
        or "%" in host
        or host.endswith((".localhost", ".internal", ".local"))
        or host in {"localhost", "metadata.google.internal", "metadata"}
    ):
        raise ValueError("Cible HTTPS publique requise")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        if "." not in host or host.split(".")[-1].isdigit():
            raise ValueError("Domaine invalide")
    else:
        public_ip(host)
    return url


async def request_status(value: str, timeout=5):
    url = approved_url(value)
    records = await asyncio.get_running_loop().getaddrinfo(
        url.host, 443, type=socket.SOCK_STREAM
    )
    addresses = [public_ip(record[4][0]) for record in records]
    if not addresses:
        raise ValueError("Aucune adresse publique")
    # Pin the connection to a validated IP, retaining Host and TLS verification.
    ip = min(addresses, key=lambda addr: addr.version)
    async with httpx.AsyncClient(
        timeout=timeout, follow_redirects=False, trust_env=False
    ) as client:
        async with client.stream(
            "GET",
            url.copy_with(host=str(ip)),
            headers={"Host": url.netloc.decode("ascii")},
            extensions={"sni_hostname": url.host},
        ) as response:
            return response.status_code


async def probe(url: str, targets: list[str], timeout=5):
    start = time.perf_counter()
    code = None
    error = None
    try:
        if url not in targets:
            raise ValueError("Cible retirée de la liste autorisée")
        async with asyncio.timeout(timeout):
            code = await request_status(url, timeout)
        if 300 <= code < 400:
            error = f"Redirection refusée (HTTP {code})"
        elif not 200 <= code < 300:
            error = f"HTTP {code}"
    except (TimeoutError, httpx.TimeoutException):
        error = f"Délai de {timeout} s dépassé"
    except ValueError as exc:
        error = str(exc)
    except (httpx.HTTPError, OSError):
        error = "Échec de connexion, DNS ou TLS"
    return code, round((time.perf_counter() - start) * 1000), error
