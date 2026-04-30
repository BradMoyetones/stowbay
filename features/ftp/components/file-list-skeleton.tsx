"use client";

import { Skeleton } from "@/components/ui/skeleton";

export function FileListSkeleton() {
    return (
        <div className="flex flex-col">
            {/* Header skeleton */}
            <div className="flex items-center gap-3 px-3 py-2 border-b border-border bg-card/50">
                <div className="w-5" />
                <Skeleton className="h-4 w-16" />
                <div className="flex-1" />
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-4 w-32 hidden md:block" />
                <Skeleton className="h-4 w-20 hidden lg:block" />
            </div>

            {/* Row skeletons */}
            {Array.from({ length: 8 }).map((_, i) => (
                <div
                    key={i}
                    className="flex items-center gap-3 px-3 py-2 border-b border-border/50"
                    style={{ animationDelay: `${i * 50}ms` }}
                >
                    <Skeleton className="h-5 w-5 rounded" />
                    <Skeleton className="h-4 flex-1 max-w-[200px]" />
                    <div className="flex-1" />
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="h-4 w-32 hidden md:block" />
                    <Skeleton className="h-4 w-20 hidden lg:block" />
                </div>
            ))}
        </div>
    );
}
