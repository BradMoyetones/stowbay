import { useState } from 'react';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@stowbay/ui/empty';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@stowbay/ui/resizable';
import { FilesView } from '@/components/files-view';
import { SiteDialog } from '@/components/site-dialog';
import { SECTIONS, Sidebar, type Section } from '@/components/sidebar';
import { TitleBar } from '@/components/title-bar';

export function App() {
    const [section, setSection] = useState<Section>('files');
    const { empty } = SECTIONS[section];

    return (
        <div className="flex h-full flex-col">
            <TitleBar />
            <ResizablePanelGroup className="min-h-0 flex-1">
                <ResizablePanel defaultSize={252} minSize={200} maxSize={420} groupResizeBehavior="preserve-pixel-size">
                    <Sidebar section={section} onSelect={setSection} />
                </ResizablePanel>
                <ResizableHandle className="w-0" />
                <ResizablePanel>
                    <div className="h-full pr-2.5 pb-2.5">
                        <main className="flex h-full overflow-hidden rounded-2xl border bg-background">
                            {empty ? (
                                <Empty>
                                    <EmptyHeader>
                                        <EmptyTitle>{empty.title}</EmptyTitle>
                                        <EmptyDescription>{empty.text}</EmptyDescription>
                                    </EmptyHeader>
                                </Empty>
                            ) : (
                                <FilesView />
                            )}
                        </main>
                    </div>
                </ResizablePanel>
            </ResizablePanelGroup>
            <SiteDialog />
        </div>
    );
}
