import { getFTPClient } from "@/lib/ftp";
import { NextResponse } from "next/server";
import { Readable } from "stream";
import path from "path";

export async function POST(request: Request) {
    const client = await getFTPClient();
    try {
        const { name, parentPath, type } = await request.json();

        if (!name || !parentPath) {
            return NextResponse.json({ error: "Faltan datos obligatorios" }, { status: 400 });
        }

        const fullPath = path.join(parentPath, name);

        if (type === "folder") {
            // Crear Directorio
            await client.ensureDir(fullPath);
        } else {
            // Crear Archivo Vacío
            const emptyStream = Readable.from(Buffer.alloc(0));
            await client.uploadFrom(emptyStream, fullPath);
        }

        return NextResponse.json({ 
            success: true, 
            message: `${type === "folder" ? "Carpeta" : "Archivo"} creado con éxito` 
        });
    } catch (error: any) {
        console.error("[FTP CREATE ERROR]", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}