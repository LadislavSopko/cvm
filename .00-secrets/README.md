# .00-secrets/ — project secrets (git-crypt)

This folder holds ALL project secrets, encrypted with git-crypt.
Files are plaintext in your working tree, encrypted in git (commits/remote).

Rules:
- Put EVERY secret here. Nothing secret lives outside this folder.
  Only exceptions: personal/per-developer files, the git-crypt key itself (kept in a password manager),
  and the API keys the project owner chose to keep in the MCP configuration (`.mcp.json`, `opencode.jsonc` or `opencode.json`).
- On a new machine: `git-crypt unlock <key-from-your-password-manager>` before using the repo.
- Full runbook: `docs/git-encryption.md`.
- The git-crypt key is the ONLY backup — if lost, encrypted secrets are unrecoverable.
