// What a file had before it was replaced.
import { useEffect, useState } from 'react';
import { api, toApiError, type ApiError, type FileText, type Version } from '@stowbay/api';
import { toast } from 'sonner';
import { reload } from '@/modules/files/store';
import { formatMoment, nameOf } from '@/shared/format';
import { tell } from '@/shared/notify';
import { parent } from '@/shared/path';
import { explainAll } from '@/shared/problems';
import { checkPath } from './sync';

/** They are read again when `fresh` changes. */
export function useVersions(site: number, path: string, fresh: unknown) {
    const [versions, setVersions] = useState<Version[]>([]);
    useEffect(() => {
        let there = true;
        api.versions.list(site, path).then((found) => there && setVersions(found), console.error);
        return () => {
            there = false;
        };
    }, [site, path, fresh]);
    return versions;
}

/** What something had, or why it is not known. */
export interface Content {
    text: string;
    /** Its encoding and its line breaks. */
    format: string;
    problem?: ApiError;
}

const read = (file: Promise<FileText | null>): Promise<Content> =>
    file.then(
        (file) => ({
            text: file?.content ?? '',
            format: file ? `${file.format.encoding} ${file.format.line_break} ${file.mixed}` : 'missing',
        }),
        (thrown) => ({ text: '', format: '', problem: toApiError(thrown) })
    );

export const readNow = (site: number, path: string) => read(api.editor.open(site, path));
export const readVersion = (id: number) => read(api.versions.read(id));

export const isSame = (a: Content, b: Content) =>
    !a.problem && !b.problem && a.text === b.text && a.format === b.format;

/** Why there is nothing to compare, if so. */
export function reason(now: Content, then: Content) {
    const problem = then.problem ?? now.problem;
    if (problem?.code === 'notText' || problem?.code === 'tooBig') return 'No es un texto que se pueda comparar.';
    if (problem) return explainAll(problem);
    if (isSame(now, then)) return 'Es igual que lo que hay ahora en el servidor.';
    if (now.text === then.text) return 'El texto es igual, pero no su codificación o sus saltos de línea.';
}

/** What there is now becomes one more version. Returns whether it could be done. */
export async function restoreVersion(site: number, path: string, { id, kept }: Version) {
    const name = nameOf(path);
    try {
        await api.versions.restore(site, path, id);
    } catch (error) {
        tell(`No se pudo restaurar ${name}`, error);
        return false;
    }
    toast.success(`${name} volvió a como estaba`, { description: formatMoment(kept) });
    reload(site, parent(path));
    checkPath(site, path);
    return true;
}
