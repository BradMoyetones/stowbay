'use client';

import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { useRef, useState } from "react";
import { editor } from "monaco-editor"
import { Monaco } from "@monaco-editor/react";
import * as monaco from "monaco-editor"
import { createV0LightTheme, createV0Theme } from "@/lib/monaco-theme";
import { toast } from "sonner";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), { ssr: false })

type Props = {
    fileContent: string
    fileName: string
}

export default function FileEditor({ fileContent, fileName }: Props) {
    const { resolvedTheme } = useTheme();
    const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null)
    const [copyStatus, setCopyStatus] = useState<"idle" | "copied">("idle")


    const handleEditorWillMount = (monaco: Monaco) => {
        // Define the custom v0 theme
        monaco.editor.defineTheme("v0-dark", createV0Theme())
        monaco.editor.defineTheme("v0-light", createV0LightTheme())
    }

    function handleEditorDidMount(editor: any) {
        editorRef.current = editor

        editor.onDidChangeModelContent(() => {
            const currentValue = editor.getValue()
            // No actualices el estado aquí por cada letra
        })

        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
            const text = editor.getValue()
            // setFileContent(text) -> Implementar guardado en back
            toast.success("Saved")
        })
    }

    const handleCopy = () => {
        navigator.clipboard.writeText(fileContent)
        setCopyStatus("copied")
    }

    const handleDownload = () => {
        const blob = new Blob([fileContent], { type: "text/markdown" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = fileName
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
    }

    const getLanguage = (fileName: string) => {
        if (!fileName) return "plaintext"
        const extension = fileName.split(".")[fileName.split(".").length - 1]
        switch (extension) {
            case "js":
                return "javascript"
            case "jsx":
                return "jsx"
            case "ts":
                return "typescript"
            case "tsx":
                return "tsx"
            case "html":
                return "html"
            case "css":
                return "css"
            case "scss":
                return "scss"
            case "sass":
                return "sass"
            case "json":
                return "json"
            case "md":
                return "markdown"
            case "mdx":
                return "mdx"
            default:
                return "plaintext"
        }
    }

    return (
        <>
            <MonacoEditor
                height="100vh"
                language={getLanguage(fileName)}
                value={fileContent}
                theme={resolvedTheme === "dark" ? "v0-dark" : "v0-light"}
                beforeMount={handleEditorWillMount}
                onMount={handleEditorDidMount}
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
                    cursorSmoothCaretAnimation: "on",
                    wordWrap: "on",
                    wrappingIndent: "same",
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    padding: { top: 16, bottom: 16 },
                    renderWhitespace: "selection",
                    cursorBlinking: "expand",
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
                loading={
                    <div className="flex items-center justify-center h-full">
                        <div className="animate-pulse text-muted-foreground">Loading editor...</div>
                    </div>
                }
            />
        </>
    );
}