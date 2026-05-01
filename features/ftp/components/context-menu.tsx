"use client";

import { useEffect, useRef, useState } from "react";
import {
    FolderOpen,
    Download,
    Pencil,
    Trash2,
    Copy,
    FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useFTPStore } from "../store/ftp-store";
import type { FTPFile } from "../types";
import { joinPath } from "../utils/helpers";

interface ContextMenuProps {
    x: number;
    y: number;
    file: FTPFile;
    onClose: () => void;
}

interface MenuItem {
    label: string;
    icon: React.ReactNode;
    action: () => void;
    danger?: boolean;
    disabled?: boolean;
    divider?: boolean;
}

export function ContextMenu({ x, y, file, onClose }: ContextMenuProps) {
    const menuRef = useRef<HTMLDivElement>(null);
    const [isRenaming, setIsRenaming] = useState(false);
    const [newName, setNewName] = useState(file.name);
    const inputRef = useRef<HTMLInputElement>(null);

    const {
        currentPath,
        navigateTo,
        downloadFile,
        deleteSelected,
        renameFile,
        selectedFiles,
    } = useFTPStore();

    const isDirectory = file.type === 2;
    const selectedCount = selectedFiles.size;

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                onClose();
            }
        };

        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                onClose();
            }
        };

        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleEscape);

        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleEscape);
        };
    }, [onClose]);

    useEffect(() => {
        if (isRenaming && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [isRenaming]);

    // Adjust position if menu would go off screen
    const adjustedPosition = {
        x: Math.min(x, window.innerWidth - 200),
        y: Math.min(y, window.innerHeight - 300),
    };

    const handleRename = async () => {
        if (newName && newName !== file.name) {
            await renameFile(file, newName);
        }
        onClose();
    };

    const menuItems: MenuItem[] = [
        {
            label: isDirectory ? "Open" : "View",
            icon: <FolderOpen className="h-4 w-4" />,
            action: () => {
                if (isDirectory) {
                    navigateTo(joinPath(currentPath, file.name));
                }
                onClose();
            },
        },
        {
            label: "Download",
            icon: <Download className="h-4 w-4" />,
            action: async () => {
                await downloadFile(file);
                onClose();
            },
            disabled: isDirectory,
            divider: true,
        },
        {
            label: "Rename",
            icon: <Pencil className="h-4 w-4" />,
            action: () => {
                setIsRenaming(true);
            },
        },
        {
            label: "Copy Path",
            icon: <Copy className="h-4 w-4" />,
            action: () => {
                navigator.clipboard.writeText(joinPath(currentPath, file.name));
                onClose();
            },
        },
        {
            label: "Properties",
            icon: <FileText className="h-4 w-4" />,
            action: () => {
                alert(`File: ${file.name}\nSize: ${file.size} bytes\nModified: ${file.modifiedAt}\nOwner: ${file.user}:${file.group}`);
                onClose();
            },
            divider: true,
        },
        {
            label: selectedCount > 1 ? `Delete (${selectedCount})` : "Delete",
            icon: <Trash2 className="h-4 w-4" />,
            action: async () => {
                await deleteSelected();
                onClose();
            },
            danger: true,
        },
    ];

    if (isRenaming) {
        return (
            <div
                ref={menuRef}
                className="fixed z-50 bg-popover border border-border rounded-lg shadow-xl p-2"
                style={{ left: adjustedPosition.x, top: adjustedPosition.y }}
            >
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        handleRename();
                    }}
                >
                    <input
                        ref={inputRef}
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="w-full bg-input border border-border rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                        onBlur={handleRename}
                    />
                </form>
            </div>
        );
    }

    return (
        <div
            ref={menuRef}
            role="menu"
            className="fixed z-50 min-w-[180px] bg-popover border border-border rounded-lg shadow-xl py-1 animate-in fade-in-0 zoom-in-95"
            style={{ left: adjustedPosition.x, top: adjustedPosition.y }}
        >
            {menuItems.map((item, index) => (
                <div key={item.label}>
                    {item.divider && index > 0 && (
                        <div className="h-px bg-border my-1" />
                    )}
                    <button
                        type="button"
                        role="menuitem"
                        onClick={item.action}
                        disabled={item.disabled}
                        className={cn(
                            "w-full flex items-center gap-3 px-3 py-2 text-sm transition-colors",
                            "hover:bg-accent hover:text-accent-foreground",
                            "focus:outline-none focus:bg-accent",
                            {
                                "opacity-50 cursor-not-allowed hover:bg-transparent": item.disabled,
                                "text-destructive hover:bg-destructive/10 hover:text-destructive": item.danger
                            }
                        )}
                    >
                        {item.icon}
                        <span>{item.label}</span>
                    </button>
                </div>
            ))}
        </div>
    );
}
