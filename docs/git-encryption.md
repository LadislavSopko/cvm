# git-encryption.md — repo secrets encrypted with git-crypt

Secret system for this repo: **git-crypt**. All secrets live in `.00-secrets/` (the exceptions are rule 2
of `docs/SECURITY.md`), encrypted in git,
plaintext in your working tree.

## New machine / fresh clone (files look like binary / start with GITCRYPT)
    sudo apt-get install -y git-crypt          # Debian/Ubuntu (macOS: brew install git-crypt)
    read -rs K                                 # paste the base64 from the password manager: not echoed, not in the history
    printf '%s' "$K" | base64 -d > /tmp/k; unset K
    git-crypt unlock /tmp/k && (shred -u /tmp/k 2>/dev/null || rm -f /tmp/k)
    git-crypt status | grep 00-secrets         # now decrypted (plaintext)

## Daily use (already unlocked)
- Add/edit secrets in `.00-secrets/` → `git add` + `git commit` = encrypted automatically.
- `git pull` / `git checkout` = decrypted automatically in the working tree.
- Nothing secret goes outside `.00-secrets/`, except personal/per-developer files, the git-crypt key
  itself, and the API keys the project owner chose to keep in the MCP configuration (`.mcp.json`, `opencode.jsonc` or `opencode.json`).

## Key management
- Export (backup / another machine), in your own terminal, never through an agent: `git-crypt export-key - | base64 -w0`
  → save the base64 in your password manager.
- ⚠️ Without the key, encrypted secrets are UNRECOVERABLE. Only backup = password manager.

## A secret that no longer decrypts
A secret that no longer decrypts is repaired only by committing it again from its plaintext:
the copy of a working tree that still has it, or the source it came from (the provider, the password
manager). The commit that broke it went through an end-of-line conversion, so first the git-crypt lines
of `.gitattributes` are put right — last, with `-text` — or the new commit breaks the same way.
`check.py`, the check `/dev:j-init-secrets` runs, names such a file: `✗ cannot decrypt .00-secrets/<file>`.

## Verify
    git check-ignore .00-secrets/.key              # empty = git tracks it (not ignored)
    git-crypt status | grep 00-secrets             # encrypted
    git show HEAD:.00-secrets/<file> | head -c 9 | grep -a GITCRYPT   # match = encrypted in the repo
