'use client'

import { FTPManager } from "@/features/ftp/components";
import { Toaster } from "sileo";
import { useTheme } from "next-themes";

export default function Home() {
    const { resolvedTheme } = useTheme();
    return (
        <>
            <FTPManager />
            <Toaster position='bottom-center' theme={resolvedTheme === 'light' ? 'dark' : 'light'} />
        </>
    );
}
