import { readdirSync, readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Serves the icons of files and folders at `/icons/<name>.svg`, without a module for each of the 1,200. */
function fileIcons(): Plugin {
    const folder = 'node_modules/material-icon-theme/icons/';
    return {
        name: 'file-icons',
        configureServer(server) {
            server.middlewares.use('/icons/', (request, response, next) => {
                const name = request.url?.match(/^\/([\w.-]+\.svg)$/)?.[1];
                if (!name) return next();
                response.setHeader('Content-Type', 'image/svg+xml');
                response.end(readFileSync(folder + name));
            });
        },
        generateBundle() {
            for (const name of readdirSync(folder)) {
                this.emitFile({ type: 'asset', fileName: `icons/${name}`, source: readFileSync(folder + name) });
            }
        },
    };
}

export default defineConfig({
    plugins: [react(), tailwindcss(), fileIcons()],
    resolve: { alias: { '@': '/src', '@releases': '/releases' } },
    // Vite must not hide the errors of Rust.
    clearScreen: false,
    // Tauri expects this exact port. Not its default one, so it can run next to other Tauri apps.
    server: { port: 1430, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
});
