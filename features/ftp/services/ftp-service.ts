import type { FTPFile } from "../types";
import { mockFileSystem, getDirectoriesFromPath } from "../utils/mock-data";
import { delay, joinPath } from "../utils/helpers";

// Simulated network delay range (ms)
const MIN_DELAY = 200;
const MAX_DELAY = 600;

function randomDelay(): number {
    return Math.floor(Math.random() * (MAX_DELAY - MIN_DELAY + 1)) + MIN_DELAY;
}

/**
 * FTP Service Layer
 * 
 * This service abstracts all FTP operations. Currently uses mock data,
 * but is designed to be easily replaced with real basic-ftp calls later.
 * 
 * All methods:
 * - Return Promises (simulating async network calls)
 * - Include artificial delays (simulating network latency)
 * - Log actions to console (for debugging)
 */
export const ftpService = {
    /**
     * List all files in a directory
     */
    async listDirectory(path: string): Promise<FTPFile[]> {
        const normalizedPath = path === "" ? "/" : path;
        console.log(`[FTP] Listing directory: ${normalizedPath}`);

        const response = await fetch(`/api/ftp/list?path=${normalizedPath}`);
        const data = await response.json();

        const files = data.files || [];
        console.log(`[FTP] Found ${files.length} items in ${normalizedPath}`);
        return files;
    },

    /**
     * Get directories for building the tree view
     */
    async getDirectories(path: string): Promise<FTPFile[]> {
        // Ahora haremos fetch real a /api/ftp/list?path=/
        const response = await fetch(`/api/ftp/list?path=${path}`);
        const data = await response.json();

        const directories = data.files;
        console.log(`[FTP] Found ${directories.length} directories in ${path}`);
        return directories;
    },

    /**
     * Check if a path exists and is a directory
     */
    async changeDirectory(path: string): Promise<boolean> {
        console.log(`[FTP] Changing directory to: ${path}`);
        await delay(randomDelay());

        const normalizedPath = path === "" ? "/" : path;
        const exists = normalizedPath in mockFileSystem;

        if (exists) {
            console.log(`[FTP] Successfully changed to ${path}`);
        } else {
            console.error(`[FTP] Directory not found: ${path}`);
        }

        return exists;
    },

    /**
     * Upload files to a directory (mock)
     */
    async uploadFiles(
        files: File[],
        targetPath: string
    ): Promise<{ success: boolean; uploadedFiles: FTPFile[] }> {
        console.log(`[FTP] Uploading ${files.length} file(s) to ${targetPath}`);

        try {
            const formData = new FormData();
            formData.append("path", targetPath);

            files.forEach((file) => {
                formData.append("file", file);
            });

            const response = await fetch("/api/ftp", {
                method: "POST",
                body: formData,
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Failed to upload files to FTP server");
            }

            console.log(`[FTP] ${files.length} file(s) uploaded successfully`);
            return { success: true, uploadedFiles: [] };
        } catch (error: any) {
            console.error("[FTP] Error uploading files:", error.message);
            return { success: false, uploadedFiles: [] };
        }
    },

    /**
     * Delete files or directories
     */
    async deleteFiles(
        files: FTPFile[],
        currentPath: string
    ): Promise<{ success: boolean; deletedCount: number }> {
        console.log(`[FTP] Deleting ${files.length} item(s) from ${currentPath}`);

        // Call FTP API to delete
        const response = await fetch("/api/ftp", {
            method: "DELETE",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                files,
                currentPath,
            }),
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Failed to delete files");
        }

        console.log(`[FTP] Successfully deleted ${files.length} item(s)`);
        return { success: true, deletedCount: files.length };
    },

    /**
     * Rename a file or directory (mock)
     */
    async rename(
        file: FTPFile,
        newName: string,
        currentPath: string
    ): Promise<{ success: boolean; newFile: FTPFile }> {
        console.log(`[FTP] Renaming ${file.name} to ${newName}`);

        // Call FTP API to rename
        const response = await fetch("/api/ftp/rename", {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                oldPath: joinPath(currentPath, file.name),
                newPath: joinPath(currentPath, newName),
            }),
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Failed to rename file");
        }

        const newFile: FTPFile = {
            ...file,
            name: newName,
            modifiedAt: new Date().toISOString(),
        };

        console.log(`[FTP] Successfully renamed to ${newName}`);
        return { success: true, newFile };
    },

    async createDirectory(
        name: string,
        parentPath: string
    ): Promise<{ success: boolean }> {
        try {
            const response = await fetch("/api/ftp/dir", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name,
                    parentPath,
                    type: "folder" // Indicamos que es carpeta
                }),
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.error);

            return { success: true };
        } catch (error: any) {
            console.error("[FTP] Error:", error.message);
            throw error;
        }
    },

    async createFile(
        name: string,
        parentPath: string
    ): Promise<{ success: boolean }> {
        try {
            const response = await fetch("/api/ftp/dir", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name,
                    parentPath,
                    type: "file" // Indicamos que es archivo
                }),
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.error);

            return { success: true };
        } catch (error: any) {
            console.error("[FTP] Error:", error.message);
            throw error;
        }
    },

    /**
     * Download a file
     */
    async downloadFile(file: FTPFile, currentPath: string): Promise<void> {
        console.log(`[FTP] Downloading file: ${file.name} from ${currentPath}`);

        const response = await fetch(`/api/ftp/download?path=${joinPath(currentPath, file.name)}`);

        if (!response.ok) {
            throw new Error(`Failed to download file: ${response.statusText}`);
        }

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);

        console.log(`[FTP] File downloaded: ${file.name} (${file.size} bytes)`);
    },

    /**
     * Get the text content of a file
     */
    async getFileContent(path: string): Promise<string> {
        const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
        const response = await fetch(`${baseUrl}/api/ftp/file?path=${encodeURIComponent(path)}`, { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.content;
    },

    /**
     * Save the new content to the server
     */
    async updateFileContent(path: string, content: string): Promise<boolean> {
        const response = await fetch("/api/ftp/file", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ path, content }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.success;
    }
};

export type FTPService = typeof ftpService;
