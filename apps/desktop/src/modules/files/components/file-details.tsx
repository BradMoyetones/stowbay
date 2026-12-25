import type { ReactNode } from 'react';
import type { Entry } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Download, Pencil } from 'lucide-react';
import { Versions } from '@/modules/editor/components/versions';
import { useSites } from '@/modules/sites/store';
import { FileIcon } from '@/shared/components/file-icon';
import {
    count,
    displayName,
    explainPermissions,
    formatDate,
    formatPermissions,
    formatSize,
    nameOf,
} from '@/shared/format';
import { baseName, join } from '@/shared/path';
import { canEdit, download, edit } from '../actions';
import { useFiles } from '../store';

/** What is selected or, without anything, the open folder. */
export function FileDetails({ entries }: { entries: Entry[] }) {
    const path = useFiles((s) => s.path);
    const { id: site, name: siteName } = useSites((s) => s.site!);
    const selected = useFiles((s) => s.selected);
    const chosen = entries.filter((e) => selected.has(e.name));
    const [entry] = chosen;
    const folderName = nameOf(path) || siteName;
    const folders = (chosen.length ? chosen : entries).filter((e) => e.folder).length;

    if (!entry) {
        return (
            <Details
                icon={{ name: path === '/' ? 'base' : baseName(path), folder: true }}
                title={folderName}
                subtitle="Carpeta abierta"
                facts={[
                    ['Contiene', count(folders, 'carpeta', 'carpetas')],
                    ['', count(entries.length - folders, 'archivo', 'archivos')],
                ]}
            />
        );
    }
    const buttons = (
        <Button variant="secondary" className="flex-1" onClick={() => void download(chosen)}>
            <Download className="size-[15px]" /> Bajar
        </Button>
    );
    if (chosen.length > 1) {
        const size = chosen.reduce((sum, e) => sum + (e.kind === 'file' ? e.size : 0), 0);
        return (
            <Details
                icon={{ name: '', folder: folders > 0 }}
                title={count(chosen.length, 'elemento', 'elementos')}
                subtitle={folderName}
                facts={[
                    ['Carpetas', folders.toLocaleString('es')],
                    ['Archivos', (chosen.length - folders).toLocaleString('es')],
                    ['Tamaño de los archivos', formatSize(size)],
                ]}
            >
                {buttons}
            </Details>
        );
    }
    const facts: [string, string][] = [];
    if (entry.kind === 'file') facts.push(['Tamaño', formatSize(entry.size)]);
    if (entry.target !== null) facts.push(['Enlace a', displayName(entry.target)]);
    facts.push(['Modificado', formatDate(entry.modified)]);
    // The permissions of a link are always 777 and mean nothing.
    if (entry.permissions !== null && entry.kind !== 'link') {
        facts.push(['Permisos', `${formatPermissions(entry.permissions)}, ${explainPermissions(entry.permissions)}`]);
    }
    return (
        <Details
            icon={entry}
            title={displayName(entry.name)}
            subtitle={folderName}
            facts={facts}
            versions={
                entry.kind === 'file' && (
                    <Versions key={entry.name} site={site!} path={join(path, entry.name)} fresh={entry} />
                )
            }
        >
            {canEdit(entry) && (
                <Button variant="secondary" className="flex-1" onClick={() => void edit(entry)}>
                    <Pencil className="size-[15px]" /> Editar
                </Button>
            )}
            {buttons}
        </Details>
    );
}

function Details(props: {
    icon: Pick<Entry, 'name' | 'folder'>;
    title: string;
    subtitle: string;
    facts: [string, string][];
    versions?: ReactNode;
    children?: ReactNode;
}) {
    return (
        <aside aria-label="Detalles" className="flex h-full flex-col gap-4 overflow-y-auto px-[18px] py-5">
            <div className="flex items-center gap-3">
                <FileIcon entry={props.icon} className="size-10" />
                <div className="flex min-w-0 flex-col gap-0.5">
                    <h2 className="text-[15px] leading-5 font-semibold wrap-anywhere select-text">{props.title}</h2>
                    <p className="truncate text-[12.5px] text-muted-foreground">{props.subtitle}</p>
                </div>
            </div>
            {props.children && <div className="flex gap-2">{props.children}</div>}
            <dl className="flex flex-col gap-[7px]">
                {props.facts.map(([name, value], i) => (
                    <div key={i} className="flex justify-between gap-4">
                        <dt className="shrink-0 text-muted-foreground">{name}</dt>
                        <dd className="text-right wrap-anywhere select-text">{value}</dd>
                    </div>
                ))}
            </dl>
            {props.versions}
        </aside>
    );
}
