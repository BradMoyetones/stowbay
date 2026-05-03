import { getFTPClient } from "@/lib/ftp";
import { NextResponse } from "next/server";
import { Readable } from "stream";
import path from "path";

// Subir múltiples archivos
export async function POST(request: Request) {
    const client = await getFTPClient();
    try {
        const formData = await request.formData();
        const targetPath = formData.get("path") as string || "/";

        // Obtenemos todos los archivos del FormData
        const files = formData.getAll("file") as File[];

        if (files.length === 0) {
            return NextResponse.json({ error: "No files provided" }, { status: 400 });
        }

        for (const file of files) {
            const arrayBuffer = await file.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            const stream = Readable.from(buffer);
            
            // Construimos la ruta completa de destino
            const fullPath = path.join(targetPath, file.name);
            
            await client.uploadFrom(stream, fullPath);
        }
        
        return NextResponse.json({ 
            success: true, 
            message: `${files.length} file(s) uploaded successfully` 
        });
    } catch (error: any) {
        console.error("[FTP POST ERROR]", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

// Borrar múltiples archivos o carpetas
export async function DELETE(request: Request) {
    const client = await getFTPClient();
    try {
        // Tu frontend envía { files: FTPFile[], currentPath: string }
        const { files, currentPath } = await request.json();

        if (!files || !Array.isArray(files)) {
            return NextResponse.json({ error: "Invalid file list" }, { status: 400 });
        }

        for (const file of files) {
            const itemPath = path.join(currentPath, file.name);
            
            if (file.type === 2) {
                // Es una carpeta. 
                // Nota: removeDir falla si la carpeta no está vacía. 
                // basic-ftp solo soporta borrado de carpetas vacías nativamente.
                await client.removeDir(itemPath);
            } else {
                // Es un archivo
                await client.remove(itemPath);
            }
        }

        return NextResponse.json({ 
            success: true, 
            deletedCount: files.length 
        });
    } catch (error: any) {
        console.error("[FTP DELETE ERROR]", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}