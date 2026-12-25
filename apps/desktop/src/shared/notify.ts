import { toApiError } from '@stowbay/api';
import { toast } from 'sonner';
import { explainAll } from './problems';

/** Says what could not be done, and why. */
export const tell = (title: string, thrown: unknown) =>
    void toast.error(title, { description: explainAll(toApiError(thrown)) });
