import { defineConfig } from 'vite';

// base './' keeps asset paths relative, so the build works on GitHub Pages
// and inside a Capacitor native wrapper later.
export default defineConfig({
  base: './',
});
