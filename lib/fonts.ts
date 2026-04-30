
import { Lexend, Geist, Geist_Mono } from "next/font/google";

const lexend = Lexend({
    subsets: ["latin"],
    variable: "--font-lexend",
});

const geistSans = Geist({
    variable: "--font-geist-sans",
    subsets: ["latin"],
});

const geistMono = Geist_Mono({
    variable: "--font-geist-mono",
    subsets: ["latin"],
});

export {
    lexend,
    geistSans,
    geistMono
}
