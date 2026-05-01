"use client";

import { cn } from "@/lib/utils";
import type { FTPFile } from "../types";
import { FileIcon } from "./file-icon";
import { formatFileSize } from "../utils/helpers";
import { useFTPStore } from "../store/ftp-store";
import { joinPath } from "../utils/helpers";

interface FileGridItemProps {
    file: FTPFile;
    onContextMenu?: (e: React.MouseEvent, file: FTPFile) => void;
}

export function FileGridItem({ file, onContextMenu }: FileGridItemProps) {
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
            role="gridcell"
            tabIndex={0}
            className={cn(
                "group flex flex-col items-center justify-center gap-2 p-4 rounded-lg cursor-pointer transition-all duration-150",
                "hover:bg-file-hover border border-transparent",
                "focus:outline-none focus:ring-2 focus:ring-primary/50",
                isSelected && "bg-file-selected border-primary/30 hover:bg-file-selected"
            )}
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
            onContextMenu={handleContextMenu}
            onKeyDown={(e) => {
                if (e.key === "Enter") handleDoubleClick();
            }}
        >
            {/* Icon */}
            <div className="flex items-center justify-center w-12 h-12">
                <FileIcon file={file} size="lg" />
            </div>

            {/* Name */}
            <div className="w-full text-center">
                <span className={cn(
                    "text-sm truncate block px-1",
                    isDirectory ? "text-foreground font-medium" : "text-foreground/90"
                )}>
                    {file.name}
                </span>
                {/* Size - only for files */}
                {!isDirectory && (
                    <span className="text-xs text-muted-foreground mt-0.5 block">
                        {formatFileSize(file.size)}
                    </span>
                )}
            </div>
        </div>
    );
}
