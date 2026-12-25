// Closing Stowbay, or restarting it to update it. What would be lost or cut is asked about first.
import { create } from 'zustand';
import { useBackups } from '@/modules/backups/store';
import { unsaved } from '@/modules/editor/store';
import { isRunning, useTransfers } from '@/modules/transfers/store';

export interface Way {
    how: 'close' | 'restart';
    go: () => void;
}

export const useLeaving = create<{ asking: Way | null }>(() => ({ asking: null }));

export const ask = (asking: Way | null) => useLeaving.setState({ asking });

export const runningTransfers = () => useTransfers.getState().transfers.filter(isRunning).length;
export const runningBackups = () => Object.keys(useBackups.getState().progress).length;
export const isBusy = () => runningTransfers() + runningBackups() + unsaved().length > 0;

/** Goes at once if there is nothing to ask about. */
export const leave = (way: Way) => (isBusy() ? ask(way) : way.go());
