import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from 'cn';
import { Newspaper, X } from 'lucide-react';
import { close, show } from '@/modules/editor/open';
import { useEditor } from '@/modules/editor/store';
import { useFiles } from '@/modules/files/store';
import { useSites } from '@/modules/sites/store';
import { closeNotes, useUpdates } from '@/modules/updates/store';
import { FileIcon } from '@/shared/components/file-icon';
import { displayName, nameOf } from '@/shared/format';
import { goTo, showTab, useNavigation } from '@/shared/navigation';
import { baseName } from '@/shared/path';
import { useShortcuts } from '@/shared/shortcuts';

/** The open folder, that is always the first one; an open file, by its id; or what is new in a version. */
type Id = null | number | 'notes';

function go(id: Id) {
    if (id === null) showTab(null);
    else if (id === 'notes') goTo('notes');
    else show(id);
}

const closeTab = (id: Id) => (id === 'notes' ? closeNotes() : id && close(id));

/** The open folder and the open files of this site, and what is new after updating. */
export function Tabs() {
    const site = useSites((s) => s.site);
    const path = useFiles((s) => s.path);
    const active = useNavigation((s): Id | undefined =>
        s.section === 'files' ? s.tab : s.section === 'notes' ? 'notes' : undefined
    );
    const docs = useEditor((s) => s.docs).filter((doc) => doc.site === site?.id);
    const hasNotes = useUpdates((s) => !!s.notes);
    const row = useRef<HTMLDivElement>(null);
    const ids: Id[] = [];
    if (site) ids.push(null, ...docs.map((doc) => doc.id));
    if (hasNotes) ids.push('notes');

    function step(by: number) {
        const { section, tab } = useNavigation.getState();
        const place = ids.indexOf(section === 'notes' ? section : tab) + by + ids.length;
        if (ids.length) go(ids[place % ids.length]);
    }
    useShortcuts({
        nextTab: () => step(1),
        previousTab: () => step(-1),
        closeTab: () => active !== undefined && closeTab(active),
    });
    useEffect(() => {
        row.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [active, ids.length]);

    function onKeyDown(event: KeyboardEvent) {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!by) return;
        event.preventDefault();
        step(by);
        requestAnimationFrame(() => row.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus());
    }

    if (!ids.length) return null;
    return (
        <div
            ref={row}
            role="tablist"
            aria-label="Pestañas"
            onKeyDown={onKeyDown}
            onWheel={(event) => (event.currentTarget.scrollLeft += event.deltaY)}
            // At its right there is always somewhere to drag the window from.
            className="mr-10 ml-1.5 flex min-w-0 scroll-pl-32 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
        >
            {/* Always in sight, however many files there are. */}
            {site && (
                <div role="presentation" className="sticky left-0 z-10 shrink-0 bg-sidebar">
                    <Tab
                        active={active === null}
                        icon={
                            <FileIcon
                                entry={{ name: path === '/' ? 'base' : baseName(path), folder: true }}
                                className={ICON}
                            />
                        }
                        name={nameOf(path) || site.name}
                        title={path}
                        onSelect={() => go(null)}
                    />
                </div>
            )}
            {docs.map((doc) => (
                <Tab
                    key={doc.id}
                    active={active === doc.id}
                    icon={<FileIcon entry={{ name: baseName(doc.path), folder: false }} className={ICON} />}
                    name={nameOf(doc.path)}
                    title={displayName(doc.path)}
                    onSelect={() => go(doc.id)}
                    onClose={() => closeTab(doc.id)}
                    dirty={doc.dirty}
                />
            ))}
            {hasNotes && (
                <Tab
                    active={active === 'notes'}
                    icon={<Newspaper className={cn(ICON, 'text-primary')} strokeWidth={1.75} />}
                    name="Novedades"
                    title="Novedades de Stowbay"
                    onSelect={() => go('notes')}
                    onClose={() => closeTab('notes')}
                />
            )}
        </div>
    );
}

const ICON = 'size-[17px]';

function Tab(props: {
    active: boolean;
    icon: ReactNode;
    name: string;
    title: string;
    onSelect: () => void;
    /** Without it, it is always there. */
    onClose?: () => void;
    /** There is something to save. */
    dirty?: boolean;
}) {
    const { active, onSelect, onClose } = props;
    return (
        <div
            role="tab"
            tabIndex={active ? 0 : -1}
            aria-selected={active}
            title={props.title}
            onClick={onSelect}
            onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') onSelect();
                else if (event.key === 'Delete') onClose?.();
            }}
            // The wheel button closes it, and does not start scrolling.
            onMouseDown={(event) => event.button === 1 && event.preventDefault()}
            onAuxClick={(event) => event.button === 1 && onClose?.()}
            className={cn(
                'group flex h-[30px] shrink-0 cursor-pointer items-center gap-[7px] rounded-lg px-[11px] outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset',
                active ? 'bg-secondary font-medium text-foreground' : 'text-muted-foreground hover:bg-foreground/5'
            )}
        >
            {props.icon}
            <span className="max-w-48 truncate">{props.name}</span>
            {onClose && <Close name={props.name} active={active} dirty={props.dirty} onClose={onClose} />}
        </div>
    );
}

/** A dot if there is something to save. The cross takes its place when the mouse comes. */
function Close(props: { name: string; active: boolean; dirty?: boolean; onClose: () => void }) {
    const { name, active, dirty, onClose } = props;
    return (
        <button
            type="button"
            tabIndex={-1}
            aria-label={`Cerrar ${name}`}
            onClick={(event) => {
                event.stopPropagation();
                onClose();
            }}
            className="group/close -mr-1.5 -ml-[5px] grid size-[18px] place-items-center rounded-sm hover:bg-foreground/10"
        >
            {dirty && (
                <span
                    role="img"
                    aria-label="Cambios sin guardar"
                    className="size-[7px] rounded-full bg-warning group-hover:hidden"
                />
            )}
            <X
                className={cn(
                    'size-[13px]',
                    dirty ? 'hidden group-hover:block' : active ? 'opacity-60' : 'opacity-0 group-hover:opacity-60',
                    'group-hover/close:opacity-100'
                )}
            />
        </button>
    );
}
