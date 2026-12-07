/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

// Baudatum als TT.MM.JJJJ, erscheint unten in der App neben der Versionsnummer.
const today = new Date();
const buildDate = `${today.getDate()}.${today.getMonth() + 1}.${today.getFullYear()}`;

export default defineConfig({
  // Relative Pfade: Die App läuft so unter jeder Adresse
  // (localhost, GitHub Pages im Unterordner, Netlify), ohne Umbau.
  base: './',
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(buildDate),
  },
  // Fester Port: Der Browser merkt sich die Daten pro Adresse (inkl. Port).
  // Wechselt der Port, wäre die App "leer". Darum strictPort.
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: {
    environment: 'node',
    setupFiles: ['./src/test-setup.ts'],
  },
});
