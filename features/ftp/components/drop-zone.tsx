"use client";

import { useCallback, useState } from "react";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFTPStore } from "../store/ftp-store";

interface DropZoneProps {
    children: React.ReactNode;
}

export function DropZone({ children }: DropZoneProps) {
    const [isDragging, setIsDragging] = useState(false);
    const [dragCounter, setDragCounter] = useState(0);
    const { uploadFiles, isLoading } = useFTPStore();

    const handleDragEnter = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setDragCounter((prev) => prev + 1);
        if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
            setIsDragging(true);
        }
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setDragCounter((prev) => {
            const newCount = prev - 1;
            if (newCount === 0) {
                setIsDragging(false);
            }
            return newCount;
        });
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
    }, []);

    const handleDrop = useCallback(
        async (e: React.DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
            setDragCounter(0);

            if (isLoading) return;

            const files = Array.from(e.dataTransfer.files);
            if (files.length > 0) {
                await uploadFiles(files);
            }
        },
        [uploadFiles, isLoading]
    );

    return (
        <div
            className="relative flex-1 flex flex-col"
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
        >
            {children}

            {/* Drop overlay */}
            {isDragging && (
                <div
                    className={cn(
                        "absolute inset-0 z-40 flex items-center justify-center",
                        "bg-background/90 backdrop-blur-sm",
                        "border-2 border-dashed border-primary rounded-lg m-2"
                    )}
                >
                    <div className="flex flex-col items-center gap-4 text-center">
                        <div className="p-4 rounded-full bg-primary/10">
                            <Upload className="h-10 w-10 text-primary" />
                        </div>
                        <div>
                            <h3 className="text-lg font-medium text-foreground">
                                Drop files to upload
                            </h3>
                            <p className="text-sm text-muted-foreground mt-1">
                                Release to upload files to the current directory
                            </p>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
