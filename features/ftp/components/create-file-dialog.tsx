"use client";

import { useState } from "react";
import { FolderPlus } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFTPStore } from "../store/ftp-store";

interface CreateFileDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function CreateFileDialog({ open, onOpenChange }: CreateFileDialogProps) {
    const [name, setName] = useState("");
    const [isCreating, setIsCreating] = useState(false);
    const { createFile } = useFTPStore();

    const handleCreate = async () => {
        if (!name.trim()) return;

        setIsCreating(true);
        try {
            await createFile(name.trim());
            setName("");
            onOpenChange(false);
        } finally {
            setIsCreating(false);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter" && name.trim()) {
            handleCreate();
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[400px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <FolderPlus />
                        Create New File
                    </DialogTitle>
                </DialogHeader>

                <div className="py-2">
                    <Input
                        placeholder="Folder name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={handleKeyDown}
                        disabled={isCreating}
                        autoFocus
                    />
                </div>

                <DialogFooter>
                    <Button
                        onClick={() => onOpenChange(false)}
                        disabled={isCreating}
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleCreate}
                        disabled={!name.trim() || isCreating}
                    >
                        {isCreating ? "Creating..." : "Create"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
