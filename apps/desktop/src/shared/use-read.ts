import { useEffect, useState } from 'react';
import { toApiError, type ApiError } from '@stowbay/api';

/** What `read` brings each time that `needs` changes. What arrives late is not of interest any more. */
export function useRead<T>(read: () => Promise<T>, needs: unknown[]): { data?: T; error?: ApiError } {
    const [state, setState] = useState<{ data?: T; error?: ApiError }>({});
    useEffect(() => {
        let current = true;
        setState({});
        read().then(
            (data) => current && setState({ data }),
            (error) => current && setState({ error: toApiError(error) })
        );
        return () => void (current = false);
    }, needs);
    return state;
}
