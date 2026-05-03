"use client";

import { create } from "zustand";
import type { FTPFile, SortField, SortDirection, ViewMode, DirectoryTreeNode } from "../types";
import { ftpService } from "../services/ftp-service";
import { joinPath, sortFiles } from "../utils/helpers";
import { sileo } from "sileo";

interface FTPStore {
    // State
    currentPath: string;
    files: FTPFile[];
    selectedFiles: Set<string>;
    isLoading: boolean;
    error: string | null;
    sortField: SortField;
    sortDirection: SortDirection;
    viewMode: ViewMode;
    directoryTree: DirectoryTreeNode[];
    isTreeLoading: boolean;

    // Navigation actions
    navigateTo: (path: string) => Promise<void>;
    navigateUp: () => Promise<void>;
    refresh: () => Promise<void>;

    // Selection actions
    selectFile: (fileId: string, multiSelect?: boolean) => void;
    selectRange: (fileId: string) => void;
    selectAll: () => void;
    clearSelection: () => void;
    getSelectedFiles: () => FTPFile[];

    // Sort/View actions
    setSortField: (field: SortField) => void;
    toggleSortDirection: () => void;
    setViewMode: (mode: ViewMode) => void;

    // File operations
    uploadFiles: (files: File[]) => Promise<void>;
    deleteSelected: () => Promise<void>;
    renameFile: (file: FTPFile, newName: string) => Promise<void>;
    createDirectory: (name: string) => Promise<void>;
    createFile: (name: string) => Promise<void>;
    downloadFile: (file: FTPFile) => Promise<void>;

    // Tree actions
    loadDirectoryTree: () => Promise<void>;
    toggleTreeNode: (path: string) => Promise<void>;
}

export const useFTPStore = create<FTPStore>((set, get) => ({
    // Initial state
    currentPath: "/",
    files: [],
    selectedFiles: new Set<string>(),
    isLoading: true,
    error: null,
    sortField: "name",
    sortDirection: "asc",
    viewMode: "list",
    directoryTree: [],
    isTreeLoading: false,

    // Navigation
    navigateTo: async (path: string) => {
        set({ isLoading: true, error: null, selectedFiles: new Set() });

        try {
            const files = await ftpService.listDirectory(path);
            const { sortField, sortDirection } = get();
            const sortedFiles = sortFiles(files, sortField, sortDirection);

            set({ currentPath: path, files: sortedFiles, isLoading: false });
        } catch (error) {
            set({
                error: error instanceof Error ? error.message : "Failed to load directory",
                isLoading: false
            });
        }
    },

    navigateUp: async () => {
        const { currentPath, navigateTo } = get();
        if (currentPath === "/") return;

        const parts = currentPath.split("/").filter(Boolean);
        parts.pop();
        const parentPath = parts.length === 0 ? "/" : "/" + parts.join("/");

        await navigateTo(parentPath);
    },

    refresh: async () => {
        const { currentPath, navigateTo } = get();
        await navigateTo(currentPath);
    },

    // Selection
    selectFile: (fileId: string, multiSelect = false) => {
        set((state) => {
            const newSelection = new Set(multiSelect ? state.selectedFiles : []);

            if (newSelection.has(fileId)) {
                newSelection.delete(fileId);
            } else {
                newSelection.add(fileId);
            }

            return { selectedFiles: newSelection };
        });
    },

    selectRange: (fileId: string) => {
        const { files, selectedFiles } = get();
        if (selectedFiles.size === 0) {
            set({ selectedFiles: new Set([fileId]) });
            return;
        }

        const lastSelectedId = Array.from(selectedFiles).pop()!;
        const lastIndex = files.findIndex((f) => f.uniqueID === lastSelectedId);
        const currentIndex = files.findIndex((f) => f.uniqueID === fileId);

        const start = Math.min(lastIndex, currentIndex);
        const end = Math.max(lastIndex, currentIndex);

        const rangeIds = files.slice(start, end + 1).map((f) => f.uniqueID);
        const newSelection = new Set([...selectedFiles, ...rangeIds]);

        set({ selectedFiles: newSelection });
    },

    selectAll: () => {
        const { files } = get();
        const allIds = files.map((f) => f.uniqueID);
        set({ selectedFiles: new Set(allIds) });
    },

    clearSelection: () => {
        set({ selectedFiles: new Set() });
    },

    getSelectedFiles: () => {
        const { files, selectedFiles } = get();
        return files.filter((f) => selectedFiles.has(f.uniqueID));
    },

    // Sort/View
    setSortField: (field: SortField) => {
        const { files, sortDirection } = get();
        const sortedFiles = sortFiles(files, field, sortDirection);
        set({ sortField: field, files: sortedFiles });
    },

    toggleSortDirection: () => {
        const { files, sortField, sortDirection } = get();
        const newDirection = sortDirection === "asc" ? "desc" : "asc";
        const sortedFiles = sortFiles(files, sortField, newDirection);
        set({ sortDirection: newDirection, files: sortedFiles });
    },

    setViewMode: (mode: ViewMode) => {
        set({ viewMode: mode });
    },

    // File operations
    uploadFiles: async (files: File[]) => {
        const { currentPath, refresh } = get();

        try {
            await sileo.promise(ftpService.uploadFiles(files, currentPath), {
                loading: { title: "Uploading files..." },
                success: { title: `${files.length} files uploaded successfully` },
                error: { title: "Upload failed", description: "Try again" },
            });
            await refresh();
        } catch (error) {
            set({ error: error instanceof Error ? error.message : "Upload failed" });
        }
    },

    deleteSelected: async () => {
        const { currentPath, getSelectedFiles, refresh, clearSelection } = get();
        const filesToDelete = getSelectedFiles();

        if (filesToDelete.length === 0) return;

        sileo.action({
            title: "Delete files",
            description: "Are you sure you want to delete these files?",
            button: {
                title: "Delete",
                onClick: async () => {
                    await sileo.promise(ftpService.deleteFiles(filesToDelete, currentPath), {
                        loading: { title: "Deleting files..." },
                        success: () => {
                            clearSelection();
                            refresh();
                            return { title: `${filesToDelete.length} files deleted successfully` }
                        },
                        error: (error: any) => {
                            set({ error: error instanceof Error ? error.message : "Delete failed" });
                            return { title: "Delete failed", description: error?.message || "Try again" }
                        },
                    });
                }
            },
        });
    },

    renameFile: async (file: FTPFile, newName: string) => {
        const { currentPath, refresh } = get();

        await sileo.promise(ftpService.rename(file, newName, currentPath), {
            loading: { title: "Renaming file..." },
            success: () => {
                refresh();
                return { title: "File renamed successfully" }
            },
            error: (error: any) => {
                set({ error: error instanceof Error ? error.message : "Rename failed" });
                return { title: "Rename failed", description: error?.message || "Try again" }
            },
        });

    },

    createDirectory: async (name: string) => {
        const { currentPath, refresh, loadDirectoryTree } = get();

        await sileo.promise(ftpService.createDirectory(name, currentPath), {
            loading: { title: "Creating directory..." },
            success: () => {
                return { title: "Directory created successfully" }
            },
            error: (error: any) => {
                set({ error: error instanceof Error ? error.message : "Create directory failed" });
                return { title: "Create directory failed", description: error?.message || "Try again" }
            },
        });

        await refresh();
        await loadDirectoryTree();
    },

    createFile: async (name: string) => {
        const { currentPath, refresh, loadDirectoryTree } = get();

        await sileo.promise(ftpService.createFile(name, currentPath), {
            loading: { title: "Creating file..." },
            success: () => {
                return { title: "File created successfully" }
            },
            error: (error: any) => {
                set({ error: error instanceof Error ? error.message : "Create file failed" });
                return { title: "Create file failed", description: error?.message || "Try again" }
            },
        });

        await refresh();
        await loadDirectoryTree();
    },

    downloadFile: async (file: FTPFile) => {
        const { currentPath } = get();
        await ftpService.downloadFile(file, currentPath);
    },

    // Tree
    loadDirectoryTree: async () => {
        set({ isTreeLoading: true });

        try {
            const rootContents = await ftpService.listDirectory("/");
            const rootDirs = rootContents.filter((f) => f.type === 2);
            const rootFiles = rootContents.filter(f => f.type === 1);

            const tree: DirectoryTreeNode[] = rootDirs.map((dir) => ({
                name: dir.name,
                path: joinPath("/", dir.name),
                children: [],
                files: [],
                isExpanded: false,
                isLoading: false,
            }));

            // Store root files in a special way - we'll handle them in the tree component
            set({ directoryTree: tree, isTreeLoading: false });
        } catch (error) {
            set({ isTreeLoading: false });
        }
    },

    toggleTreeNode: async (path: string) => {
        const { directoryTree } = get();

        const updateNode = async (nodes: DirectoryTreeNode[]): Promise<DirectoryTreeNode[]> => {
            return Promise.all(
                nodes.map(async (node) => {
                    if (node.path === path) {
                        if (node.isExpanded) {
                            return { ...node, isExpanded: false };
                        } else {
                            // Load children if not already loaded
                            if (node.children.length === 0 && node.files.length === 0) {
                                const contents = await ftpService.listDirectory(path);
                                const childDirs = contents.filter(f => f.type === 2);
                                const childFiles = contents.filter(f => f.type === 1);

                                const children: DirectoryTreeNode[] = childDirs.map((dir) => ({
                                    name: dir.name,
                                    path: joinPath(path, dir.name),
                                    children: [],
                                    files: [],
                                    isExpanded: false,
                                    isLoading: false,
                                }));
                                return { ...node, isExpanded: true, children, files: childFiles };
                            }
                            return { ...node, isExpanded: true };
                        }
                    }

                    if (node.children.length > 0) {
                        const updatedChildren = await updateNode(node.children);
                        return { ...node, children: updatedChildren };
                    }

                    return node;
                })
            );
        };

        const updatedTree = await updateNode(directoryTree);
        set({ directoryTree: updatedTree });
    },
}));
