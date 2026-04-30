"use client";

import { useEffect } from "react";
import { ChevronRight, Folder, FolderOpen, Loader2, HardDrive } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFTPStore } from "../store/ftp-store";
import type { DirectoryTreeNode } from "../types";

interface TreeNodeProps {
    node: DirectoryTreeNode;
    level: number;
}

function TreeNode({ node, level }: TreeNodeProps) {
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
        <div>
            <div
                role="treeitem"
                tabIndex={0}
                aria-expanded={node.isExpanded}
                className={cn(
                    "group flex items-center gap-1 py-1.5 px-2 cursor-pointer transition-colors rounded-sm",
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
            >
                {/* Expand/Collapse */}
                <button
                    type="button"
                    onClick={handleToggle}
                    className={cn(
                        "p-0.5 rounded hover:bg-sidebar-border transition-colors",
                        "opacity-0 group-hover:opacity-100",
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

                {/* Icon */}
                {node.isExpanded ? (
                    <FolderOpen className="h-4 w-4 text-folder-icon shrink-0" />
                ) : (
                    <Folder className="h-4 w-4 text-folder-icon shrink-0" />
                )}

                {/* Name */}
                <span className="text-sm truncate">{node.name}</span>
            </div>

            {/* Children */}
            {node.isExpanded && node.children.length > 0 && (
                <div role="group">
                    {node.children.map((child) => (
                        <TreeNode key={child.path} node={child} level={level + 1} />
                    ))}
                </div>
            )}
        </div>
    );
}

export function DirectoryTree() {
    const { directoryTree, isTreeLoading, loadDirectoryTree, navigateTo, currentPath } = useFTPStore();

    useEffect(() => {
        loadDirectoryTree();
    }, [loadDirectoryTree]);

    const isRootActive = currentPath === "/";

    return (
        <nav className="py-2" role="tree" aria-label="Directory tree">
            {/* Root */}
            <div
                role="treeitem"
                tabIndex={0}
                className={cn(
                    "flex items-center gap-2 py-1.5 px-2 cursor-pointer transition-colors rounded-sm mx-2",
                    "hover:bg-sidebar-accent text-sidebar-foreground/80 hover:text-sidebar-foreground",
                    isRootActive && "bg-sidebar-accent text-sidebar-foreground font-medium"
                )}
                onClick={() => navigateTo("/")}
                onKeyDown={(e) => e.key === "Enter" && navigateTo("/")}
            >
                <HardDrive className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">Root</span>
            </div>

            {/* Loading state */}
            {isTreeLoading && (
                <div className="flex items-center gap-2 py-2 px-4 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="text-sm">Loading...</span>
                </div>
            )}

            {/* Tree nodes */}
            <div className="px-2">
                {directoryTree.map((node) => (
                    <TreeNode key={node.path} node={node} level={0} />
                ))}
            </div>
        </nav>
    );
}