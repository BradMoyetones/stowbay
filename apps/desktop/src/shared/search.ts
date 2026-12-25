/** Without capitals nor accents, so that `imagenes` finds `Imágenes`. */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/**
 * Those that have every word of `query`, in their name or in what `about` says of them. The most alike go first: the
 * same name, one that starts like that, one that has it, and then the rest. Those that are equally alike stay in order.
 */
export function search<T extends { name: string }>(items: T[], query: string, about: (item: T) => string = () => '') {
    const wanted = plain(query.trim());
    const words = wanted.split(/\s+/);
    const found: T[][] = [[], [], [], []];
    for (const item of items) {
        const name = plain(item.name);
        const has = (text: string) => words.every((word) => text.includes(word));
        if (name === wanted) found[0].push(item);
        else if (name.startsWith(wanted)) found[1].push(item);
        else if (has(name)) found[2].push(item);
        else if (has(`${name} ${plain(about(item))}`)) found[3].push(item);
    }
    return found.flat();
}
