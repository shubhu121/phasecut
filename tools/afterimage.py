"""Afterimage / Phasecut · 120 BPM · run with `uv run afterimage.py` and ffmpeg."""
# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.6.0", "scipy==1.18.1"]
# ///
from pathlib import Path
import re
import subprocess

import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d

sr, length, tau = 48000, 24 * 48000, 2 * np.pi
rng = np.random.default_rng(121206)
drums, bass, chords, lead, cuts = np.zeros((5, length, 2))
duck = np.ones(length)


def axis(seconds):
    return np.arange(round(sr * seconds)) / sr


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def step(i):
    return i / 8 + (0.015 if i % 2 == 1 else 0)


def shape(t, a=.001, r=.008):
    return np.minimum(1, t / a) * np.minimum(1, (t[-1] - t) / r)


def filt(x, band, kind="bandpass"):
    return signal.sosfilt(signal.butter(3, band, kind, fs=sr, output="sos"), x, axis=0)


def unit(x):
    return x / np.sqrt(np.mean(x ** 2))


def hiss(t, lo, hi):
    return unit(filt(rng.standard_normal(len(t)), [lo, hi]))


def put(bus, time, x, gain=1, pan=0):
    i = round(time * sr) % length
    n = min(length - i, len(x))
    if x.ndim == 1:
        x = x[:, None]
    y = x * gain * np.sqrt([1 - pan, 1 + pan])
    bus[i:i+n] += y[:n]
    bus[:len(x)-n] += y[n:]


def kick(at, v):
    t = axis(.35)
    phi = tau * (51.9*t - 2.05*np.exp(-49*t) - .81*np.exp(-1180*t))
    beater = (.22*hiss(t, 1100, 5500) + .35*np.sin(tau*760*t)) * np.exp(-270*t)
    body = np.sin(phi) * np.exp(-12*t - 16*t*t) + beater
    put(drums, at, np.tanh(1.86*body)*shape(t, .0003), v)
    i = round(sr*at)
    duck[i:i+len(t)] *= 1 - .96*np.exp(-(t/.094)**2)


def snare(at, v):
    t = axis(.34)
    p = tau * (185*t - .89*np.exp(-107*t))
    shell = np.sin(p) + .36*np.sin(1.81*p) + .22*np.sin(2.68*p)
    wire = hiss(t, 1080, 10100)*np.exp(-21*t)
    snap = np.tanh(1.6*shell*np.exp(-28*t) + .87*wire)*shape(t, .00035)
    put(drums, at, snap, v)
    for j, start in enumerate([-.009, .003, .017]):
        clap = np.tanh(hiss(t, 820, 3150)*np.exp(-t/(.012 if j < 2 else .057)))
        put(drums, at+start, clap*shape(t), v*.48, .65*(-1)**j)


def hat(at, v, d, pan):
    t = axis(5*d)
    metal = np.sin(tau*5783*t + 2.6*np.sin(tau*3903*t))
    dust = hiss(t, 6450, 16500) + .25*hiss(t, 3310, 7900) + .37*metal
    put(drums, at, np.tanh(.78*dust)*np.exp(-t/d)*shape(t, .0006), v, pan)


def shutter(at, v):
    t = axis(.105)
    for i, lag in enumerate([0, .022, .071, .084]):
        p = tau * (740-i*110) * t
        tick = .66*np.sin(p) + .45*np.sin(2.31*p) + hiss(t, 480, 5900)
        put(cuts, at+lag, tick*np.exp(-t*(87+i*20))*shape(t), v, (-1)**i*.54)


def sub(at, note, dur, slide, drive):
    t = axis(dur)
    bend = np.clip(1+(t-dur)/.108, 0, 1)**1.4
    p = tau/sr * np.cumsum(hz(note + 2.5*np.exp(-85*t) + slide*bend))
    core = np.tanh(1.21*np.sin(p) + .25*np.sin(2*p+.13) + .12*np.sin(3*p))
    e = shape(t, .006, .041)*(.91+.09*np.exp(-13*t))
    put(bass, at, core*e, .48)
    for side in (-1, 1):
        a = p*(1+side*.007)
        growl = np.sin(3*a + (2.5+2*np.cos(17*t))*np.sin(a))
        edge = filt(np.tanh(2*growl), [156, 1440])
        put(bass, at, edge*e*(.42+.58*np.exp(-8*t)), drive, side*.84)


def velvet(at, notes, dur, hits):
    t = axis(dur+.16)
    env = shape(t, .115, .19)
    pulse = sum(np.clip((t-s)/.007, 0, 1)*np.exp(-np.maximum(t-s, 0)*8) for s in hits)
    for side in (-1, 0, 1):
        x = np.zeros_like(t)
        for note in notes:
            drift = .0006*np.sin(4*t+rng.uniform(0, tau))
            p = hz(note+side*.075)*(t+drift)+rng.random()
            x += 1-2*(p % 1)+.64*np.sin(tau*p)
        cloud = unit(filt(x, [128, 1270]))
        edge = unit(filt(x, [1220, 5120]))
        wash = cloud*(.65+.43*pulse) + edge*(.056+.34*pulse)
        put(chords, at-.035, wash*env, .073, side*.97)


def stab(at, notes, v):
    t = axis(.28)
    p = tau * (t + .0032*(1-np.exp(-66*t)))
    x = sum(np.sin(hz(m+12)*p + 1.7*np.sin(hz(m)*p)*np.exp(-17*t)) for m in notes)
    x = filt(np.tanh(x), [350, 3900])*np.exp(-t*13)*shape(t, .003)
    put(chords, at, x, v, -.32)
    put(chords, at+.375, x, v*.38, .84)


def glass(note, dur, scoop):
    t = axis(dur)
    tune = scoop*np.exp(-t/.032) + .12*np.sin(tau*5.34*t)*np.minimum(1, t*6)
    p = tau/sr*np.cumsum(hz(note-12+tune))
    air = hiss(t, 1420, 4200)
    z = np.sin(2*p + .22*np.sin(p) + .64*np.exp(-26*t)*np.sin(3.01*p))
    z += .61*np.sin(p) + .37*np.sin(3*p+.8) + .17*np.sin(5*p-.4)
    throat = np.sin(3*p+1.37*np.sin(2*p)) + .30*air
    grain = unit(filt(throat, [1690, 3200]))
    z += (.08+.48*np.exp(-15*t))*grain
    return np.tanh(.84*z)*np.exp(-t*3.7)*shape(t, .004, min(dur*.39, .072))


roots = [32, 28, 30, 27]
voicings = [[47, 51, 58, 63, 66], [47, 51, 56, 63, 66],
            [49, 54, 58, 63, 68], [46, 51, 55, 61, 64]]
calls = [
    [(0,75,2.8), (3,71,1.1), (6,70,.8), (7,70,.7), (9,71,2.5), (14,66,1.4)],
    [(0,68,4), (6,71,1.2), (7.5,75,1.2), (10,73,3.6)],
    [(0,75,2.8), (3,73,1.1), (6,70,.8), (7,70,.7), (9,68,2.5), (14,66,1.4)],
    [(0,63,2.9), (3,64,.9), (6,67,1.3), (8,70,2.6)]
]
groove = [
    [(0,5.8,0,0), (6,2,0,0), (9,3.3,0,7), (14,1.6,-2,0)],
    [(0,3,0,0), (3,2.6,7,0), (6,3.3,0,0), (10,3.7,0,0), (14,1.6,0,2)],
    [(0,3,0,0), (3,3.6,0,0), (7,2.7,7,-7), (10,4.7,0,0)],
    [(0,5.5,0,0), (6,1.8,0,0), (8,3.6,0,-5)]
]

for bar in range(12):
    section, j = divmod(bar, 4)
    at = bar * 2
    stop = 16 if j != 3 else [12, 11, 8][section]
    weight = [1, 1.12, 1.18][section]
    for k, d, interval, slide in groove[j]:
        sub(at+step(k), roots[j]+interval, d/8, slide, [.047,.127,.147][section])
        if not (section == 0 and k in (3, 7, 14)):
            kick(at+step(k), (.74 if k == 0 else .64)*weight)
    for k in [4, 12, 7, 15]:
        if k < stop and (k % 4 == 0 or (bar+k) % 3 == 1):
            snare(at+step(k)+.006, (.50 if k % 4 == 0 else .123)*weight)
    for k in range(stop):
        if k % 2 and rng.random() > .4 + section*.2:
            continue
        off = k % 4 == 2
        d = (.062 if k in (6,14) else .032) if off else .017
        v = (.185 if off else .082)*rng.uniform(.68, 1.13)
        hat(at+step(k)+rng.uniform(0,.004), v*weight, d, (-1)**k*.34)
    if j in (0,2):
        shutter(at+step(11), .112)
    dur = stop/8
    pulses = [0,6,9] if not section else [2,7,10,14]
    velvet(at, voicings[j], dur, [step(k)+.035 for k in pulses])
    if section:
        for k in ([0,3,6,11,14] if section == 1 else [0,11]):
            if k < stop:
                stab(at+step(k), voicings[j][1:], .244 if k != 11 else .16)
    for k, pitch, d in calls[j]:
        if section == 1 and k in (3, 6, 14):
            continue
        if section == 2 and j == 3 and k == 8:
            pitch = 75
        x = glass(pitch, d/8, -1.3 if k in (0,9) else .48)
        put(lead, at+step(k), x, .35 if d > 1 else .23, .18 if k == 7 else -.07)
        if section == 2 and d > 2:
            put(lead, at+step(k)+.013, glass(pitch+12, .14, -2), .132, .66)


def smear(x):
    wet = np.empty_like(x)
    t = axis(2.8)
    for ch in range(2):
        ir = hiss(t, 390, 7200)*shape(t, .063)*np.exp(-3*t)
        ir += hiss(t, 320, 1800)*shape(t,.12)*np.exp(-2.7*t)
        ir /= np.linalg.norm(ir)
        wet[:, ch] = signal.oaconvolve(np.r_[x[-len(t):,ch], x[:,ch]], ir, mode="valid")[1:]
    return wet


def shift(x, s):
    return np.roll(x, round(sr*s), axis=0)


for drop in (0, 8, 16):
    t = axis(1.57)
    for side in (-1, 1):
        crash = hiss(t, 4200, 13500)*np.exp(-5*t) + .18*hiss(t, 800, 5100)*np.exp(-2*t)
        put(cuts, drop, crash*shape(t), .044, side)
    if drop:
        t = axis(1.46)
        woosh = (hiss(t, 680, 5100)+.38*hiss(t, 150, 900))*np.exp(-3.7*t)*shape(t,.042)
        put(cuts, drop-.125-t[-1], woosh[::-1], .082)
        put(cuts, drop-.875, glass(75,.75,-6)[::-1], .225)
        n = sr//16
        start = (drop-2)*sr if drop == 8 else round((drop-1.5)*sr)
        src = (lead[start:start+n] + drums[start:start+n]).mean(axis=1)
        for i in range(16):
            if i < 8 and i%2 or drop == 8 and i%2:
                continue
            grain = src[:n if i < 8 else n//2]
            put(cuts, drop-.625+i/32, grain*shape(axis(len(grain)/sr)), .29+.028*i, (-1)**(i//2)*.59)
        shutter(drop-.102, .142)
shutter(23.25, .12)

echo = sum(shift(lead, i*.375)*.33**i*np.sqrt([1+(-1)**i*.7, 1-(-1)**i*.7]) for i in range(1, 5))
room = smear(lead + .44*chords + echo + .28*filt(drums, 490, "highpass") + .33*cuts)
bed = chords + lead + echo + .216*room
duck = np.convolve(np.pad(duck, 96, mode="wrap"), np.hanning(193)/96, "valid")
mix = drums + bass*duck[:,None] + bed*(.59+.41*duck[:,None]) + cuts
mix = filt(np.vstack((mix[-sr:], mix)), [25, 18600])[sr:]


def ffmpeg(x, *args):
    cmd = ["ffmpeg", "-v", "info", "-y", "-f", "f32le", "-ar", str(sr), "-ac", "2", "-i", "-", *args]
    return subprocess.run(cmd, input=x.astype("<f4").tobytes(), capture_output=True, check=True).stderr.decode()


def lufs(x):
    log = ffmpeg(x, "-af", "ebur128=peak=true", "-f", "null", "-")
    return float(re.findall(r"I:\s+([-\d.]+) LUFS", log)[-1])


def master(x):
    x = np.tanh(.54*x)
    x *= 10**((-13.9-lufs(x))/20)
    peaks = maximum_filter1d(abs(x).max(axis=1), 673, mode="wrap")
    win = np.hanning(577)
    control = np.convolve(np.pad(np.maximum(peaks/.785, 1), 288, mode="wrap"), win/win.sum(), "valid")
    return x/control[:,None]


if __name__ == "__main__":
    path = Path(__file__).resolve()
    audio = master(mix)
    ffmpeg(audio, "-c:a", "pcm_s24le", str(path.with_suffix(".wav")),
           "-c:a", "libmp3lame", "-b:a", "256k", str(path.with_suffix(".mp3")))
    print(f"{len(audio)/sr}s · {lufs(audio)} LUFS · {20*np.log10(abs(audio).max()):.2f} dBFS")
