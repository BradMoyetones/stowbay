# Prompt

Build a full-screen modern FTP file manager web app using Next.js (App Router), React, TypeScript, and shadcn/ui.

This is a UI-first implementation with clean architecture and scalable structure. DO NOT install or use real FTP libraries. Instead, mock all backend interactions (simulate server behavior with temporary in-memory data and console logs).

---

## 🧠 CONTEXT

The app simulates a remote FTP file system explorer. The real backend will later use "basic-ftp": "^6.0.0", so design the architecture in a way that allows easy integration with that library later.

---

## 📦 SAMPLE DATA TYPE (IMPORTANT)

Use this TypeScript type based on real FTP response:

```ts
export type FTPFile = {
    name: string;
    type: number; // 1 = file, 2 = directory
    size: number;
    rawModifiedAt: string;
    modifiedAt: string;
    permissions: {
        user: number;
        group: number;
        world: number;
    };
    group: string;
    user: string;
    uniqueID: string;
};
```

Also create mock data based on this:

```ts
export const mockFiles: FTPFile[] = [
    {
        name: 'public_html',
        type: 2,
        size: 4096,
        rawModifiedAt: '2026-04-29T21:20:19.000Z',
        modifiedAt: '2026-04-29T21:20:19.000Z',
        permissions: { user: 7, group: 5, world: 0 },
        group: '65534',
        user: '1021',
        uniqueID: '1',
    },
    {
        name: 'index.php',
        type: 1,
        size: 1200,
        rawModifiedAt: '2026-04-20T19:19:02.000Z',
        modifiedAt: '2026-04-20T19:19:02.000Z',
        permissions: { user: 7, group: 5, world: 5 },
        group: '1024',
        user: '1021',
        uniqueID: '2',
    },
];
```

---

## 🧱 ARCHITECTURE (VERY IMPORTANT)

Use a clean and scalable structure like:

```
/app
  /ftp
    page.tsx

/features
  /ftp
    /components
    /hooks
    /services
    /store
    /types
    /utils
```

- Separate UI, logic, and data layers
- Use a service layer to simulate FTP operations
- Use hooks for state management
- Prefer Zustand or React state (no Redux unless necessary)

---

## ⚙️ MOCK SERVICE LAYER

Create a service like:

- listDirectory(path)
- changeDirectory(path)
- uploadFiles(files)
- deleteFiles(ids)

These should:

- return mock data
- simulate delay (setTimeout or Promise)
- log actions to console (e.g. "Uploading files to /public_html")

---

## 🖥️ UI / UX REQUIREMENTS

Design a modern file manager UI similar to VSCode / Finder:

### Layout

- Full screen layout
- Sidebar (directory tree - recursive)
- Main panel (file list)
- Top bar (breadcrumb navigation)
- Optional footer (status info)

### File List Features

- Table or grid view
- Icons for file vs folder
- Sort by name, size, date
- Multi-select (Ctrl/Cmd + click)
- Shift selection (optional bonus)

### Interactions

- Double click folder → navigate into it
- Breadcrumb navigation
- Right-click context menu:
    - Open
    - Delete
    - Rename (mock only)
    - Download (mock)

- Drag & drop upload into current directory

### UX DETAILS (IMPORTANT)

- Loading states (skeletons)
- Empty states
- Smooth transitions
- Hover states
- Selection highlight
- Accessibility basics

---

## 🔁 STATE MANAGEMENT

Handle:

- currentPath
- selectedFiles
- files in current directory
- loading states

---

## 🔌 FUTURE INTEGRATION PREP

Design services so later I can replace mock logic with real "basic-ftp" calls easily.

DO NOT tightly couple UI with mock data.

---

## 🎯 GOAL

Produce:

- Clean, readable, scalable code
- Good separation of concerns
- Realistic UX interactions
- Production-level structure (not a toy example)

---

Focus heavily on developer experience, maintainability, and UX polish.
