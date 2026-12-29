import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { execFileSync } from 'node:child_process'

export async function withEditor(run, opts = {}) {
  const executablePath =
    process.env.CHROME || execFileSync('which', ['chromium'], { encoding: 'utf8' }).trim()
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false },
    logLevel: 'error',
  })
  await server.listen()
  const browser = await chromium.launch({ executablePath, args: ['--mute-audio', '--disable-gpu'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...opts })
    const errors = []
    page.on('pageerror', (e) => errors.push(e))
    await page.goto(server.resolvedUrls.local[0])
    await page.locator('.play').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await run(page)
    if (errors.length) throw errors[0]
  } finally {
    await browser.close()
    await server.close()
  }
}
