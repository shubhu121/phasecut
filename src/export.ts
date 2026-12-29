import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from 'mediabunny'
import { dimensions, download, type Session } from './project'
import { Renderer } from './renderer'

export async function renderVideo(
  s: Session,
  side: number,
  fps: number,
  duration: number,
  signal: AbortSignal,
  progress: (fraction: number) => void,
) {
  const [width, height] = dimensions(s.scene.ratio, side)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })!
  const renderer = new Renderer()
  const input = s.track.buffer
  const audioSettings = {
    numberOfChannels: input.numberOfChannels,
    sampleRate: input.sampleRate,
    bitrate: 192000,
  }
  const videoSettings = {
    width,
    height,
    frameRate: fps,
    bitrate: Math.round(width * height * fps * 0.21),
  }
  const mp4 =
    (await getFirstEncodableVideoCodec(['avc'], videoSettings)) &&
    (await getFirstEncodableAudioCodec(['aac'], audioSettings))
  const videoCodec = mp4 ? 'avc' : await getFirstEncodableVideoCodec(['vp9', 'vp8'], videoSettings)
  const audioCodec = mp4 ? 'aac' : await getFirstEncodableAudioCodec(['opus'], audioSettings)
  if (!videoCodec || !audioCodec)
    throw new Error('Video encoding needs a recent browser with WebCodecs on HTTPS or localhost.')
  const target = new BufferTarget()
  const output = new Output({
    format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target,
  })
  const video = new CanvasSource(canvas, { codec: videoCodec, bitrate: videoSettings.bitrate })
  const audio = new AudioBufferSource({ codec: audioCodec, bitrate: audioSettings.bitrate })
  output.addVideoTrack(video, { frameRate: fps })
  output.addAudioTrack(audio)
  await output.start()
  try {
    const count = Math.ceil(duration * fps)
    const samples = Math.min(Math.round(duration * input.sampleRate), input.length)
    let from = 0
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted()
      renderer.draw(ctx, s, i / fps)
      await video.add(i / fps, Math.min(1 / fps, duration - i / fps))
      if ((i + 1) % Math.ceil(fps / 4) === 0 || i === count - 1) {
        const to = Math.min(samples, Math.round(((i + 1) * input.sampleRate) / fps))
        const chunk = new AudioBuffer({ ...audioSettings, length: to - from })
        for (let ch = 0; ch < input.numberOfChannels; ch++)
          chunk.copyToChannel(input.getChannelData(ch).subarray(from, to), ch)
        await audio.add(chunk)
        from = to
      }
      if (i % 3 === 0) progress((i + 1) / count)
    }
    video.close()
    audio.close()
    await output.finalize()
    if (!signal.aborted)
      download(
        new Blob([target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' }),
        s.name + (mp4 ? '.mp4' : '.webm'),
      )
  } catch (err) {
    if (output.state === 'started') await output.cancel()
    throw err
  }
}
