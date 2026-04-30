"use client";

import { useFTPStore } from "../store/ftp-store";
import { formatFileSize } from "../utils/helpers";

export function StatusBar() {
    const { files, selectedFiles, currentPath, isLoading } = useFTPStore();

    const totalFiles = files.filter((f) => f.type === 1).length;
    const totalFolders = files.filter((f) => f.type === 2).length;
    const totalSize = files.reduce((acc, f) => acc + (f.type === 1 ? f.size : 0), 0);
    const selectedCount = selectedFiles.size;

    const selectedSize = files
        .filter((f) => selectedFiles.has(f.uniqueID) && f.type === 1)
        .reduce((acc, f) => acc + f.size, 0);

    return (
        <footer className="flex items-center justify-between px-4 py-2 border-t border-border bg-card text-xs text-muted-foreground">
            <div className="flex items-center gap-4">
                <span>
                    {isLoading ? (
                        "Loading..."
                    ) : (
                        <>
                            {totalFolders} folder{totalFolders !== 1 && "s"}, {totalFiles} file
                            {totalFiles !== 1 && "s"}
                        </>
                    )}
                </span>
                {totalSize > 0 && (
                    <span className="hidden sm:inline">
                        Total: {formatFileSize(totalSize)}
                    </span>
                )}
            </div>

            <div className="flex items-center gap-4">
                {selectedCount > 0 && (
                    <span>
                        {selectedCount} selected
                        {selectedSize > 0 && ` (${formatFileSize(selectedSize)})`}
                    </span>
                )}
                <span className="font-mono hidden md:inline">{currentPath}</span>
            </div>
        </footer>
    );
}
