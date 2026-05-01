export type FTPFile = {
    name: string;
    type: number; // 1 = file, 2 = directory
    size: number;
    rawModifiedAt: string;
    modifiedAt: string;
    permissions: {
        user: number;
        group: number;
        world: number;
    };
    group: string;
    user: string;
    uniqueID: string;
};

export type SortField = "name" | "size" | "modifiedAt";
export type SortDirection = "asc" | "desc";

export type ViewMode = "list" | "grid";

export interface FTPState {
    currentPath: string;
    files: FTPFile[];
    selectedFiles: Set<string>;
    isLoading: boolean;
    error: string | null;
    sortField: SortField;
    sortDirection: SortDirection;
    viewMode: ViewMode;
}

export interface DirectoryTreeNode {
    name: string;
    path: string;
    children: DirectoryTreeNode[];
    files: FTPFile[]; // Files in this directory
    isExpanded: boolean;
    isLoading: boolean;
}
