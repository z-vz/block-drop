import { defineConfig } from 'vite';

// base './' keeps asset paths relative, so the build works on GitHub Pages
// and inside a Capacitor native wrapper later.
export default defineConfig({
  base: './',
  define: {
    // Build time (Sydney), shown in the level menu so you can tell which version is loaded.
    __BUILD__: JSON.stringify(
      new Date().toLocaleString('en-AU', {
        timeZone: 'Australia/Sydney',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }),
    ),
  },
});
