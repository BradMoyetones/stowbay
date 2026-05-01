"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useFTPStore } from "../store/ftp-store";
import { FileListHeader } from "./file-list-header";
import { FileListRow } from "./file-list-row";
import { FileListSkeleton } from "./file-list-skeleton";
import { FileListEmpty } from "./file-list-empty";
import { ContextMenu } from "./context-menu";
import type { FTPFile } from "../types";
import { cn } from "@/lib/utils";
import { FileGridItem } from "./file-grid-item";

interface FileListProps {
    onDragOver?: boolean;
}

// Constants for virtualization
const ROW_HEIGHT = 44; // Height of each row in list view
const GRID_ITEM_HEIGHT = 120; // Height of each item in grid view
const GRID_ITEM_MIN_WIDTH = 120; // Minimum width of grid items

export function FileList({ onDragOver }: FileListProps) {
    const { files, isLoading, viewMode, clearSelection } = useFTPStore();
    const listRef = useRef<HTMLDivElement>(null);
    const gridRef = useRef<HTMLDivElement>(null);
    const [containerWidth, setContainerWidth] = useState(800); // Default width

    // Context menu state
    const [contextMenu, setContextMenu] = useState<{
        x: number;
        y: number;
        file: FTPFile;
    } | null>(null);

    // Calculate grid columns based on container width
    const gridColumns = Math.max(1, Math.floor(containerWidth / GRID_ITEM_MIN_WIDTH));
    const gridRows = Math.ceil(files.length / gridColumns);

    // Update container width on resize for grid view
    useEffect(() => {
        if (viewMode !== "grid") return;

        const updateWidth = () => {
            if (gridRef.current) {
                setContainerWidth(gridRef.current.offsetWidth);
            }
        };

        updateWidth();
        const observer = new ResizeObserver(updateWidth);
        if (gridRef.current) {
            observer.observe(gridRef.current);
        }

        return () => observer.disconnect();
    }, [viewMode]);

    // Virtualizer for list view
    const listVirtualizer = useVirtualizer({
        count: files.length,
        getScrollElement: () => listRef.current,
        estimateSize: () => ROW_HEIGHT,
        overscan: 10,
    });

    // Virtualizer for grid view (virtualize rows, not individual items)
    const gridVirtualizer = useVirtualizer({
        count: gridRows,
        getScrollElement: () => gridRef.current,
        estimateSize: () => GRID_ITEM_HEIGHT,
        overscan: 3,
    });

    const handleContextMenu = useCallback((e: React.MouseEvent, file: FTPFile) => {
        setContextMenu({ x: e.clientX, y: e.clientY, file });
    }, []);

    const handleCloseContextMenu = useCallback(() => {
        setContextMenu(null);
    }, []);

    // Handle click outside to clear selection
    const handleContainerClick = useCallback((e: React.MouseEvent) => {
        if (e.target === e.currentTarget) {
            clearSelection();
        }
    }, [clearSelection]);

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
    }, [clearSelection, handleCloseContextMenu]);

    if (isLoading) {
        return <FileListSkeleton />;
    }

    if (files.length === 0) {
        return <FileListEmpty />;
    }

    // Grid view with virtualization
    if (viewMode === "grid") {
        const virtualRows = gridVirtualizer.getVirtualItems();

        return (
            <>
                <div
                    ref={gridRef}
                    role="grid"
                    aria-label="File grid"
                    className={cn(
                        "h-full overflow-y-auto p-4",
                        {
                            "ring-2 ring-primary ring-inset bg-primary/5": onDragOver
                        }
                    )}
                    onClick={handleContainerClick}
                >
                    <div
                        className="relative w-full"
                        style={{ height: `${gridVirtualizer.getTotalSize()}px` }}
                    >
                        {virtualRows.map((virtualRow) => {
                            const rowStartIndex = virtualRow.index * gridColumns;
                            const rowFiles = files.slice(rowStartIndex, rowStartIndex + gridColumns);

                            return (
                                <div
                                    key={virtualRow.key}
                                    className="absolute left-0 right-0"
                                    style={{
                                        top: `${virtualRow.start}px`,
                                        height: `${virtualRow.size}px`,
                                    }}
                                >
                                    <div
                                        className="grid gap-3 h-full"
                                        style={{
                                            gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))`
                                        }}
                                    >
                                        {rowFiles.map((file) => (
                                            <FileGridItem
                                                key={file.uniqueID}
                                                file={file}
                                                onContextMenu={handleContextMenu}
                                            />
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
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

    // List view with virtualization
    const virtualItems = listVirtualizer.getVirtualItems();

    return (
        <>
            <div
                className={cn(
                    "h-full flex flex-col",
                    {
                        "ring-2 ring-primary ring-inset bg-primary/5": onDragOver
                    }
                )}
            >
                <FileListHeader />
                <div
                    ref={listRef}
                    role="grid"
                    aria-label="File list"
                    className="flex-1 overflow-y-auto"
                    onClick={handleContainerClick}
                >
                    <div
                        className="relative w-full"
                        style={{ height: `${listVirtualizer.getTotalSize()}px` }}
                    >
                        {virtualItems.map((virtualItem) => {
                            const file = files[virtualItem.index];
                            return (
                                <div
                                    key={virtualItem.key}
                                    className="absolute left-0 right-0"
                                    style={{
                                        top: `${virtualItem.start}px`,
                                        height: `${virtualItem.size}px`,
                                    }}
                                >
                                    <FileListRow
                                        file={file}
                                        onContextMenu={handleContextMenu}
                                    />
                                </div>
                            );
                        })}
                    </div>
                    {/* {files.map((file) => (
                        <FileListRow
                            key={file.uniqueID}
                            file={file}
                            onContextMenu={handleContextMenu}
                        />
                    ))} */}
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
