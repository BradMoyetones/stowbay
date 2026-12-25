import type { Site } from '@stowbay/api';

const COLORS = ['#e8590c', '#2f7de1', '#2b8a3e', '#9c36b5', '#c2255c', '#0c8599', '#a16207'];

/** Its initial, with its colour. */
export function SiteBadge({ site }: { site: Site }) {
    return (
        <span
            aria-hidden
            className="grid size-5 shrink-0 place-items-center rounded-[5px] text-[11px] font-bold text-white uppercase"
            style={{ background: COLORS[(site.id! - 1) % COLORS.length] }}
        >
            {site.name[0]}
        </span>
    );
}
