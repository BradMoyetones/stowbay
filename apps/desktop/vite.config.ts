import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': '/src' } },
    // Vite must not hide the errors of Rust.
    clearScreen: false,
    // Tauri expects this exact port. Not its default one, so it can run next to other Tauri apps.
    server: { port: 1430, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
});
