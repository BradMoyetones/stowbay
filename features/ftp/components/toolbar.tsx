"use client";

import { useRef } from "react";
import {
    RefreshCw,
    Upload,
    FolderPlus,
    Trash2,
    Grid,
    List,
    ArrowUp,
    FilePlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Breadcrumbs } from "./breadcrumbs";
import { useFTPStore } from "../store/ftp-store";
import { cn } from "@/lib/utils";
import { ModeToggle } from "@/components/mode-toggle";
import { Separator } from "@/components/ui/separator";

interface ToolbarProps {
    onCreateFolder: () => void;
    onCreateFile: () => void;
}

export function Toolbar({ onCreateFolder, onCreateFile }: ToolbarProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const {
        currentPath,
        selectedFiles,
        viewMode,
        isLoading,
        navigateUp,
        refresh,
        uploadFiles,
        deleteSelected,
        setViewMode,
    } = useFTPStore();

    const hasSelection = selectedFiles.size > 0;
    const canGoUp = currentPath !== "/";

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (files && files.length > 0) {
            await uploadFiles(Array.from(files));
        }
        // Reset input
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    };

    return (
        <div className="flex items-center justify-between gap-4 px-4 py-2 border-b border-border bg-card">
            {/* Left side - Navigation */}
            <div className="flex items-center gap-2 min-w-0">
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={navigateUp}
                    disabled={!canGoUp || isLoading}
                    className="h-8 w-8 shrink-0"
                    title="Go up"
                >
                    <ArrowUp />
                    <span className="sr-only">Go up</span>
                </Button>

                <Button
                    variant="ghost"
                    size="icon"
                    onClick={refresh}
                    disabled={isLoading}
                    className={cn("shrink-0", isLoading && "animate-spin")}
                    title="Refresh"
                >
                    <RefreshCw />
                    <span className="sr-only">Refresh</span>
                </Button>

                <div className="h-4 w-px bg-border mx-1" />

                <Breadcrumbs />
            </div>

            {/* Right side - Actions */}
            <div className="flex items-center gap-1 shrink-0">
                {/* Upload */}
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleFileSelect}
                    aria-hidden="true"
                />
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isLoading}
                >
                    <Upload />
                    <span className="hidden sm:inline">Upload</span>
                </Button>

                {/* New folder */}
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={onCreateFolder}
                    disabled={isLoading}
                >
                    <FolderPlus />
                    <span className="hidden sm:inline">New Folder</span>
                </Button>

                <Button
                    variant="ghost"
                    size="sm"
                    onClick={onCreateFile}
                    disabled={isLoading}
                >
                    <FilePlus />
                    <span className="hidden sm:inline">New File</span>
                </Button>

                {/* Delete */}
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={deleteSelected}
                    disabled={!hasSelection || isLoading}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                    <Trash2 />
                    <span className="hidden sm:inline">
                        Delete{hasSelection && ` (${selectedFiles.size})`}
                    </span>
                </Button>

                <Separator orientation="vertical" className="mr-2" />

                {/* View mode toggle */}
                <div className="flex items-center bg-secondary rounded-md">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setViewMode("list")}
                        className={cn(
                            "rounded-r-none",
                            viewMode === "list" && "bg-primary/10"
                        )}
                        title="List view"
                    >
                        <List />
                        <span className="sr-only">List view</span>
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setViewMode("grid")}
                        className={cn(
                            "rounded-l-none",
                            viewMode === "grid" && "bg-primary/10"
                        )}
                        title="Grid view"
                    >
                        <Grid />
                        <span className="sr-only">Grid view</span>
                    </Button>
                </div>
                <ModeToggle />
            </div>
        </div>
    );
}
