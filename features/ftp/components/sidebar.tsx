"use client";

import { HardDrive } from "lucide-react";
import { DirectoryTree } from "./directory-tree";
import { cn } from "@/lib/utils";

interface SidebarProps {
    className?: string;
}

export function Sidebar({ className }: SidebarProps) {
    return (
        <aside
            className={cn(
                "w-60 border-r border-sidebar-border bg-sidebar flex flex-col",
                className
            )}
        >
            {/* Header */}
            <div className="flex items-center gap-2 px-4 py-3 border-b border-sidebar-border">
                <HardDrive className="h-5 w-5 text-primary" />
                <span className="font-semibold text-sidebar-foreground">FTP Browser</span>
            </div>

            {/* Tree */}
            <div className="flex-1 overflow-auto">
                <DirectoryTree />
            </div>

            {/* Footer */}
            <div className="px-4 py-3 border-t border-sidebar-border text-xs text-muted-foreground">
                <p>Connected to server</p>
            </div>
        </aside>
    );
}
