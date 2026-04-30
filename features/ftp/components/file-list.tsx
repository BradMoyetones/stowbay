"use client";

import { useEffect, useRef, useState } from "react";
import { useFTPStore } from "../store/ftp-store";
import { FileListHeader } from "./file-list-header";
import { FileListRow } from "./file-list-row";
import { FileListSkeleton } from "./file-list-skeleton";
import { FileListEmpty } from "./file-list-empty";
import { ContextMenu } from "./context-menu";
import type { FTPFile } from "../types";
import { cn } from "@/lib/utils";

interface FileListProps {
    onDragOver?: boolean;
}

export function FileList({ onDragOver }: FileListProps) {
    const { files, isLoading, clearSelection } = useFTPStore();
    const containerRef = useRef<HTMLDivElement>(null);

    // Context menu state
    const [contextMenu, setContextMenu] = useState<{
        x: number;
        y: number;
        file: FTPFile;
    } | null>(null);

    const handleContextMenu = (e: React.MouseEvent, file: FTPFile) => {
        setContextMenu({ x: e.clientX, y: e.clientY, file });
    };

    const handleCloseContextMenu = () => {
        setContextMenu(null);
    };

    // Handle click outside to clear selection
    const handleContainerClick = (e: React.MouseEvent) => {
        if (e.target === containerRef.current) {
            clearSelection();
        }
    };

    // Keyboard navigation
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                clearSelection();
                handleCloseContextMenu();
            }
            if ((e.metaKey || e.ctrlKey) && e.key === "a") {
                e.preventDefault();
                useFTPStore.getState().selectAll();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [clearSelection]);

    if (isLoading) {
        return <FileListSkeleton />;
    }

    if (files.length === 0) {
        return <FileListEmpty />;
    }

    return (
        <>
            <div
                ref={containerRef}
                role="grid"
                aria-label="File list"
                className={cn(
                    "flex-1 overflow-auto relative",
                    onDragOver && "ring-2 ring-primary ring-inset bg-primary/5"
                )}
                onClick={handleContainerClick}
            >
                <FileListHeader />
                <div role="rowgroup">
                    {files.map((file) => (
                        <FileListRow
                            key={file.uniqueID}
                            file={file}
                            onContextMenu={handleContextMenu}
                        />
                    ))}
                </div>
            </div>

            {contextMenu && (
                <ContextMenu
                    x={contextMenu.x}
                    y={contextMenu.y}
                    file={contextMenu.file}
                    onClose={handleCloseContextMenu}
                />
            )}
        </>
    );
}
