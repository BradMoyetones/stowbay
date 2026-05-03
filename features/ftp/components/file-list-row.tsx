"use client";

import { cn } from "@/lib/utils";
import type { FTPFile } from "../types";
import { FileIcon } from "./file-icon";
import { formatFileSize, formatDate, permissionsToString } from "../utils/helpers";
import { useFTPStore } from "../store/ftp-store";
import { joinPath } from "../utils/helpers";

interface FileListRowProps {
    file: FTPFile;
    onContextMenu?: (e: React.MouseEvent, file: FTPFile) => void;
}

export function FileListRow({ file, onContextMenu }: FileListRowProps) {
    const { selectedFiles, selectFile, selectRange, navigateTo, currentPath } = useFTPStore();
    const isSelected = selectedFiles.has(file.uniqueID);
    const isDirectory = file.type === 2;

    const handleClick = (e: React.MouseEvent) => {
        e.preventDefault();
        if (e.shiftKey) {
            selectRange(file.uniqueID);
        } else {
            selectFile(file.uniqueID, e.metaKey || e.ctrlKey);
        }
    };

    const handleDoubleClick = () => {
        if (isDirectory) {
            navigateTo(joinPath(currentPath, file.name));
        } else {
            // Abrir pestaña nueva con el editor
            window.open(`/file/edit${joinPath(currentPath, file.name)}`, '_blank');
        }
    };

    const handleContextMenu = (e: React.MouseEvent) => {
        e.preventDefault();
        if (!isSelected) {
            selectFile(file.uniqueID, false);
        }
        onContextMenu?.(e, file);
    };

    return (
        <div
            role="row"
            tabIndex={0}
            className={cn(
                "group flex items-center gap-3 px-3 py-2 cursor-pointer transition-colors duration-100",
                "border-b border-border/50 hover:bg-primary/30",
                "focus:outline-none focus:ring-1 focus:ring-primary/50 focus:ring-inset",
                {
                    "bg-primary text-primary-foreground hover:bg-primary/85": isSelected
                }
            )}
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
            onContextMenu={handleContextMenu}
            onKeyDown={(e) => {
                if (e.key === "Enter") handleDoubleClick();
            }}
        >
            {/* Icon */}
            <div className="shrink-0">
                <FileIcon file={file} size="md" />
            </div>

            {/* Name */}
            <div className="flex-1 min-w-0">
                <span className={cn(
                    "text-sm truncate block",
                    {
                        "font-medium": isDirectory,
                    }
                )}>
                    {file.name}
                </span>
            </div>

            {/* Size */}
            <div className="w-24 shrink-0 text-right">
                <span className="text-sm text-muted-foreground">
                    {isDirectory ? "--" : formatFileSize(file.size)}
                </span>
            </div>

            {/* Modified */}
            <div className="w-44 shrink-0 text-right hidden md:block">
                <span className="text-sm text-muted-foreground">
                    {formatDate(file.modifiedAt)}
                </span>
            </div>

            {/* Permissions */}
            <div className="w-32 shrink-0 text-right hidden lg:block">
                <span className="text-xs font-mono text-muted-foreground">
                    {permissionsToString(file.permissions)}
                </span>
                <span className="text-xs font-mono text-muted-foreground pl-2">
                    ({file.permissions.user}{file.permissions.group}{file.permissions.world})
                </span>
            </div>
        </div>
    );
}
