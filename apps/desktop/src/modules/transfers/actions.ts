// What the person does with the queue. If it does not work, it says so.
import { api, toApiError, type ApiError } from '@stowbay/api';
import { tell } from '@/shared/notify';

const act = (action: Promise<void>) => void action.catch((error) => tell('No se pudo hacer', error));

/** Without an id, all of them. */
export const pause = (id?: number) => act(api.transfers.pause(id));
/** Without an id, all of them. */
export const resume = (id?: number) => act(api.transfers.resume(id));
export const retry = (id: number) => act(api.transfers.retry(id));
export const remove = (ids: number[]) => act(api.transfers.remove(ids));
export const reveal = (id: number) => act(api.transfers.reveal(id));

/** Path and reason of what failed. */
export const readFailures = (id: number): Promise<[string, ApiError][]> =>
    api.transfers.failures(id).catch((error) => [['', toApiError(error)]]);
