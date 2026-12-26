#!/usr/bin/env bash
# Makes Research's two sealing keys and stores them as GitHub Actions secrets (ADR-0118 section 2; owner's yes of
# 2026-12-26 for exactly these two secrets and no other):
#   RESEARCH_REQUEST_KEY  random, seals the request on its way from the prepare job to the research job;
#   RESEARCH_RESULT_KEY   the private half of an RSA pair, opens the result in the store job.
# Only the public certificate is written to a file (ingest/research/result-certificate.crt), to be committed.
#
# Where a key may be: inside openssl, inside the pipe, inside gh, and from there encrypted in GitHub's store.
# Where a key may never be: a shell variable, an argument, the environment, a file, the screen, a log.
# So each key is written by openssl straight into a pipe whose other end is `gh secret set`, which reads it from
# standard input. This script prints only fixed sentences. Do not add tracing, a variable that holds a key, or a
# second destination for a key: tests/test_research_keys_script.py fails on each of them.
#
# Run from anywhere inside the repository:   bash scripts/make_research_keys.sh
# Running it again replaces both keys and the certificate together.
# Exit 0 = both secrets stored and the certificate written; 1 = a step failed (see the sentence printed), run again;
# 2 = a tool is missing or the place is wrong, nothing was changed.
set +x
set -euo pipefail

REPO="nikarekhviashvili96-lab/market-intel"
CERT="ingest/research/result-certificate.crt"

case "$-" in *x*) echo "make_research_keys: tracing is on - stopped, nothing changed" >&2; exit 2 ;; esac
command -v openssl >/dev/null || { echo "make_research_keys: openssl not found - nothing changed" >&2; exit 2; }
command -v gh >/dev/null || { echo "make_research_keys: gh not found - nothing changed" >&2; exit 2; }
root="$(git rev-parse --show-toplevel)" || { echo "make_research_keys: not inside the repository - nothing changed" >&2; exit 2; }
cd "$root"
[ -d ingest/research ] || { echo "make_research_keys: ingest/research is not here - nothing changed" >&2; exit 2; }
gh auth status >/dev/null 2>&1 || { echo "make_research_keys: gh is not signed in - nothing changed" >&2; exit 2; }

# 1. The request key: 48 random bytes as 64 characters (ingest/research/sealed.py wants at least 32).
openssl rand -base64 48 2>/dev/null \
  | gh secret set RESEARCH_REQUEST_KEY --app actions --repo "$REPO" >/dev/null \
  || { echo "make_research_keys: RESEARCH_REQUEST_KEY was NOT stored - run the script again" >&2; exit 1; }
echo "stored: RESEARCH_REQUEST_KEY"

# 2. The result key: one openssl call makes the RSA key and its certificate together. The private key goes to
#    standard output, which is the pipe to gh; the certificate goes to a new file beside the old one and takes its
#    place only when both ends of the pipe succeeded. MSYS2_ARG_CONV_EXCL keeps Git Bash from rewriting "/CN=..." (L-003).
MSYS2_ARG_CONV_EXCL='*' openssl req -x509 -newkey rsa:3072 -noenc -keyout - -out "$CERT.new" -days 3650 \
    -subj "/CN=market-intel research result" 2>/dev/null \
  | gh secret set RESEARCH_RESULT_KEY --app actions --repo "$REPO" >/dev/null \
  || { echo "make_research_keys: RESEARCH_RESULT_KEY was NOT stored - the old certificate is untouched; run the script again" >&2; exit 1; }
echo "stored: RESEARCH_RESULT_KEY"

# 3. The certificate is public. Check that it is one before it replaces the old one.
openssl x509 -in "$CERT.new" -noout -pubkey 2>/dev/null | openssl pkey -pubin -noout -text 2>/dev/null \
  | grep -q "Public-Key: (3072 bit)" \
  || { echo "make_research_keys: the new certificate could not be read as an RSA 3072-bit one - run the script again" >&2; exit 1; }
mv -f "$CERT.new" "$CERT"
echo "written: $CERT (public; commit it)"
echo "done: both secrets are stored for $REPO; check their names and dates with: gh secret list --repo $REPO"
