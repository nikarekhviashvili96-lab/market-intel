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
# standard input. This script prints only fixed sentences, and gh's own error text if gh fails (never a key). Do not
# add tracing, a variable that holds a key, or a second destination for a key: tests/test_research_keys_script.py
# fails on each of them.
#
# Run from anywhere inside the repository:   bash scripts/make_research_keys.sh
# Running it again replaces both keys and the certificate together.
# Exit 0 = both secrets stored and the certificate written. Any other exit: do NOT start a Research run - a secret
# may already hold a new or unusable value that no longer fits the committed certificate; run the script again until
# it ends with exit 0, then commit the certificate. 2 = stopped before any key was made, nothing was changed.
set +x
set -euo pipefail
unset GH_DEBUG DEBUG GH_HOST GH_REPO

REPO="github.com/nikarekhviashvili96-lab/market-intel"
CERT="ingest/research/result-certificate.crt"

case "$-" in *x*) echo "make_research_keys: tracing is on - stopped, nothing changed" >&2; exit 2 ;; esac
command -v openssl >/dev/null || { echo "make_research_keys: openssl not found - nothing changed" >&2; exit 2; }
command -v gh >/dev/null || { echo "make_research_keys: gh not found - nothing changed" >&2; exit 2; }
root="$(git rev-parse --show-toplevel)" || { echo "make_research_keys: not inside the repository - nothing changed" >&2; exit 2; }
cd "$root"
[ -d ingest/research ] || { echo "make_research_keys: ingest/research is not here - nothing changed" >&2; exit 2; }
gh auth status >/dev/null 2>&1 || { echo "make_research_keys: gh is not signed in - nothing changed" >&2; exit 2; }

# 1. The request key: 48 random bytes as 64 characters (ingest/research/sealed.py wants at least 32).
#    Both ends of a pipe run at once: if openssl fails after writing something, gh may still have stored it. So a
#    failure never claims that the old value is still there.
openssl rand -base64 48 2>/dev/null | gh secret set RESEARCH_REQUEST_KEY --app actions --repo "$REPO" >/dev/null || { echo "make_research_keys: FAILED at RESEARCH_REQUEST_KEY - it may now hold a new or unusable value; do not start Research; run the script again until it ends with 'done'" >&2; exit 1; }
echo "stored: RESEARCH_REQUEST_KEY"

# 2. The result key: one openssl call makes the RSA key and its certificate together. The private key goes to
#    standard output, which is the pipe to gh; the certificate goes to a new file beside the old one and takes its
#    place only after step 3. MSYS2_ARG_CONV_EXCL keeps Git Bash from rewriting "/CN=..." (L-003).
MSYS2_ARG_CONV_EXCL='*' openssl req -x509 -newkey rsa:3072 -noenc -keyout - -out "$CERT.new" -days 3650 -subj "/CN=market-intel research result" 2>/dev/null | gh secret set RESEARCH_RESULT_KEY --app actions --repo "$REPO" >/dev/null || { echo "make_research_keys: FAILED at RESEARCH_RESULT_KEY - it may now hold a new or unusable value that does not fit the committed certificate; do not start Research; run the script again until it ends with 'done'" >&2; exit 1; }
echo "stored: RESEARCH_RESULT_KEY"

# 3. The certificate is public. Check that it is one before it replaces the old one. (grep reads to the end: with -q
#    it would stop at the first match and openssl could fail on a closed pipe.)
openssl x509 -in "$CERT.new" -noout -pubkey 2>/dev/null | openssl pkey -pubin -noout -text 2>/dev/null | grep "Public-Key: (3072 bit)" >/dev/null || { echo "make_research_keys: FAILED at the certificate - RESEARCH_RESULT_KEY already holds the NEW key, which does not fit the committed certificate; do not start Research; run the script again until it ends with 'done'" >&2; exit 1; }
mv -f "$CERT.new" "$CERT" || { echo "make_research_keys: FAILED at moving the certificate - RESEARCH_RESULT_KEY already holds the NEW key, which does not fit the committed certificate; do not start Research; run the script again until it ends with 'done'" >&2; exit 1; }
echo "written: $CERT (public; commit it before any Research run)"
echo "done: both secrets are stored for $REPO; their names and dates: gh secret list --repo $REPO"
