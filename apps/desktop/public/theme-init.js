// Sets the theme before the first paint. Same key and classes as next-themes (attribute="class").
try {
    const theme = localStorage.getItem('theme') || 'system';
    const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.add(dark ? 'dark' : 'light');
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
} catch {
    // Without localStorage, next-themes sorts it out when it mounts.
}
