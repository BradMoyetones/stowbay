import { getFTPClient } from "@/lib/ftp";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const path = searchParams.get("path") || "/";

    const client = await getFTPClient();
    try {
        await client.access({
            host: process.env.FTP_HOST!,
            user: process.env.FTP_USER!,
            password: process.env.FTP_PASSWORD!,
            secure: false,
        });

        const files = await client.list(path);
        return Response.json({ files });
    } catch (error) {
        client.close();
        throw error;
    }
}