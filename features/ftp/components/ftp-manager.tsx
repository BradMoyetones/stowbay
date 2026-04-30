"use client";

import { useEffect, useState } from "react";
import { useFTPStore } from "../store/ftp-store";
import { Sidebar } from "./sidebar";
import { Toolbar } from "./toolbar";
import { FileList } from "./file-list";
import { StatusBar } from "./status-bar";
import { DropZone } from "./drop-zone";
import { CreateFolderDialog } from "./create-folder-dialog";

export function FTPManager() {
    const { navigateTo, loadDirectoryTree } = useFTPStore();
    const [showCreateFolder, setShowCreateFolder] = useState(false);

    // Initialize
    useEffect(() => {
        navigateTo("/");
        loadDirectoryTree();
    }, [navigateTo, loadDirectoryTree]);

    return (
        <div className="flex h-screen bg-background overflow-hidden">
            {/* Sidebar */}
            <Sidebar className="hidden md:flex" />

            {/* Main content */}
            <main className="flex-1 flex flex-col min-w-0">
                {/* Toolbar */}
                <Toolbar onCreateFolder={() => setShowCreateFolder(true)} />

                {/* File list with drop zone */}
                <DropZone>
                    <FileList />
                </DropZone>

                {/* Status bar */}
                <StatusBar />
            </main>

            {/* Create folder dialog */}
            <CreateFolderDialog
                open={showCreateFolder}
                onOpenChange={setShowCreateFolder}
            />
        </div>
    );
}
