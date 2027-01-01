# Change Log

All notable changes to the "github-sign-in" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [Unreleased]

- Add an opt-in Personal Access Token fallback using VS Code SecretStorage.
- Add PAT store and sign-out commands for GitHub.com and configured GitHub Enterprise hosts.

## [2.0.1] - 2027-01-01

- Replace broad auth-state cleanup scans with per-entry expiry queues.
- Bound identity-link writes and provider lookups in one SQLite transaction.

## [2.0.0] - 2026-12-25

- Deduplicate concurrent GitHub CLI status checks across activation, focus, refresh, and launch synchronization.
- Cache recent status results and invalidate them after authentication tasks complete.

## [1.2.3] - 2026-12-25

- Cache Apple client-secret JWTs and the imported signing key across authorization callbacks.
- Replace broad auth-state cleanup scans with per-entry expiry queues.
- Bound identity-link writes and provider lookups in one SQLite transaction.
- Serialize Git setup and workspace sync requests, coalescing concurrent triggers and avoiding stale status updates.
- Parallelize workspace repository synchronization with bounded concurrency while preserving per-repository errors.
- Initial release
