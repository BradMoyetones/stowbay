import { getFTPClient } from "@/lib/ftp";
import { NextResponse } from "next/server";
import { Readable } from "stream";

// Obtener el contenido de un archivo (para el editor)
export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const path = searchParams.get("path");

    if (!path) return NextResponse.json({ error: "Path required" }, { status: 400 });

    const client = await getFTPClient();
    try {
        let content = "";
        // Usamos un Writable stream para capturar el contenido
        const { Writable } = await import("stream");
        const writable = new Writable({
            write(chunk, encoding, callback) {
                content += chunk.toString();
                callback();
            }
        });

        await client.downloadTo(writable, path);

        return NextResponse.json({ content });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

// Guardar cambios del editor
export async function PUT(request: Request) {
    const client = await getFTPClient();
    try {
        const { path: filePath, content } = await request.json();

        if (!filePath) return NextResponse.json({ error: "Path required" }, { status: 400 });

        // La mejor práctica en basic-ftp para actualizar es subir un stream
        const stream = Readable.from(content);

        // uploadFrom sobrescribe por defecto
        await client.uploadFrom(stream, filePath);

        return NextResponse.json({ success: true, message: "File saved successfully" });
    } catch (error: any) {
        console.error("[FTP UPDATE ERROR]", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}