import type { Entry } from '@stowbay/api';
import { cn } from 'cn';
import theme from 'material-icon-theme/dist/material-icons.json';
import { useTheme } from 'next-themes';

type Names = Record<string, string>;
interface Icons {
    fileNames: Names;
    fileExtensions: Names;
    languageIds: Names;
    folderNames: Names;
}

/** What VS Code calls these files. The theme leaves some of them to the language. */
const LANGUAGES: Names = {
    phtml: 'php',
    html: 'html',
    htm: 'html',
    css: 'css',
    js: 'javascript',
    json: 'json',
    yml: 'yaml',
    yaml: 'yaml',
    xml: 'xml',
    md: 'markdown',
    sql: 'sql',
    sh: 'shellscript',
    ini: 'ini',
    log: 'log',
    conf: 'properties',
    txt: 'plaintext',
};

function find({ fileNames, fileExtensions, languageIds, folderNames }: Icons, name: string, folder: boolean) {
    if (folder) return folderNames[name];
    if (fileNames[name]) return fileNames[name];
    // `a.tar.gz` is first a `tar.gz` and then a `gz`.
    const parts = name.split('.').slice(1);
    for (const icons of [(end: string) => fileExtensions[end], (end: string) => languageIds[LANGUAGES[end]]]) {
        for (let i = 0; i < parts.length; i++) {
            const icon = icons(parts.slice(i).join('.'));
            if (icon) return icon;
        }
    }
}

function iconFile(name: string, folder: boolean, light: boolean) {
    const lower = name.toLowerCase();
    const id =
        // The theme takes it for a code file, and it holds the settings of the site.
        (lower === '.htaccess' && 'settings') ||
        (light && find(theme.light as Icons, lower, folder)) ||
        find(theme as unknown as Icons, lower, folder) ||
        (folder ? theme.folder : theme.file);
    const { iconPath } = (theme.iconDefinitions as Record<string, { iconPath: string }>)[id];
    return iconPath.slice(iconPath.lastIndexOf('/') + 1);
}

export function FileIcon({ entry, className }: { entry: Pick<Entry, 'name' | 'folder'>; className?: string }) {
    const light = useTheme().resolvedTheme === 'light';
    return (
        <img
            alt=""
            draggable={false}
            src={`/icons/${iconFile(entry.name, entry.folder, light)}`}
            className={cn('size-[19px] shrink-0', className)}
        />
    );
}
