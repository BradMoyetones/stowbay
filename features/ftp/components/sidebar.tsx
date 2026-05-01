"use client";

import { HardDrive, Circle } from "lucide-react";
import { DirectoryTree } from "./directory-tree";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";

interface SidebarProps {
    className?: string;
}

export function Sidebar({ className }: SidebarProps) {
    return (
        <aside
            className={cn(
                "border-r border-sidebar-border bg-sidebar flex flex-col h-full overflow-hidden",
                className
            )}
        >
            {/* Header */}
            <div className="flex items-center gap-2 px-4 py-3 border-b border-sidebar-border">
                <HardDrive className="h-5 w-5 text-primary" />
                <span className="font-semibold text-sidebar-foreground">FTP Browser</span>
            </div>

            {/* Tree - takes all available space */}
            <div className="flex-1 min-h-0 overflow-hidden">
                <DirectoryTree />
            </div>

            {/* Footer */}
            <div className="px-4 py-2 border-t border-sidebar-border flex items-center gap-2 text-xs text-muted-foreground shrink-0">
                <Circle className="h-2 w-2 fill-green-500 text-green-500" />
                <span>Connected to server</span>
            </div>
        </aside>
    );
}
