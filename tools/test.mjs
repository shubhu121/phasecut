import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { withEditor } from './browser.mjs'

await withEditor(async (page) => {
  const button = (name) => page.getByRole('button', { name, exact: true })
  const action = async (name) => button(name).click()
  const cell = page.locator('[data-cell="2-0"]')
  const pressed = () => cell.getAttribute('aria-pressed')
  const select = (name, value) => page.getByLabel(name, { exact: true }).selectOption(value)
  const input = page.locator('input[type=file]')
  const download = async (name) => {
    const onDownload = page.waitForEvent('download', { timeout: 120000 })
    await action(name)
    return await onDownload
  }
  const analysis = await page.evaluate(async () => {
    const { sample, position } = await import('/src/project.ts')
    const session = await sample()
    return {
      bpm: session.track.tempo,
      steps: [0, 0.49, 0.5, 7.5, 8].map((t) => position(session, t).step),
      hits: Object.values(session.track.beats).map((b) => b.hits.length),
    }
  })
  console.log('Detected tempo, clock and band events:', analysis)
  assert.deepEqual(analysis.steps, [0, 0, 1, 15, 0])
  assert.ok(analysis.hits.every((b) => b > 1))
  assert.ok(Math.abs(analysis.bpm - 120) < 2)
  assert.equal(await pressed(), 'false')
  await cell.click()
  assert.equal(await pressed(), 'true')
  await action('Undo')
  assert.equal(await pressed(), 'false')
  await action('Redo')
  assert.equal(await pressed(), 'true')
  await action('Clear')
  assert.equal(await page.locator('.cells button[aria-pressed=true]').count(), 0)
  await action('Randomize')
  assert.equal((await page.locator('.cells:has(button[aria-pressed=true])').count()) > 0, true)
  await action('Play')
  await page.waitForFunction(() => document.querySelector('.time span').textContent >= '00:00.55')
  await action('Pause')
  await action('Restart')
  await page.locator('.waveform').click({ position: { x: 100, y: 10 } })
  assert.notEqual(await page.locator('.time span').first().innerText(), '00:00.00')
  await action('Restart')
  await select('Glitch style', 'Pixelate')
  await select('Color treatment', 'Duotone')
  await select('Step rate', 'Kick')
  await select('Aspect ratio', '9:16')
  await page.waitForFunction(() => {
    const c = document.querySelector('.stage canvas')
    return c.width < c.height
  })
  await select('Aspect ratio', '16:9')
  await input.nth(0).setInputFiles('public/media/iris.jpg')
  await button('Pad 1: iris').waitFor()
  await input.nth(1).setInputFiles('public/media/afterimage.mp3')
  await page.locator('.drop').waitFor({ state: 'hidden' })
  const project = await download('Save')
  const path = await project.path()
  assert.equal(project.suggestedFilename(), 'Afterimage.phasecut')
  await action('Remove iris')
  await button('Pad 1: Empty').waitFor()
  await input.nth(2).setInputFiles(path)
  await button('Pad 1: iris').waitFor()
  assert.equal(await page.getByLabel('Glitch style', { exact: true }).inputValue(), 'Pixelate')
  await action('Export')
  await action('Current frame')
  const png = await download('Save frame')
  assert.match(png.suggestedFilename(), /\.png$/)
  await action('Export')
  await select('Resolution', '720p')
  await select('Duration', '4 seconds')
  const video = await download('Render video')
  const data = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,width,height,codec_type:format=duration',
      '-of',
      'json',
      await video.path(),
    ]),
  )
  console.log('Rendered video:', data)
  assert.equal(data.streams.find((s) => s.codec_type === 'video')?.width, 1280)
  assert.ok(data.streams.some((s) => s.codec_type === 'audio'))
  assert.ok(Math.abs(data.format.duration - 4) < 0.08)
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    const info = await page.evaluate(() => {
      const el = document.querySelector('.controls')
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        scroll: el.scrollHeight - el.clientHeight,
        waveform: document.querySelector('.waveform').clientWidth,
      }
    })
    console.log(width, info)
    assert.equal(info.overflow, 0)
    assert.ok(info.waveform > 100)
  }
  console.log('Editor checks passed')
})
