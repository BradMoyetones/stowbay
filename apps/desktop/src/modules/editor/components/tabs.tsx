import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from 'cn';
import { X } from 'lucide-react';
import { useFiles } from '@/modules/files/store';
import { useSites } from '@/modules/sites/store';
import { FileIcon } from '@/shared/components/file-icon';
import { displayName, nameOf } from '@/shared/format';
import { showTab, useNavigation } from '@/shared/navigation';
import { baseName } from '@/shared/path';
import { useShortcuts } from '@/shared/shortcuts';
import { close, show } from '../open';
import { useEditor, type Doc } from '../store';

/** Null is the open folder, that is always the first one. */
const go = (tab: number | null) => (tab === null ? showTab(null) : show(tab));

/** The open folder and the open files of this site. */
export function Tabs() {
    const site = useSites((s) => s.site!);
    const path = useFiles((s) => s.path);
    const active = useNavigation((s) => (s.section === 'files' ? s.tab : undefined));
    const docs = useEditor((s) => s.docs).filter((doc) => doc.site === site.id);
    const row = useRef<HTMLDivElement>(null);
    const ids = [null, ...docs.map((doc) => doc.id)];

    const step = (by: number) => go(ids[(ids.indexOf(useNavigation.getState().tab) + by + ids.length) % ids.length]);
    useShortcuts({ nextTab: () => step(1), previousTab: () => step(-1), closeTab: () => active && close(active) });
    useEffect(() => {
        row.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [active, docs.length]);

    function onKeyDown(event: KeyboardEvent) {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!by) return;
        event.preventDefault();
        step(by);
        requestAnimationFrame(() => row.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus());
    }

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
            <div role="presentation" className="sticky left-0 z-10 shrink-0 bg-sidebar">
                <Tab
                    active={active === null}
                    icon={{ name: path === '/' ? 'base' : baseName(path), folder: true }}
                    name={nameOf(path) || site.name}
                    title={path}
                    onSelect={() => go(null)}
                />
            </div>
            {docs.map((doc) => (
                <Tab
                    key={doc.id}
                    active={active === doc.id}
                    icon={{ name: baseName(doc.path), folder: false }}
                    name={nameOf(doc.path)}
                    title={displayName(doc.path)}
                    onSelect={() => go(doc.id)}
                    onClose={() => close(doc.id)}
                >
                    <Close doc={doc} active={active === doc.id} />
                </Tab>
            ))}
        </div>
    );
}

function Tab(props: {
    active: boolean;
    icon: { name: string; folder: boolean };
    name: string;
    title: string;
    onSelect: () => void;
    onClose?: () => void;
    children?: ReactNode;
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
            <FileIcon entry={props.icon} className="size-[17px]" />
            <span className="max-w-48 truncate">{props.name}</span>
            {props.children}
        </div>
    );
}

/** A dot if there is something to save. The cross takes its place when the mouse comes. */
function Close({ doc, active }: { doc: Doc; active: boolean }) {
    return (
        <button
            type="button"
            tabIndex={-1}
            aria-label={`Cerrar ${nameOf(doc.path)}`}
            onClick={(event) => {
                event.stopPropagation();
                close(doc.id);
            }}
            className="group/close -mr-1.5 -ml-[5px] grid size-[18px] place-items-center rounded-sm hover:bg-foreground/10"
        >
            {doc.dirty && (
                <span
                    role="img"
                    aria-label="Cambios sin guardar"
                    className="size-[7px] rounded-full bg-warning group-hover:hidden"
                />
            )}
            <X
                className={cn(
                    'size-[13px]',
                    doc.dirty ? 'hidden group-hover:block' : active ? 'opacity-60' : 'opacity-0 group-hover:opacity-60',
                    'group-hover/close:opacity-100'
                )}
            />
        </button>
    );
}
