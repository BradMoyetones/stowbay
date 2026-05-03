"use client";
import {
    FileIcon as SymbolFileIcon,
    FolderIcon as SymbolFolderIcon,
    DefaultFolderOpenedIcon
} from "@react-symbols/icons/utils";
import { Zip, PHP, Http } from "@react-symbols/icons/files";
import { FolderImages } from "@react-symbols/icons/folders";

import type { FTPFile } from "../types";

interface FileIconProps {
    file: FTPFile;
    size?: "sm" | "md" | "lg" | "xl";
    isOpen?: boolean;
    className?: string;
}

const sizeMap = {
    sm: 16,
    md: 20,
    lg: 32,
    xl: 48,
};

export function FileIcon({ file, size = "md", isOpen = false, className }: FileIconProps) {
    const pixelSize = sizeMap[size];
    const isDirectory = file.type === 2;

    if (isDirectory) {
        if (isOpen) {
            return (
                <DefaultFolderOpenedIcon
                    width={pixelSize}
                    height={pixelSize}
                    className={className}
                />
            );
        }
        return (
            <SymbolFolderIcon
                folderName={file.name}
                width={pixelSize}
                height={pixelSize}
                className={className}
                editFolderNameData={{
                    img: FolderImages,
                    public_html: Http
                }}
            />
        );
    }

    return (
        <SymbolFileIcon
            fileName={file.name}
            width={pixelSize}
            height={pixelSize}
            className={className}
            editFileExtensionData={{
                php: PHP,
                zip: Zip,
            }}
        />
    );
}

// Standalone folder icon for the tree (without file object)
interface FolderIconProps {
    name: string;
    isOpen?: boolean;
    size?: "sm" | "md" | "lg" | "xl";
    className?: string;
}

export function FolderIconComponent({ name, isOpen = false, size = "md", className }: FolderIconProps) {
    const pixelSize = sizeMap[size];

    if (isOpen) {
        return (
            <DefaultFolderOpenedIcon
                width={pixelSize}
                height={pixelSize}
                className={className}
            />
        );
    }

    return (
        <SymbolFolderIcon
            folderName={name}
            width={pixelSize}
            height={pixelSize}
            className={className}
            editFolderNameData={{
                img: FolderImages,
                public_html: Http
            }}
        />
    );
}

// Standalone file icon for the tree (without file object)
interface StandaloneFileIconProps {
    name: string;
    size?: "sm" | "md" | "lg" | "xl";
    className?: string;
}

export function StandaloneFileIcon({ name, size = "md", className }: StandaloneFileIconProps) {
    const pixelSize = sizeMap[size];

    return (
        <SymbolFileIcon
            fileName={name}
            width={pixelSize}
            height={pixelSize}
            className={className}
            editFileExtensionData={{
                php: PHP,
                zip: Zip,
            }}
        />
    );
}