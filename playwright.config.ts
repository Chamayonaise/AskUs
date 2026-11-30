import { defineConfig, devices } from '@playwright/test'

// Tests E2E contre la stack Supabase LOCALE (npm run db:start + db:reset pour le seed).
// Le front tourne en mode dev pour disposer du panneau de connexion par mot de passe.
const PORT = 5174

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'fr-FR',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: 'groups.spec.ts' },
    // Le groupe actif est enregistré en base pour le compte : changer celui d'Alice pendant
    // que d'autres tests l'utilisent les perturberait. Ce test passe donc après tous les autres.
    {
      name: 'mobile-groups',
      use: { ...devices['Pixel 7'] },
      testMatch: 'groups.spec.ts',
      dependencies: ['mobile'],
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
