"use client";

import { ChevronRight, Home } from "lucide-react";
import { useFTPStore } from "../store/ftp-store";
import { getPathSegments } from "../utils/helpers";
import { cn } from "@/lib/utils";

export function Breadcrumbs() {
    const { currentPath, navigateTo } = useFTPStore();
    const segments = getPathSegments(currentPath);

    return (
        <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1 text-sm overflow-x-auto"
        >
            {segments.map((segment, index) => {
                const isLast = index === segments.length - 1;
                const isFirst = index === 0;

                return (
                    <div key={segment.path} className="flex items-center gap-1">
                        {index > 0 && (
                            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                        )}
                        <button
                            type="button"
                            onClick={() => navigateTo(segment.path)}
                            disabled={isLast}
                            className={cn(
                                "flex items-center gap-1.5 px-2 py-1 rounded-sm transition-colors",
                                "hover:bg-accent hover:text-accent-foreground",
                                isLast
                                    ? "text-foreground font-medium cursor-default hover:bg-transparent"
                                    : "text-muted-foreground"
                            )}
                        >
                            {isFirst && <Home className="h-4 w-4" />}
                            <span className="truncate max-w-[150px]">{segment.name}</span>
                        </button>
                    </div>
                );
            })}
        </nav>
    );
}
