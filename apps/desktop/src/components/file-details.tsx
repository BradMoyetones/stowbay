import type { Entry } from '@stowbay/api';
import { displayName, explainPermissions, formatDate, formatPermissions, formatSize } from '@/lib/format';
import { baseName } from '@/lib/path';
import { useStore } from '@/store';
import { FileIcon } from './file-icon';

const count = (n: number, one: string, many: string) => `${n.toLocaleString('es')} ${n === 1 ? one : many}`;

/** The selected entry or, without one, the open folder. */
export function FileDetails({ entries }: { entries: Entry[] }) {
    const path = useStore((s) => s.path);
    const siteName = useStore((s) => s.site!.name);
    const selected = useStore((s) => s.selected);
    const entry = entries.find((e) => e.name === selected);
    const folderName = displayName(baseName(path)) || siteName;

    if (!entry) {
        const folders = entries.filter((e) => e.folder).length;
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
    const facts: [string, string][] = [];
    if (entry.kind === 'file') facts.push(['Tamaño', formatSize(entry.size)]);
    if (entry.target !== null) facts.push(['Enlace a', displayName(entry.target)]);
    facts.push(['Modificado', formatDate(entry.modified)]);
    // The permissions of a link are always 777 and mean nothing.
    if (entry.permissions !== null && entry.kind !== 'link') {
        facts.push(['Permisos', `${formatPermissions(entry.permissions)}, ${explainPermissions(entry.permissions)}`]);
    }
    return <Details icon={entry} title={displayName(entry.name)} subtitle={folderName} facts={facts} />;
}

function Details(props: {
    icon: Pick<Entry, 'name' | 'folder'>;
    title: string;
    subtitle: string;
    facts: [string, string][];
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
            <dl className="flex flex-col gap-[7px]">
                {props.facts.map(([name, value], i) => (
                    <div key={i} className="flex justify-between gap-4">
                        <dt className="shrink-0 text-muted-foreground">{name}</dt>
                        <dd className="text-right wrap-anywhere select-text">{value}</dd>
                    </div>
                ))}
            </dl>
        </aside>
    );
}
