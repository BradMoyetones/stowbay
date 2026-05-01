import { Client } from "basic-ftp";

let globalClient: Client | null = null;

export async function getFTPClient() {
    if (globalClient && !globalClient.closed) {
        return globalClient;
    }

    console.log("Se reinició");

    globalClient = new Client();
    await globalClient.access({
        host: process.env.FTP_HOST!,
        user: process.env.FTP_USER!,
        password: process.env.FTP_PASSWORD!,
        secure: false,
    });

    return globalClient;
}