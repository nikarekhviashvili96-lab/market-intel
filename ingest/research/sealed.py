"""What passes from job to job of a Research run is sealed (ADR-0116 §2), because anyone can download a run's files: the
request with a random key, the result with a public certificate whose private half only `store` holds.

`openssl` does it, with fixed arguments. A key goes to it through the environment or a file only we can read, never on
the command line. Sealing gives secrecy only, no proof of who sealed. A fault never repeats what openssl said.
"""

from __future__ import annotations

import os
import re
import subprocess
import tempfile
from pathlib import Path

# Public, and committed once scripts/make_research_keys.sh has made the pair (ADR-0118 §2). The ending is .crt because the
# project's guard treats every file with the usual key ending as a secret; the content is the same PEM text.
CERTIFICATE = Path(__file__).parent / "result-certificate.crt"
MIN_KEY_BITS = 3072
_REQUEST = ("enc", "-aes-256-cbc", "-pbkdf2", "-pass", "env:SEAL_KEY")


class SealError(Exception):
    """It could not be sealed or opened. The text is one of this file's own."""


def _openssl(arguments: tuple[str, ...], data: bytes, what: str, key: str | None = None) -> bytes:
    environment = {name: os.environ[name] for name in ("PATH", "SYSTEMROOT", "LD_LIBRARY_PATH") if name in os.environ}
    if key is not None:
        environment["SEAL_KEY"] = key
    try:
        return subprocess.run(["openssl", *arguments], input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              env=environment, timeout=60, check=True).stdout
    except (OSError, subprocess.SubprocessError):
        raise SealError(f"{what} failed") from None


def _is_strong(key: str) -> str:
    if len(key) < 32:
        raise SealError("the request key is missing or too short")
    return key


def seal_request(data: bytes, key: str) -> bytes:
    return _openssl((*_REQUEST, "-salt"), data, "sealing the request", _is_strong(key))


def open_request(data: bytes, key: str) -> bytes:
    return _openssl((*_REQUEST, "-d"), data, "opening the request", _is_strong(key))


def seal_result(data: bytes, certificate: Path = CERTIFICATE) -> bytes:
    public = _openssl(("x509", "-in", str(certificate), "-noout", "-pubkey"), b"", "reading the certificate")
    described = _openssl(("pkey", "-pubin", "-noout", "-text"), public, "reading the certificate").decode("ascii", "replace")
    bits = re.search(r"\((\d+) bit\)", described)
    if not bits or int(bits[1]) < MIN_KEY_BITS or "Modulus" not in described:
        raise SealError(f"the certificate is not one of an RSA key of at least {MIN_KEY_BITS} bits")
    return _openssl(("cms", "-encrypt", "-binary", "-aes-256-cbc", "-outform", "DER", str(certificate)), data, "sealing the result")


def open_result(data: bytes, key: str) -> bytes:
    """`cms` takes the private key from a file only: one that nobody else can read, gone at the end."""
    if "PRIVATE KEY" not in key:
        raise SealError("the result key is missing")
    with tempfile.TemporaryDirectory() as folder:
        file = Path(folder) / "key"
        file.touch(mode=0o600)
        file.write_text(key, encoding="ascii", errors="replace", newline="\n")
        return _openssl(("cms", "-decrypt", "-binary", "-inform", "DER", "-inkey", str(file)), data, "opening the result")
