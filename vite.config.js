import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  if (mode === 'production') {
    const requiredVariables = [
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_PUBLISHABLE_KEY',
      'VITE_TURNSTILE_SITE_KEY',
    ]
    const missingVariables = requiredVariables.filter((name) => !env[name]?.trim())
    if (missingVariables.length) {
      throw new Error(`Missing production environment variables: ${missingVariables.join(', ')}`)
    }

    const placeholderVariables = [
      ['VITE_SUPABASE_URL', /your-project-ref/i],
      ['VITE_SUPABASE_PUBLISHABLE_KEY', /your-public-key/i],
      ['VITE_TURNSTILE_SITE_KEY', /your-turnstile-site-key|^1x00000000000000000000aa$/i],
    ].filter(([name, pattern]) => pattern.test(env[name]))
      .map(([name]) => name)
    if (placeholderVariables.length) {
      throw new Error(`Replace placeholder production environment variables: ${placeholderVariables.join(', ')}`)
    }

    let supabaseUrl
    try {
      supabaseUrl = new URL(env.VITE_SUPABASE_URL)
    } catch {
      throw new Error('VITE_SUPABASE_URL must be a valid HTTPS URL for production.')
    }
    if (supabaseUrl.protocol !== 'https:') {
      throw new Error('VITE_SUPABASE_URL must use HTTPS for production.')
    }
  }

  return {
    plugins: [react(), tailwindcss()],
  }
})
