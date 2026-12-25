import type { Place } from '@stowbay/api';
import { connect, isOpen, useSites } from '@/modules/sites/store';
import { goTo, type Section } from '@/shared/navigation';

/** Goes to what a notice of the system was about. */
export function openNotice({ section, site: id }: Place) {
    const site = useSites.getState().sites?.find((site) => site.id === id);
    if (site && !isOpen(id)) void connect(site);
    goTo(section as Section);
}
