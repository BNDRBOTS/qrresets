#!/usr/bin/env python3
"""Run the bundled verifier with network access limited to public addresses.

Uploaded documents are untrusted: a listed "website" may point at this server,
its private network or a cloud metadata endpoint. Every name the verifier (and
any redirect it follows) resolves must be a public address.
"""
import ipaddress
import socket
import sys
from pathlib import Path

_resolve = socket.getaddrinfo


def public_only(host, *args, **kwargs):
    results = _resolve(host, *args, **kwargs)
    for result in results:
        address = ipaddress.ip_address(result[4][0].split("%")[0])
        mapped = getattr(address, "ipv4_mapped", None)
        if not (mapped or address).is_global:
            raise socket.gaierror(socket.EAI_FAIL, "blocked: non-public network address")
    return results


socket.getaddrinfo = public_only
sys.path.insert(0, str(Path(__file__).resolve().parent))

import resource_verifier_core  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(resource_verifier_core.main())
