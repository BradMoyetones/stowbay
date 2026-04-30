import { Client } from "basic-ftp";

export async function GET() {

    const client = new Client();
    try {
        await client.access({
            host: process.env.FTP_HOST!,
            user: process.env.FTP_USER!,
            password: process.env.FTP_PASSWORD!,
            secure: false,
        });

        const files = await client.list();
        return Response.json(files);
    } catch (error) {
        console.log(error);
        return Response.json({ error }, { status: 500 });
    } finally {
        await client.close();
    }
}