import { defineConfig } from 'vite';

// `vite build --mode artifact` produces one classic (non-module) script, game.js,
// so the claude.ai Artifact fragment can load it with a plain relative <script src>.
export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  return {
    base: './',
    build: {
      outDir: artifact ? 'artifact' : 'dist',
      emptyOutDir: true,
      target: 'es2020',
      // Fonts are inlined as data: URLs and decoded to ArrayBuffers at runtime,
      // which keeps the build free of any network fetch for typography.
      assetsInlineLimit: (file: string) => (file.endsWith('.woff2') ? true : undefined),
      rollupOptions: artifact
        ? {
            input: 'src/main.ts',
            output: { format: 'iife', entryFileNames: 'game.js', inlineDynamicImports: true },
          }
        : undefined,
    },
    test: {
      include: ['tests/**/*.test.ts'],
      environment: 'node',
    },
  };
});
