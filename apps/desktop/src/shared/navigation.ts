// What part of the app is on screen.
import { create } from 'zustand';

/** `notes`: what is new in a version. */
export type Section = 'files' | 'transfers' | 'backups' | 'trash' | 'settings' | 'notes';

interface State {
    section: Section;
    /** The open file that is on screen in the files section. Null is the folder. */
    tab: number | null;
}

export const useNavigation = create<State>(() => ({ section: 'files', tab: null }));

export const goTo = (section: Section) => useNavigation.setState({ section });

/** Without going to the files, if the person is somewhere else. */
export const setTab = (tab: number | null) => useNavigation.setState({ tab });

export const showTab = (tab: number | null) => useNavigation.setState({ section: 'files', tab });
