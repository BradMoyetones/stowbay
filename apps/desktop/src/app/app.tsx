import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@stowbay/ui/resizable';
import { Toaster } from '@stowbay/ui/sonner';
import { useTheme } from 'next-themes';
import { BackupsView } from '@/modules/backups/components/backups-view';
import { BackupsQuestions } from '@/modules/backups/components/questions';
import { Editor } from '@/modules/editor/components/editor';
import { EditorQuestions } from '@/modules/editor/components/questions';
import { useEditor } from '@/modules/editor/store';
import { check } from '@/modules/editor/sync';
import { FilesView } from '@/modules/files/components/files-view';
import { FilesQuestions } from '@/modules/files/components/questions';
import { refresh } from '@/modules/files/store';
import { LeavingQuestion } from '@/modules/leaving/components/question';
import { SettingsView } from '@/modules/settings/components/settings-view';
import { SiteDialog } from '@/modules/sites/components/site-dialog';
import { PANEL_ROWS } from '@/modules/transfers/components/transfers-panel';
import { TransfersView } from '@/modules/transfers/components/transfers-view';
import { isPending, useTransfers } from '@/modules/transfers/store';
import { TrashQuestions } from '@/modules/trash/components/questions';
import { TrashView } from '@/modules/trash/components/trash-view';
import { NotesView } from '@/modules/updates/components/notes-view';
import { goTo, useNavigation } from '@/shared/navigation';
import { useShortcuts } from '@/shared/shortcuts';
import { Sidebar } from './sidebar';
import { TitleBar } from './title-bar';
import { useCloseApp } from './use-close-app';

/** What is on screen: each section, and the questions over it. */
export function App() {
    const section = useNavigation((s) => s.section);
    const tab = useNavigation((s) => (s.section === 'files' ? s.tab : null));
    const doc = useEditor((s) => s.docs.find((doc) => doc.id === tab));
    const light = useTheme().resolvedTheme === 'light';
    const pending = useTransfers((s) => s.transfers.filter(isPending).length);
    // Above the transfers panel, with its rows, or above the status bar of the editor.
    const panel = section === 'files' && !doc && pending ? 55 + 32 * Math.min(pending, PANEL_ROWS) : 0;
    const bottom = 24 + (doc ? 37 : panel);
    useCloseApp();
    useShortcuts({
        refresh: () => (doc ? void check(doc.id) : refresh()),
        settings: () => goTo('settings'),
    });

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
                            {section === 'files' && (doc ? <Editor doc={doc} /> : <FilesView />)}
                            {section === 'transfers' && <TransfersView />}
                            {section === 'trash' && <TrashView />}
                            {section === 'backups' && <BackupsView />}
                            {section === 'settings' && <SettingsView />}
                            {section === 'notes' && <NotesView />}
                        </main>
                    </div>
                </ResizablePanel>
            </ResizablePanelGroup>
            <SiteDialog />
            <FilesQuestions />
            <TrashQuestions />
            <EditorQuestions />
            <BackupsQuestions />
            <LeavingQuestion />
            <Toaster theme={light ? 'light' : 'dark'} position="bottom-right" offset={{ bottom, right: 24 }} />
        </div>
    );
}
