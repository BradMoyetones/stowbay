'use client';

import Editor from "@monaco-editor/react";
import { useTheme } from "next-themes";

export default function FileEditor({ fileContent }: { fileContent: string }) {
    const { resolvedTheme } = useTheme();
    return (
        <>
            <Editor
                height="100vh"
                defaultLanguage="html"
                defaultValue={fileContent}
                theme={resolvedTheme === "dark" ? "vs-dark" : "light"}
                options={{
                    readOnly: false,
                    minimap: { enabled: true },
                    fontSize: 14,
                    fontFamily: "'Geist Mono', 'Fira Code', 'Consolas', monospace",
                    lineNumbers: "on",
                    renderLineHighlight: "all",
                    guides: {
                        indentation: true,
                        highlightActiveIndentation: true,
                    },
                    wordWrap: "on",
                    wrappingIndent: "same",
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    padding: { top: 16, bottom: 16 },
                    renderWhitespace: "selection",
                    cursorBlinking: "smooth",
                    smoothScrolling: true,
                    folding: true,
                    foldingHighlight: true,
                    showFoldingControls: "mouseover",
                    bracketPairColorization: {
                        enabled: true,
                    },
                    lineDecorationsWidth: 10,
                    lineNumbersMinChars: 3,
                    glyphMargin: false,
                    scrollbar: {
                        vertical: "visible",
                        horizontal: "visible",
                        useShadows: false,
                        verticalScrollbarSize: 10,
                        horizontalScrollbarSize: 10,
                    },
                }}
            />
        </>
    );
}