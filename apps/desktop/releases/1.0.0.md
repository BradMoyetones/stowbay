---
title: Stowbay 1.0
description: Your hosting as if it were a folder of your computer, with an editor that steps on nobody's work and backups that are made on their own.
version: v1.0.0
date: '2026-12-25'
highlights:
    - title: Your files, at hand
      text: Browse, upload, download, rename and drag. If the connection drops, it comes back on its own.
      to: your-files
    - title: Edit on the server
      text: Open a file, change it and save. If somebody else changed it meanwhile, you see both.
      to: the-editor
    - title: Backups on their own
      text: Every day or every week, only what changed. And you can go back to any of them.
      to: backups
    - title: Few things are final
      text: What you delete goes to a trash, and what you replace is kept for 30 days.
      to: trash-and-versions
---

Managing a site over FTP usually means a program from twenty years ago, a text editor next to it, and a copy of the site
that somebody made in March. Stowbay puts the three things in one window. This is its first version.

It speaks FTP, with encryption whenever the server offers it. Passwords are kept in the keychain of your system.

## Your files

- **Folders of any size.** One with 12,000 files opens in about half a second and scrolls without stopping.
- **Buscar archivos o comandos** (Search files or commands), on **Ctrl+K**, goes to a file of the folders that you have
  opened, to another site, or to anything the app does.
- **As a list or as a grid**, with the same keys as in the file manager of your system.
- **Several sites**, each with its colour. Changing from one to another takes two clicks.
- **The connection looks after itself.** Hostings close the ones that are quiet. Stowbay opens it again when it is
  needed, and tells you only if it cannot.
- **Certificates that your system does not know** are shown before trusting them, and only that one is trusted.

## Transfers

Drag files and folders from your computer to the window, or download them with the right button. Several go at the same
time, with how much is left and at what speed. Pause them, or close the app: they go on where they were.

If something fails, the rest goes on, and the list of what could not be done says why.

## The editor

A double click opens a file in its own tab, with colours for more than a hundred languages. **Ctrl+S** saves it on the
server.

- **Comparar** (Compare) shows what you are about to save, line by line.
- **If the file changed on the server** after you opened it, Stowbay does not write over it. It shows you what the other
  person changed and, if you did not touch the same lines, puts both together.
- It respects how the file was: its encoding, its line breaks and its permissions.

It edits text files of up to 5 MB.

## Trash and versions

What you delete goes to **Papelera** (Trash), on your own server and closed to visitors, until you empty it. Whatever
the app replaces, up to 5 MB, is kept on your computer first: you can compare any of those versions and put it back.

## Backups

In **Copias de seguridad** (Backups) you choose a site, a folder of your computer, and when: every day, every week or
only when you ask.

- **The first copy brings everything. The next ones, only what changed.** If one is cut, it goes on where it was.
- **They are normal folders.** You can open them without Stowbay.
- **30 days of history**, and never fewer than the last five copies.
- **Restoring** brings back a file, a folder or the whole site, and first shows what is going to change.
- **If many files disappear from the server at once**, Stowbay waits for you before counting them as deleted.
- **What you change by hand** in the folder of the copies is set aside, and never cleaned.

FTP does not reach the database of your site. If a plugin leaves a dump of it among your files, Stowbay finds it and
brings it. If there is none, it tells you.

## Next to the clock

Closing the window leaves Stowbay next to the clock, so that the backups are made at their time. In **Ajustes**
(Settings) you choose whether it stays there, whether it opens with your session, and what it tells you about.

## Light or dark

In **Ajustes → Apariencia** (Settings → Appearance), or from **Ctrl+K**: light, dark, or whatever your system uses.

## Updates

New versions arrive on their own: Stowbay tells you, and you decide when. After updating, a tab like this one tells what
is new.

## What it does not do yet

- SFTP.
- Searching in folders that you have not opened. FTP has no way to ask for it.
- Copying the database directly, without a plugin.
- Encrypting the backups. They are on your disk as they were on the server.

## Technical notes

- Built with Tauri 2, Rust and React. The FTP engine, the queue, the editor and the backups are separate crates, and are
  tested against vsftpd, ProFTPD and Pure-FTPd in each change.
- The installers for Windows are not signed by a known publisher yet, so SmartScreen warns about them. Updates are
  signed, and Stowbay only installs those that carry its signature.
- What was not saved in the editor is lost if the computer turns off.
