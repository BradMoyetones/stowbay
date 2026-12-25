export const join = (folder: string, name: string) => (folder === '/' ? `/${name}` : `${folder}/${name}`);

export const parent = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/';

/** `/a/b` → `/`, `/a`, `/a/b`. */
export function ancestors(path: string): string[] {
    const parts = path.split('/').filter(Boolean);
    return ['/', ...parts.map((_, i) => `/${parts.slice(0, i + 1).join('/')}`)];
}

export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
