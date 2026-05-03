import { getFTPClient } from "@/lib/ftp";
import { Writable } from "stream";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const path = searchParams.get("path");

    if (!path) return new Response("Invalid path", { status: 400 });

    const client = await getFTPClient();
    try {
        // Create a buffer to collect the file
        const chunks: any[] = [];
        const writableStream = new Writable({
            write(chunk, encoding, callback) {
                chunks.push(chunk);
                callback();
            }
        });

        await client.downloadTo(writableStream, path);
        const fileBuffer = Buffer.concat(chunks);
        const fileName = path.split("/").pop() || "file";

        return new Response(fileBuffer, {
            headers: {
                "Content-Disposition": `attachment; filename="${fileName}"`,
                "Content-Type": "application/octet-stream",
            },
        });
    } catch (error: any) {
        return new Response(error.message, { status: 500 });
    }
}