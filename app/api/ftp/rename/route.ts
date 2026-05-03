import { getFTPClient } from "@/lib/ftp";
import { NextResponse } from "next/server";

export async function PUT(request: Request) {
    const client = await getFTPClient();
    try {
        const { oldPath, newPath } = await request.json();

        if (!oldPath || !newPath) {
            return NextResponse.json({ error: "Missing paths" }, { status: 400 });
        }

        await client.rename(oldPath, newPath);
        return NextResponse.json({ message: "Renamed successfully" });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}