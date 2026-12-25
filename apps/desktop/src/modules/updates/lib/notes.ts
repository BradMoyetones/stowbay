// The notes of a version, as they are written in `releases`: a header in YAML and the text in Markdown.
import frontMatter from 'front-matter';

export interface Highlight {
    title: string;
    text: string;
    /** The anchor of the title that tells more about it. */
    to?: string;
}

export interface Heading {
    id: string;
    title: string;
    depth: number;
}

/** The anchor of a title. It comes from its text, so that the page and its index agree without talking to each other. */
export const slug = (text: string) =>
    text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/[\s-]+/g, '-');

const textOf = (value: unknown) => (typeof value === 'string' ? value : undefined);

const dateOf = (value: unknown) =>
    typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && !isNaN(Date.parse(value)) ? value : undefined;

function highlightOf(value: unknown): Highlight[] {
    const { title, text, to } = (value ?? {}) as Record<string, unknown>;
    return typeof title === 'string' && typeof text === 'string' ? [{ title, text, to: textOf(to) }] : [];
}

/** They can be from a version to come: what is missing in the header, or is not understood, is left out. */
export function parseNotes(raw: string) {
    let source: { attributes: Record<string, unknown>; body: string } = { attributes: {}, body: raw };
    try {
        source = frontMatter(raw);
    } catch {
        // Without a header that can be read, there is still the text.
    }
    const { title, description, version, date, highlights } = source.attributes ?? {};
    // A `#` in a block of code is not a title.
    const text = source.body.replace(/^```[\s\S]*?^```/gm, '');
    const headings = [...text.matchAll(/^(#{2,3})\s+(.+)$/gm)].map(([, marks, written]): Heading => {
        const title = written.replace(/[*`]/g, '').trim();
        return { id: slug(title), title, depth: marks.length };
    });
    return {
        title: textOf(title) ?? 'Novedades',
        description: textOf(description),
        version: textOf(version),
        /** `2026-12-25` */
        date: dateOf(date),
        highlights: Array.isArray(highlights) ? highlights.flatMap(highlightOf) : [],
        body: source.body,
        headings,
    };
}
