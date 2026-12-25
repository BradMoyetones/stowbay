// The only place that talks to Tauri: the interface never imports `@tauri-apps` on its own. One file per area, like the
// commands in `src-tauri`.
import { editor } from './editor';
import { files } from './files';
import { sites } from './sites';
import { system } from './system';
import { transfers } from './transfers';
import { trash } from './trash';
import { versions } from './versions';

export const api = { sites, files, trash, editor, versions, transfers, system };

export { toApiError, type ApiError } from './errors';
export { isMac } from './system';
export type { Format, FileText, Found, OpenedFile, Seen } from './editor';
export type { Entry, Existing, Folder } from './files';
export type { Connected, Site } from './sites';
export type { QueueReport, Transfer } from './transfers';
export type { Trash, Trashed } from './trash';
export type { Version } from './versions';
