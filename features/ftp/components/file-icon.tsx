"use client";

import {
    Folder,
    File,
    FileImage,
    FileCode,
    FileText,
    FileJson,
    FileArchive,
    Globe,
    Type,
    ScrollText,
} from "lucide-react";
import type { FTPFile } from "../types";
import { getFileIcon } from "../utils/helpers";
import { cn } from "@/lib/utils";

interface FileIconProps {
    file: FTPFile;
    size?: "sm" | "md" | "lg";
    className?: string;
}

const sizeMap = {
    sm: "h-4 w-4",
    md: "h-5 w-5",
    lg: "h-8 w-8",
};

export function FileIcon({ file, size = "md", className }: FileIconProps) {
    const iconType = getFileIcon(file);
    const sizeClass = sizeMap[size];

    const baseClass = cn(sizeClass, className);

    const iconComponents: Record<string, React.ReactNode> = {
        folder: <Folder className={cn(baseClass, "text-folder-icon fill-folder-icon/20")} />,
        file: <File className={cn(baseClass, "text-file-icon")} />,
        image: <FileImage className={cn(baseClass, "text-emerald-400")} />,
        code: <FileCode className={cn(baseClass, "text-blue-400")} />,
        text: <FileText className={cn(baseClass, "text-muted-foreground")} />,
        config: <FileJson className={cn(baseClass, "text-amber-400")} />,
        web: <Globe className={cn(baseClass, "text-orange-400")} />,
        font: <Type className={cn(baseClass, "text-pink-400")} />,
        archive: <FileArchive className={cn(baseClass, "text-purple-400")} />,
        log: <ScrollText className={cn(baseClass, "text-gray-400")} />,
        pdf: <FileText className={cn(baseClass, "text-red-400")} />,
        document: <FileText className={cn(baseClass, "text-blue-300")} />,
    };

    return iconComponents[iconType] || iconComponents.file;
}
