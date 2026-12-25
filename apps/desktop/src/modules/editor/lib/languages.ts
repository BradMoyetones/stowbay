import { LanguageDescription, LanguageSupport, StreamLanguage } from '@codemirror/language';
import { languages } from '@codemirror/language-data';

/** The one of `.htaccess`, that CodeMirror does not have. It only colours. */
const apache = StreamLanguage.define<{ start: boolean }>({
    name: 'apache',
    startState: () => ({ start: true }),
    token(stream, state) {
        if (stream.sol()) state.start = true;
        if (stream.eatSpace()) return null;
        const { start } = state;
        state.start = false;
        if (start && stream.match(/^#.*/)) return 'comment';
        if (start && stream.match(/^<\/?\w+/)) return 'keyword';
        if (start && stream.match(/^\w+/)) return 'variableName.function';
        if (stream.match(/^"(?:\\.|[^"\\])*"?/)) return 'string';
        if (stream.match(/^%\{[^}]*\}|^[$%]\d/)) return 'variableName.special';
        if (stream.match(/^\[[^\]\s]*\]$|^\d+(?=\s|$)|^(?:on|off)(?=\s|$)/i)) return 'atom';
        if (!stream.match(/^(?:[^\s"%$>]|[%$](?![{\d]))+/)) stream.next();
        return null;
    },
    languageData: { commentTokens: { line: '#' } },
});

const settings = languages.find((language) => language.name === 'Properties files')!;

const ALL = [
    LanguageDescription.of({ name: 'Apache', filename: /^\.ht\w+$/i, support: new LanguageSupport(apache) }),
    LanguageDescription.of({
        name: 'INI',
        filename: /^\.env(\..+)?$|\.(ini|conf|cnf|cfg|properties)$/i,
        load: () => settings.load(),
    }),
    ...languages,
];

/** The language of a file, by its name. It is loaded the first time it is needed. */
export const languageOf = (name: string) => LanguageDescription.matchFilename(ALL, name);
