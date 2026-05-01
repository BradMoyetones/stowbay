"use client";

import { useEffect, useRef, useMemo } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronRight, Loader2, HardDrive } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFTPStore } from "../store/ftp-store";
import { FolderIconComponent, StandaloneFileIcon } from "./file-icon";
import type { DirectoryTreeNode, FTPFile } from "../types";

// Constants
const TREE_ITEM_HEIGHT = 28;

// Types for flattened tree
type FlattenedItem =
    | { type: "root" }
    | { type: "folder"; node: DirectoryTreeNode; level: number }
    | { type: "file"; file: FTPFile; level: number; parentPath: string };

// Flatten tree for virtualization
function flattenTree(
    nodes: DirectoryTreeNode[],
    level: number = 0
): FlattenedItem[] {
    const items: FlattenedItem[] = [];

    for (const node of nodes) {
        items.push({ type: "folder", node, level });

        if (node.isExpanded) {
            // Add child folders first
            items.push(...flattenTree(node.children, level + 1));

            // Then add files
            for (const file of node.files) {
                items.push({
                    type: "file",
                    file,
                    level: level + 1,
                    parentPath: node.path,
                });
            }
        }
    }

    return items;
}

// Tree File Component
interface TreeFileProps {
    file: FTPFile;
    level: number;
    parentPath: string;
}

function TreeFile({ file, level, parentPath }: TreeFileProps) {
    const { navigateTo, selectFile, currentPath } = useFTPStore();

    const handleClick = () => {
        if (currentPath !== parentPath) {
            navigateTo(parentPath);
        }
        setTimeout(() => {
            selectFile(file.uniqueID, false);
        }, 100);
    };

    // Align with folders: level indent + base padding + chevron button space
    const fileIndent = level * 12 + 8 + 20;

    return (
        <div
            role="treeitem"
            tabIndex={0}
            className={cn(
                "flex items-center gap-1.5 h-7 px-2 cursor-pointer transition-colors rounded-sm mx-1",
                "hover:bg-sidebar-accent text-sidebar-foreground/70 hover:text-sidebar-foreground"
            )}
            style={{ paddingLeft: `${fileIndent}px` }}
            onClick={handleClick}
            onKeyDown={(e) => e.key === "Enter" && handleClick()}
            title={file.name}
        >
            <StandaloneFileIcon name={file.name} size="sm" className="shrink-0" />
            <span className="text-xs truncate">{file.name}</span>
        </div>
    );
}

// Tree Folder Component
interface TreeFolderProps {
    node: DirectoryTreeNode;
    level: number;
}

function TreeFolder({ node, level }: TreeFolderProps) {
    const { currentPath, navigateTo, toggleTreeNode } = useFTPStore();
    const isActive = currentPath === node.path;

    const handleToggle = async (e: React.MouseEvent) => {
        e.stopPropagation();
        await toggleTreeNode(node.path);
    };

    const handleNavigate = () => {
        navigateTo(node.path);
    };

    return (
        <div
            role="treeitem"
            tabIndex={0}
            aria-expanded={node.isExpanded}
            className={cn(
                "flex items-center gap-1 h-7 px-2 cursor-pointer transition-colors rounded-sm mx-1",
                "hover:bg-sidebar-accent text-sidebar-foreground/80 hover:text-sidebar-foreground",
                isActive && "bg-sidebar-accent text-sidebar-foreground font-medium"
            )}
            style={{ paddingLeft: `${level * 12 + 8}px` }}
            onClick={handleNavigate}
            onKeyDown={(e) => {
                if (e.key === "Enter") handleNavigate();
                if (e.key === "ArrowRight" && !node.isExpanded) handleToggle(e as unknown as React.MouseEvent);
                if (e.key === "ArrowLeft" && node.isExpanded) handleToggle(e as unknown as React.MouseEvent);
            }}
            title={node.name}
        >
            {/* Expand/Collapse */}
            <button
                type="button"
                onClick={handleToggle}
                className={cn(
                    "p-0.5 rounded hover:bg-sidebar-border transition-colors",
                    "opacity-60 hover:opacity-100",
                    node.isExpanded && "opacity-100"
                )}
                aria-label={node.isExpanded ? "Collapse" : "Expand"}
            >
                {node.isLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                ) : (
                    <ChevronRight
                        className={cn(
                            "h-3 w-3 text-muted-foreground transition-transform duration-150",
                            node.isExpanded && "rotate-90"
                        )}
                    />
                )}
            </button>

            {/* Folder Icon */}
            <FolderIconComponent
                name={node.name}
                isOpen={node.isExpanded}
                size="sm"
                className="shrink-0"
            />

            {/* Name */}
            <span className="text-xs truncate">{node.name}</span>
        </div>
    );
}

// Root Item Component
function RootItem() {
    const { currentPath, navigateTo } = useFTPStore();
    const isActive = currentPath === "/";

    return (
        <div
            role="treeitem"
            tabIndex={0}
            className={cn(
                "flex items-center gap-2 h-7 px-3 cursor-pointer transition-colors rounded-sm mx-1",
                "hover:bg-sidebar-accent text-sidebar-foreground/80 hover:text-sidebar-foreground",
                isActive && "bg-sidebar-accent text-sidebar-foreground font-medium"
            )}
            onClick={() => navigateTo("/")}
            onKeyDown={(e) => e.key === "Enter" && navigateTo("/")}
        >
            <HardDrive className="h-4 w-4 text-primary" />
            <span className="text-xs font-medium">Root</span>
        </div>
    );
}

export function DirectoryTree() {
    const { directoryTree, isTreeLoading, loadDirectoryTree } = useFTPStore();
    const parentRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        loadDirectoryTree();
    }, [loadDirectoryTree]);

    // Flatten tree for virtualization
    const flattenedItems = useMemo<FlattenedItem[]>(() => {
        const items: FlattenedItem[] = [{ type: "root" }];
        items.push(...flattenTree(directoryTree));
        return items;
    }, [directoryTree]);

    // Virtual list
    const virtualizer = useVirtualizer({
        count: flattenedItems.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => TREE_ITEM_HEIGHT,
        overscan: 10,
    });

    const virtualItems = virtualizer.getVirtualItems();

    return (
        <nav
            ref={parentRef}
            className="h-full overflow-auto py-2"
            role="tree"
            aria-label="Directory tree"
        >
            {/* Loading state */}
            {isTreeLoading && (
                <div className="flex items-center gap-2 py-2 px-4 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="text-xs">Loading...</span>
                </div>
            )}

            {/* Virtualized tree */}
            <div
                className="relative w-full"
                style={{ height: `${virtualizer.getTotalSize()}px` }}
            >
                {virtualItems.map((virtualItem) => {
                    const item = flattenedItems[virtualItem.index];

                    return (
                        <div
                            key={virtualItem.key}
                            className="absolute left-0 right-0"
                            style={{
                                top: `${virtualItem.start}px`,
                                height: `${virtualItem.size}px`,
                            }}
                        >
                            {item.type === "root" && <RootItem />}
                            {item.type === "folder" && (
                                <TreeFolder node={item.node} level={item.level} />
                            )}
                            {item.type === "file" && (
                                <TreeFile
                                    file={item.file}
                                    level={item.level}
                                    parentPath={item.parentPath}
                                />
                            )}
                        </div>
                    );
                })}
            </div>
        </nav>
    );
}
