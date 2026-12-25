<div align="center">
  <img src="apps/desktop/public/app-icon.svg" alt="" width="140" height="140" />
  <h1>Stowbay</h1>
</div>

A desktop FTP file manager: browse your hosting, edit and transfer files, and keep backups of your sites. Built with
Tauri, React and Rust.

## Download

The installers for Windows, macOS and Linux are in [Releases](https://github.com/BradMoyetones/stowbay/releases/latest).
Once installed, Stowbay tells you when there is a new version.

## Layout

| Folder            | What it is                                                |
| ----------------- | --------------------------------------------------------- |
| `apps/desktop`    | The app: the interface and its Tauri shell                |
| `crates/engine`   | The FTP engine. It knows nothing about the interface      |
| `crates/queue`    | Transfers and deletions, that go on after closing the app |
| `crates/editor`   | Opening and saving text without stepping on anybody       |
| `crates/history`  | The versions of what is replaced                          |
| `crates/backup`   | Copies of a whole site, on their own, and restoring them  |
| `crates/database` | Opens and updates the SQLite files                        |
| `packages/ui`     | Design tokens and shadcn/ui components                    |
| `packages/api`    | The only door between the interface and Tauri             |

Inside the interface, `apps/desktop/src`:

| Folder    | What it is                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app`     | The window: its bar, its sides and what is on screen                                                                                                   |
| `modules` | One folder per area (`sites`, `files`, `trash`, `editor`, `transfers`, `backups`, `settings`, `updates`, `leaving`), with its state and its components |
| `shared`  | What any area can use: pieces of interface, formats, shortcuts. It knows nothing about the modules                                                     |

Each area is the only one that changes its state, and its components only show it. `structure.test.ts` checks it.

## Development

You need Node 22, pnpm, Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
pnpm install
pnpm tauri
```

The engine, the editor, the queue and the backups are tested against vsftpd, ProFTPD and Pure-FTPd, in Docker:

```sh
docker compose -f crates/engine/tests/servers/compose.yaml up -d --build --wait
cargo test -p stowbay-engine -p stowbay-editor -p stowbay-queue -p stowbay-backup -- --include-ignored
```

`pnpm check` runs everything CI does.

## Releasing

`pnpm release` changes the version, opens the notes to be written and creates the tag. The tag starts `release.yml`, that
builds the installers for each system and publishes them only if all of them ended well. The notes are in
`apps/desktop/releases`: the app shows `latest.md` after updating.

The previous web version lives in the [`legacy-nextjs`](https://github.com/BradMoyetones/stowbay/tree/legacy-nextjs) tag.

## License

[GPL-3.0](LICENSE)
