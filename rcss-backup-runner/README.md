# rcss-backup-runner (retired)

Cloudflare Worker + Container applications (BackupContainer, RepositoryContainer, RestoreBootstrapContainer) used by the `backuplook` panel to back up a VPS to an encrypted restic repository on Google Drive (via rclone) and to restore it onto a clean Ubuntu host over SSH.

- `worker-script/index.js` — Worker bundle (includes `@cloudflare/containers`).
- `worker-script/restore-agent.sh` — restore agent installed on the target host.
- `worker-script/bootstrap-restore.sh` — SSH bootstrap that installs the agent on the target.

Host names, repository paths and the panel origin have been replaced with placeholders (`vps-host`, `backuplook.example.com`). The container Dockerfile source was not recoverable. Bindings (names only) are listed in the top-level `.env.example`.
