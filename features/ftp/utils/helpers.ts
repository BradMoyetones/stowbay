import type { FTPFile, SortDirection, SortField } from "../types";

export function formatFileSize(bytes: number): string {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function formatDate(dateString: string): string {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

export function permissionsToString(permissions: FTPFile["permissions"]): string {
    const toRwx = (num: number): string => {
        const r = num & 4 ? "r" : "-";
        const w = num & 2 ? "w" : "-";
        const x = num & 1 ? "x" : "-";
        return r + w + x;
    };
    return toRwx(permissions.user) + toRwx(permissions.group) + toRwx(permissions.world);
}

export function getFileExtension(filename: string): string {
    const parts = filename.split(".");
    return parts.length > 1 ? parts.pop()?.toLowerCase() || "" : "";
}

export function getFileIcon(file: FTPFile): string {
    if (file.type === 2) return "folder";

    const ext = getFileExtension(file.name);

    const iconMap: Record<string, string> = {
        // Images
        jpg: "image",
        jpeg: "image",
        png: "image",
        gif: "image",
        svg: "image",
        webp: "image",
        // Code
        js: "code",
        ts: "code",
        jsx: "code",
        tsx: "code",
        php: "code",
        py: "code",
        rb: "code",
        // Web
        html: "web",
        css: "web",
        scss: "web",
        // Config
        json: "config",
        xml: "config",
        yaml: "config",
        yml: "config",
        ini: "config",
        conf: "config",
        // Documents
        txt: "text",
        md: "text",
        pdf: "pdf",
        doc: "document",
        docx: "document",
        // Fonts
        woff: "font",
        woff2: "font",
        ttf: "font",
        otf: "font",
        // Archives
        zip: "archive",
        tar: "archive",
        gz: "archive",
        rar: "archive",
        // Logs
        log: "log",
    };

    return iconMap[ext] || "file";
}

export function sortFiles(
    files: FTPFile[],
    field: SortField,
    direction: SortDirection
): FTPFile[] {
    const sorted = [...files].sort((a, b) => {
        // Directories always come first
        if (a.type !== b.type) {
            return a.type === 2 ? -1 : 1;
        }

        let comparison = 0;

        switch (field) {
            case "name":
                comparison = a.name.localeCompare(b.name);
                break;
            case "size":
                comparison = a.size - b.size;
                break;
            case "modifiedAt":
                comparison = new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime();
                break;
        }

        return direction === "asc" ? comparison : -comparison;
    });

    return sorted;
}

export function joinPath(...parts: string[]): string {
    console.log("parts", parts);
    const joined = parts
        .map((part) => part.replace(/^\/+|\/+$/g, ""))
        .filter(Boolean)
        .join("/");
    return "/" + joined;
}

export function getParentPath(path: string): string {
    if (path === "/" || path === "") return "/";
    const parts = path.split("/").filter(Boolean);
    parts.pop();
    return "/" + parts.join("/");
}

export function getPathSegments(path: string): { name: string; path: string }[] {
    if (path === "/") return [{ name: "Root", path: "/" }];

    const parts = path.split("/").filter(Boolean);
    const segments = [{ name: "Root", path: "/" }];

    let currentPath = "";
    for (const part of parts) {
        currentPath += "/" + part;
        segments.push({ name: part, path: currentPath });
    }

    return segments;
}

export function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
