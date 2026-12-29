import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { withEditor } from './browser.mjs'

await withEditor(async (page) => {
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name) => button(name).click()
  const field = (name) => page.getByLabel(name, { exact: true })
  const number = async (name, v) => {
    await field(name).fill(String(v))
    await field(name).press('Enter')
  }
  const download = async (name) => {
    const request = page.waitForEvent('download', { timeout: 90000 })
    await click(name)
    return await (await request).path()
  }
  const select = (name, value) => field(name).selectOption(value)
  const save = async () => JSON.parse(await readFile(await download('Save'), 'utf8'))
  const restore = async (data) => {
    await page.locator('input[accept=".phasecut"]').setInputFiles({
      name: 'set.phasecut',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
    await page.locator('.drop').waitFor({ state: 'hidden' })
  }
  const cell = page.locator('[data-cell="0-0"]')
  await click('Arrange')
  await click(/^Add section/)
  await number('Start beat', 5)
  await field('Pattern name').fill('Drop')
  await click('Edit steps')
  await cell.click()
  assert.equal(await cell.getAttribute('aria-pressed'), 'false')
  await click('Restart')
  assert.equal(await cell.getAttribute('aria-pressed'), 'true')
  await click('Arrange')
  await click('Section 2: Drop')
  assert.equal(await page.locator('.time span').first().textContent(), '00:02.00')
  await click(/^Add section/)
  await select('Section pattern', '0')
  assert.equal(
    await page.locator('.region button[aria-pressed=true]').getAttribute('aria-label'),
    'Section 3: Intro',
  )
  await click('Restart')
  await click('Titles')
  await click('Add title')
  await field('Title text').fill('Signal / 01')
  await select('Text position', 'Bottom')
  await select('Text animation', 'Still')
  await field('Text color').fill('#00ff00')
  await number('Beats', 2)
  await click('Take')
  await click('Record take')
  await page.keyboard.press('3')
  await select('Glitch style', 'Static')
  await field('Intensity').fill('72')
  await click('Scene')
  await select('Camera movement', 'Swing')
  const box = await page.locator('.stage canvas').boundingBox()
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 130, box.y + 115, { steps: 4 })
  await page.mouse.up()
  await click('Stop take')
  assert.ok((await page.locator('.event-strip button').count()) >= 5)
  await number('Beat', 1)
  await number('Beats', 1.5)
  await select('Event pad', '3')
  await click('Replay')
  await page.waitForFunction(() => document.querySelector('.time span').textContent >= '00:00.15')
  await click('Pause')
  await click('Bypass take')
  await click('Enable take')
  await click('Restart')
  const data = await save()
  assert.equal(data.version, 2)
  assert.deepEqual(
    data.sequence.sections.map((s) => [s.beat, s.pattern]),
    [
      [0, 0],
      [4, 1],
      [20, 0],
    ],
  )
  assert.equal(data.sequence.patterns[1].steps[0], 0)
  assert.equal(data.sequence.titles[0].text, 'Signal / 01')
  assert.equal(data.take[0].pad, 3)
  assert.equal(data.take[0].duration, 1.5)
  assert.ok(data.take.some((e) => e.kind === 'fx' && e.change.amount === 72))
  assert.ok(data.take.some((e) => e.kind === 'scene' && e.change.camera === 'Swing'))
  assert.ok(data.take.some((e) => e.kind === 'pan' && e.x > 0))
  assert.equal(data.pads[2].effect, 'Scanlines')
  await click('Delete event')
  await click('Clear take')
  await click('Undo')
  assert.equal(await page.locator('.event-strip button').count(), data.take.length - 1)
  await restore(data)
  assert.equal(await page.locator('.event-strip button').count(), data.take.length)

  const playback = await page.evaluate(async (json) => {
    const { openProject, position } = await import('/src/project.ts')
    const { performanceAt } = await import('/src/performance.ts')
    const { Renderer } = await import('/src/renderer.ts')
    const s = await openProject(new File([json], 'test.phasecut'))
    const c = document.createElement('canvas')
    c.width = 360
    c.height = 640
    const ctx = c.getContext('2d', { willReadFrequently: true })
    const renderer = new Renderer()
    const draw = (t) => {
      renderer.draw(ctx, s, t)
      return c.toDataURL()
    }
    const first = draw(0.2)
    const hit = performanceAt(s, 0.2).hit
    const after = performanceAt(s, 2).hit
    const atCut = position(s, 2)
    const visible = (t) => {
      draw(t)
      const pixels = ctx.getImageData(0, 0, c.width, c.height).data
      let green = 0
      for (let p = 0; p < pixels.length; p += 4) {
        if (pixels[p] < 55 && pixels[p + 1] > 220 && pixels[p + 2] < 55) green++
      }
      return green
    }
    const colors = [visible(0.33), visible(1.25)]
    draw(2.4)
    const same = first === draw(0.2)
    s.takeEnabled = false
    const bypass = first !== draw(0.2)
    return { same, bypass, hit, after, colors, atCut }
  }, JSON.stringify(data))
  assert.equal(playback.hit, 3)
  assert.equal(playback.after, undefined)
  assert.equal(playback.atCut.step, 0)
  assert.equal(playback.atCut.pattern, 1)
  assert.ok(playback.same && playback.bypass)
  assert.ok(playback.colors[0] > 50 && playback.colors[1] === 0)

  await click('Share preset')
  const urlField = field('Preset link')
  await page.waitForFunction(() => document.querySelector('.preset-link')?.value.includes('#preset='))
  const toPreset = async () =>
    page.evaluate(
      async (link) => {
        const { readPreset } = await import('/src/presets.ts')
        return await readPreset(link)
      },
      await urlField.inputValue(),
    )
  const basic = await toPreset()
  assert.equal(basic.sequence.titles.length, 0)
  assert.ok(
    !('take' in basic) &&
      !('audio' in basic) &&
      basic.pads.every((p) => !('src' in p) && !('name' in p)),
  )
  const oldLink = await urlField.inputValue()
  await field('Include title text and cues').check()
  await page.waitForFunction((old) => {
    const link = document.querySelector('.preset-link').value
    return link && link !== old
  }, oldLink)
  const link = await urlField.inputValue()
  assert.equal((await toPreset()).sequence.titles[0].text, 'Signal / 01')
  await click('Apply link')
  await field('Paste preset link').fill('#preset=notvalid')
  await click('Apply preset')
  await page.getByRole('dialog').getByRole('alert').waitFor()
  await click('Close')

  await click('Export')
  await select('Resolution', '720p')
  await select('Duration', '4 seconds')
  const video = await download('Render video')
  const green = (t) => {
    const rgb = execFileSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-ss',
        String(t),
        '-i',
        video,
        '-frames:v',
        '1',
        '-pix_fmt',
        'rgb24',
        '-f',
        'rawvideo',
        'pipe:1',
      ],
      { maxBuffer: 4_000_000 },
    )
    let count = 0
    for (let j = 0; j < rgb.length; j += 3)
      if (rgb[j] < 50 && rgb[j + 1] > 220 && rgb[j + 2] < 50) count++
    return count
  }
  assert.ok(green(0.33) > 100 && green(1.25) < 25)
  await click('Share preset')
  await page.goto(link)
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.reload()
  await page.getByText(/Preset applied/).waitFor()
  const remixed = await save()
  assert.deepEqual(remixed.sequence, data.sequence)
  assert.equal(remixed.take.length, 0)
  assert.equal(remixed.audio, data.audio)
  const { sequence, take, takeEnabled, ...rest } = data
  await restore({ ...rest, version: 1, pattern: sequence.patterns[0].steps })
  const old = await save()
  assert.equal(old.sequence.sections.length, 1)
  assert.deepEqual(old.sequence.patterns[0].steps, sequence.patterns[0].steps)
  assert.equal(old.take.length, 0)
  await restore(data)
  for (const [width, height] of [
    [1280, 720],
    [900, 768],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    for (const name of ['Arrange', 'Titles', 'Take', 'Sequencer']) {
      await click(name)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert.equal(overflow, 0, `${name} layout overflows at ${width}`)
    }
  }
  console.log(
    'Arrangement, performance recording, beat titles, preset privacy, video export and v1 compatibility passed',
  )
})
