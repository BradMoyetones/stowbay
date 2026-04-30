"use client";

import { ArrowUp, ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFTPStore } from "../store/ftp-store";
import type { SortField } from "../types";

export function FileListHeader() {
    const { sortField, sortDirection, setSortField, toggleSortDirection } = useFTPStore();

    const handleSort = (field: SortField) => {
        if (sortField === field) {
            toggleSortDirection();
        } else {
            setSortField(field);
        }
    };

    const SortIcon = sortDirection === "asc" ? ArrowUp : ArrowDown;

    const headerClass = "text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground transition-colors flex items-center gap-1";

    return (
        <div className="flex items-center gap-3 px-3 py-2 border-b border-border bg-card/50 sticky top-0 z-10">
            {/* Icon spacer */}
            <div className="w-5 shrink-0" />

            {/* Name */}
            <div className="flex-1 min-w-0">
                <button
                    type="button"
                    className={cn(headerClass)}
                    onClick={() => handleSort("name")}
                >
                    Name
                    {sortField === "name" && <SortIcon className="h-3 w-3" />}
                </button>
            </div>

            {/* Size */}
            <div className="w-24 shrink-0 text-right">
                <button
                    type="button"
                    className={cn(headerClass, "justify-end")}
                    onClick={() => handleSort("size")}
                >
                    {sortField === "size" && <SortIcon className="h-3 w-3" />}
                    Size
                </button>
            </div>

            {/* Modified */}
            <div className="w-44 shrink-0 text-right hidden md:block">
                <button
                    type="button"
                    className={cn(headerClass, "justify-end")}
                    onClick={() => handleSort("modifiedAt")}
                >
                    {sortField === "modifiedAt" && <SortIcon className="h-3 w-3" />}
                    Modified
                </button>
            </div>

            {/* Permissions */}
            <div className="w-24 shrink-0 text-right hidden lg:block">
                <span className={cn(headerClass, "cursor-default hover:text-muted-foreground")}>
                    Permissions
                </span>
            </div>
        </div>
    );
}
