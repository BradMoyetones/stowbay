import { useEffect } from 'react';
import { api } from '@stowbay/api';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@stowbay/ui/empty';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@stowbay/ui/resizable';
import { Toaster } from '@stowbay/ui/sonner';
import { useTheme } from 'next-themes';
import { FilesView } from '@/components/files-view';
import { Questions } from '@/components/questions';
import { SiteDialog } from '@/components/site-dialog';
import { Sidebar } from '@/components/sidebar';
import { TitleBar } from '@/components/title-bar';
import { PANEL_ROWS } from '@/components/transfers-panel';
import { TransfersView } from '@/components/transfers-view';
import { TrashView } from '@/components/trash-view';
import { useStore } from '@/store';
import { isPending, useTransfers } from '@/transfers';

export function App() {
    const section = useStore((s) => s.section);
    const light = useTheme().resolvedTheme === 'light';
    const pending = useTransfers((s) => s.transfers.filter(isPending).length);
    // Above the transfers panel: its height with those rows.
    const bottom = 24 + (section === 'files' && pending ? 55 + 32 * Math.min(pending, PANEL_ROWS) : 0);
    useCloseQuestion();

    return (
        <div className="flex h-full flex-col">
            <TitleBar />
            <ResizablePanelGroup className="min-h-0 flex-1">
                <ResizablePanel defaultSize={252} minSize={200} maxSize={420} groupResizeBehavior="preserve-pixel-size">
                    <Sidebar />
                </ResizablePanel>
                <ResizableHandle className="w-0" />
                <ResizablePanel>
                    <div className="h-full pr-2.5 pb-2.5">
                        <main className="flex h-full overflow-hidden rounded-2xl border bg-background">
                            {section === 'files' && <FilesView />}
                            {section === 'transfers' && <TransfersView />}
                            {section === 'trash' && <TrashView />}
                            {section === 'backups' && (
                                <Empty>
                                    <EmptyHeader>
                                        <EmptyTitle>Todavía no hay copias</EmptyTitle>
                                        <EmptyDescription>Aquí verás las copias de tus sitios.</EmptyDescription>
                                    </EmptyHeader>
                                </Empty>
                            )}
                        </main>
                    </div>
                </ResizablePanel>
            </ResizablePanelGroup>
            <SiteDialog />
            <Questions />
            <Toaster theme={light ? 'light' : 'dark'} position="bottom-right" offset={{ bottom, right: 24 }} />
        </div>
    );
}

/** With something on its way, closing asks first. */
function useCloseQuestion() {
    useEffect(() => {
        const stop = api.onClose(() => {
            const running = useTransfers.getState().transfers.some((transfer) => transfer.state === 'queued');
            if (running) useStore.setState({ question: { kind: 'close' } });
            return running;
        });
        return () => void stop.then((stop) => stop());
    }, []);
}
