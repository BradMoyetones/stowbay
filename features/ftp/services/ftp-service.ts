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

        const uploadedFiles: FTPFile[] = [];

        for (const file of files) {
            await delay(randomDelay());
            console.log(`[FTP] Uploading: ${file.name} (${file.size} bytes)`);

            const newFile: FTPFile = {
                name: file.name,
                type: 1,
                size: file.size,
                rawModifiedAt: new Date().toISOString(),
                modifiedAt: new Date().toISOString(),
                permissions: { user: 6, group: 4, world: 4 },
                group: "1024",
                user: "1021",
                uniqueID: `upload-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            };

            uploadedFiles.push(newFile);

            // Add to mock filesystem (temporary, will be lost on refresh)
            const targetDir = mockFileSystem[targetPath];
            if (targetDir) {
                targetDir.push(newFile);
            }
        }

        console.log(`[FTP] Successfully uploaded ${uploadedFiles.length} file(s)`);
        return { success: true, uploadedFiles };
    },

    /**
     * Delete files or directories
     */
    async deleteFiles(
        files: FTPFile[],
        currentPath: string
    ): Promise<{ success: boolean; deletedCount: number }> {
        console.log(`[FTP] Deleting ${files.length} item(s) from ${currentPath}`);
        await delay(randomDelay());

        for (const file of files) {
            console.log(`[FTP] Deleting: ${file.name}`);

            // Remove from mock filesystem
            const targetDir = mockFileSystem[currentPath];
            if (targetDir) {
                const index = targetDir.findIndex((f) => f.uniqueID === file.uniqueID);
                if (index !== -1) {
                    targetDir.splice(index, 1);
                }
            }

            // If it's a directory, also remove its contents
            if (file.type === 2) {
                const dirPath = joinPath(currentPath, file.name);
                delete mockFileSystem[dirPath];
                console.log(`[FTP] Removed directory contents: ${dirPath}`);
            }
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
        await delay(randomDelay());

        const newFile: FTPFile = {
            ...file,
            name: newName,
            modifiedAt: new Date().toISOString(),
        };

        // Update in mock filesystem
        const targetDir = mockFileSystem[currentPath];
        if (targetDir) {
            const index = targetDir.findIndex((f) => f.uniqueID === file.uniqueID);
            if (index !== -1) {
                targetDir[index] = newFile;
            }
        }

        console.log(`[FTP] Successfully renamed to ${newName}`);
        return { success: true, newFile };
    },

    /**
     * Create a new directory (mock)
     */
    async createDirectory(
        name: string,
        parentPath: string
    ): Promise<{ success: boolean; directory: FTPFile }> {
        console.log(`[FTP] Creating directory ${name} in ${parentPath}`);
        await delay(randomDelay());

        const newDir: FTPFile = {
            name,
            type: 2,
            size: 4096,
            rawModifiedAt: new Date().toISOString(),
            modifiedAt: new Date().toISOString(),
            permissions: { user: 7, group: 5, world: 5 },
            group: "1024",
            user: "1021",
            uniqueID: `dir-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        };

        // Add to parent directory
        const parentDir = mockFileSystem[parentPath];
        if (parentDir) {
            parentDir.push(newDir);
        }

        // Create empty directory entry
        const newPath = joinPath(parentPath, name);
        mockFileSystem[newPath] = [];

        console.log(`[FTP] Successfully created directory ${name}`);
        return { success: true, directory: newDir };
    },

    /**
     * Download a file (mock - just logs the action)
     */
    async downloadFile(file: FTPFile, currentPath: string): Promise<void> {
        console.log(`[FTP] Downloading file: ${file.name} from ${currentPath}`);
        await delay(randomDelay());
        console.log(`[FTP] Download complete: ${file.name} (${file.size} bytes)`);

        // In a real implementation, this would trigger a file download
        // For now, we just show an alert
        alert(`Mock download: ${file.name}\n\nIn production, this would download the file from ${joinPath(currentPath, file.name)}`);
    },
};

export type FTPService = typeof ftpService;
