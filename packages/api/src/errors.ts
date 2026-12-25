/** What every command throws. `detail` is what the server or the system said, in its language. */
export interface ApiError {
    code:
        | 'untrustedCertificate'
        | 'timeout'
        | 'login'
        | 'refused'
        | 'tls'
        | 'noEncryption'
        | 'connection'
        | 'io'
        | 'passwordNeeded'
        | 'keychain'
        | 'database'
        | 'noSite'
        | 'tooMany'
        | 'incomplete'
        | 'incompleteList'
        | 'unlisted'
        | 'pathTooLong'
        | 'taken'
        | 'badName'
        | 'serverChanged'
        | 'history'
        /** Only from the interface: there is no such file. */
        | 'missing'
        | 'notText'
        | 'tooBig'
        | 'noSuchCharacter'
        | 'noVersion'
        | 'noPlan'
        | 'noFolder'
        | 'noSpace'
        | 'otherFolder'
        | 'copying'
        | 'stopped'
        /** Why a copy leaves something out on purpose. */
        | 'cache'
        | 'dependencies'
        | 'otherBackups'
        | 'log'
        | 'noDownloads'
        | 'unexpected';
    detail: string;
}

/** Tauri rejects with a plain text when the call itself is wrong. */
export function toApiError(error: unknown): ApiError {
    if (typeof error === 'object' && error && 'code' in error) return error as ApiError;
    return { code: 'unexpected', detail: String(error) };
}
