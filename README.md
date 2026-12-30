# Phasecut

An audio-reactive image sequencer. Play eight photographs like an instrument, stack them in depth on a 16-step grid, and export the performance with sound. It runs locally in your browser.

I’m a **Capy Ambassador**, and I built Phasecut with [Capy.ai](https://capy.ai/).

![Phasecut running the Afterimage set](demo/editor.jpg)

[Play Phasecut](https://phasecut.pages.dev/) · [Watch the 24-second demo](demo/phasecut.mp4) · [Reference and media credits](#credits)

## Start

Use Node.js 22.12+ and npm. No API keys or backend.

```sh
npm ci
npm run dev
```

For deployment, run `npm run build` and serve `dist/` over HTTPS. `npm run preview` serves the production build locally.

## Push-to-deploy

[Deploy Phasecut](https://github.com/shubhu121/phasecut/actions/workflows/pages.yml) runs the production build and browser tests on pushes to `main`. It publishes only `dist/` to the existing Cloudflare Pages Direct Upload project `phasecut`. Pull requests and other branches do not deploy.

Configure two [GitHub Actions repository secrets](https://github.com/shubhu121/phasecut/settings/secrets/actions) once:

- `CLOUDFLARE_ACCOUNT_ID` — the account containing `phasecut`.
- `CLOUDFLARE_API_TOKEN` — a [Cloudflare API token](https://dash.cloudflare.com/profile/api-tokens) with **Account → Cloudflare Pages → Edit**, restricted to that account.

Until both are set, the workflow warns and skips publishing. After adding them, run **Actions → Deploy Phasecut → Run workflow** on `main` or push a commit. The publish step skips superseded commits and the final check compares the public HTML with the build.

## Play

- Press **Space** to start or pause the included *Afterimage* session. **Home** rewinds; click or drag the waveform to seek. The repeat and speaker controls affect monitoring.
- Choose **New project** from the project name menu for blank image pads. This retains the demo soundtrack until you replace it. Drop files, use **Import images**, or double-click a pad. Multiple files fill consecutive pads from the selected one, wrapping at eight. The first import into an empty pattern generates a starting sequence.
- Click or drag across cells to paint or erase notes. A column with multiple notes produces layered planes, with lower-numbered pads in front. An empty column is a rest. The eye icon mutes an entire lane.
- Select a pad to audition it while paused. Drag the image to reframe it; double-click the preview to reset placement. Playback and seeking return to the sequence. Use **Pad FX** for per-image settings and **Scene** for camera movement, transitions, grain and trackers.
- Click the audio filename to import a browser-decodable track. Phasecut decodes the entire track, estimates tempo and measures four approximate frequency envelopes and transient lists. These are not isolated stems. Correct the BPM by editing its value. Choose a clock division or a detected-hit source in **Step rate**. **Audio** maps reactive amounts to visual effects.
- Save a portable `.phasecut` project including the media. Use the project menu to reopen it. The session has in-memory undo and redo; save before refreshing.
- Use the aspect menu to change framing. **Export** saves a PNG of the current preview or an offline video from the start of the sequence, using original track audio. WebCodecs requires HTTPS or localhost. Video uses H.264/AAC MP4 when supported, otherwise VP9 or VP8 with Opus in WebM. Long tracks and high-resolution exports need more memory.

**Keys:** `1–8` select or trigger pads · `R` randomizes · `Shift+R` starts/stops a take · `←/→` step · `T` trackers · `F` fullscreen · `?` shortcuts. Some effects produce rapid changes in light and contrast.

## Arrange a song

Select **Arrange** and seek on the waveform. **Add section** cuts at the displayed beat and copies the current 16 steps into a new independent pattern. From the beginning of the demo, click twice to make Intro, Verse and Drop at beats 1, 17 and 33. Drag a divider or edit **Start beat** to move a cut. Each section restarts at step one and repeats until the next cut.

Select a section and **Edit steps** to change its grid. Choose an existing **Pattern** to reuse it in another section. Edits then affect every linked section; **Make copy** separates the current one. Removing a section preserves its pattern for later use.

## Perform and caption

- **Take:** Start recording from the playhead with the red circle or **Shift+R**. Tap a pad for a one-beat override, change Pad FX, Scene or Audio controls, or drag the image to pan. Recording stops at the track end. Record again to layer changes onto the same take. One undo removes the last pass.
- **Edit:** Select an event on the four-lane timeline or from the event list. Change its beat and values, adjust the pad or length of a hit, or remove it. Parameter changes hold until another event changes that control. Use the eye to bypass the entire take, including in exports. **Replay** re-enables it and plays from the start.
- **Titles:** Seek and add a cue, enter text, and set its start beat, duration, typeface, animation, placement, size and color. Click a cue to jump to it. Beat numbers start at 1 and are independent of the grid's step rate. Titles fit within aspect-aware safe margins, with extra room for controls on vertical video.

Projects saved by this version include the arrangement, titles, event data and media. The editor also opens original single-pattern `.phasecut` files. Beat-based edits keep their beat positions if you change tempo or replace the track.

## Share a preset

**Share → Create link** encodes the pattern bank and names, arrangement, timing, effects and framing in a compressed URL fragment. Anyone with the link can read its contents. Titles are opt-in. No images, audio, media filenames, project name or recorded events are included. Open a link with the demo media, or use **Share → Apply link** to keep the files already in your editor. Applying a preset replaces the arrangement and clears any take; undo restores the previous session. For large arrangements or a complete handoff, use **Save** instead.

## Verify and reproduce

`npm test` launches Chromium, analyzes the demo audio, exercises the editor and timeline, checks preset privacy and project compatibility, and decodes exported frames to check title timing. Install Chromium and FFmpeg (`ffprobe` included); use `CHROME=/path/to/chrome` if the executable is not named `chromium`.

```sh
uv run tools/afterimage.py              # synthesize the original score with FFmpeg
cp tools/afterimage.mp3 public/media/
npm run demo -- --stills               # optional storyboard frames
npm run demo                           # renders/phasecut.mp4
```

The demo combines frame-stepped browser captures with output from the same canvas renderer as the app. It uses the lossless stereo master if `tools/afterimage.wav` exists, otherwise the bundled MP3. The delivery file is 1920×1080 at 30 fps, 16:9, H.264 High, YUV 4:2:0 and AAC-LC stereo.

## Credits

Independent implementation inspired by [Flaw · 缺 Lite](https://flaw.be-of-dao.com/) and [DAO's walkthrough](https://www.instagram.com/reel/DhCKkOABiFP/). The REA browser workflow was used to observe the public editor's tab and control behavior. Phasecut uses its own interface, renderer and original 120 BPM score. No reference footage, code or music is bundled.

The supplied image set is cropped, composited and graded from these photographs under the [Unsplash License](https://unsplash.com/license):

| Pad | Photographer |
| --- | --- |
| Drift | [Vinicius “amnx” Amano](https://unsplash.com/photos/VFZF_pzTVBA) |
| Transit | [Andy Miller](https://unsplash.com/photos/alY6_OpdwRQ) |
| Omen | [Anton Rosca](https://unsplash.com/photos/TEjATSCI2A4) |
| Iris | [Andrew Lvov](https://unsplash.com/photos/xjQYpE6oQig) |
| Summit | [Artem Shuba](https://unsplash.com/photos/qNDySo7hZLA) |
| Bloom | [KENT SHIMAZAKI](https://unsplash.com/photos/X43SznSlbXE) |
| Echo | [Alexander Krivitskiy](https://unsplash.com/photos/fANekVYgCB0) |
| Surge | [Gleb Kozenko](https://unsplash.com/photos/8tyCOqTqdqg) |
