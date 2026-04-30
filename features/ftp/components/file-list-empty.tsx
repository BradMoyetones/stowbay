"use client";

import { FolderOpen, Upload } from "lucide-react";

export function FileListEmpty() {
    return (
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
            <div className="relative mb-6">
                <FolderOpen className="h-16 w-16 text-muted-foreground/30" />
                <Upload className="h-6 w-6 text-muted-foreground/50 absolute -bottom-1 -right-1" />
            </div>
            <h3 className="text-lg font-medium text-foreground mb-2">
                This folder is empty
            </h3>
            <p className="text-sm text-muted-foreground max-w-[300px]">
                Drag and drop files here to upload, or use the upload button in the toolbar.
            </p>
        </div>
    );
}
