/**
 * Synthesised sound (no files to download): bleats, the bell ewe, barks, the whistle, a low growl at the forest
 * edge, coins. Starts only after a gesture, as browsers require.
 */
export class Sound {
  enabled = true
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private wind: GainNode | null = null
  private noise: AudioBuffer | null = null
  private lastBleat = 0
  private lastBell = 0

  unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.enabled ? 0.8 : 0
      this.master.connect(this.ctx.destination)
      const len = this.ctx.sampleRate * 2
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
      this.startWind()
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05)
  }

  suspend(): void {
    void this.ctx?.suspend()
  }

  /** Wind over the meadow, a little stronger at dusk. */
  setWind(level: number): void {
    if (this.wind && this.ctx) this.wind.gain.setTargetAtTime(0.03 + level * 0.05, this.ctx.currentTime, 0.5)
  }

  private startWind(): void {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 420
    filter.Q.value = 0.6
    this.wind = ctx.createGain()
    this.wind.gain.value = 0.03
    src.connect(filter).connect(this.wind).connect(this.master!)
    src.start()
  }

  private tone(type: OscillatorType, freq: number, start: number, length: number, volume: number, bend = 1): OscillatorNode {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, start)
    osc.frequency.exponentialRampToValueAtTime(freq * bend, start + length)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
    osc.connect(gain).connect(this.master!)
    osc.start(start)
    osc.stop(start + length + 0.05)
    return osc
  }

  bleat(pitch = 1): void {
    if (!this.ctx || this.ctx.currentTime - this.lastBleat < 0.35) return
    const ctx = this.ctx
    this.lastBleat = ctx.currentTime
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const vibrato = ctx.createOscillator()
    const depth = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(420 * pitch, t)
    osc.frequency.linearRampToValueAtTime(360 * pitch, t + 0.5)
    vibrato.frequency.value = 23
    depth.gain.value = 26 * pitch
    vibrato.connect(depth).connect(osc.frequency)
    filter.type = 'bandpass'
    filter.frequency.value = 1100
    filter.Q.value = 1.4
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.09, t + 0.05)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
    osc.connect(filter).connect(gain).connect(this.master!)
    osc.start(t)
    vibrato.start(t)
    osc.stop(t + 0.6)
    vibrato.stop(t + 0.6)
  }

  bell(): void {
    if (!this.ctx || this.ctx.currentTime - this.lastBell < 1.6) return
    this.lastBell = this.ctx.currentTime
    const t = this.ctx.currentTime
    for (const [f, v] of [[1240, 0.05], [3100, 0.02], [1870, 0.025]] as const) this.tone('sine', f, t, 0.9, v)
  }

  bark(): void {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.tone('square', 340, t, 0.12, 0.06, 0.55)
    this.tone('square', 300, t + 0.16, 0.1, 0.05, 0.55)
  }

  whistle(): void {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.tone('sine', 1500, t, 0.22, 0.12, 1.6)
    this.tone('sine', 2300, t + 0.26, 0.35, 0.12, 0.7)
  }

  growl(): void {
    if (!this.ctx) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 260
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.3)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.3)
    src.connect(filter).connect(gain).connect(this.master!)
    src.start(t)
    src.stop(t + 1.4)
    this.tone('sawtooth', 70, t, 1.2, 0.04, 0.85)
  }

  puff(): void {
    if (!this.ctx) return
    this.tone('triangle', 880, this.ctx.currentTime, 0.12, 0.035, 1.5)
  }

  coin(i = 0): void {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.tone('triangle', 1320 + i * 30, t, 0.09, 0.05)
    this.tone('triangle', 1980 + i * 30, t + 0.07, 0.14, 0.05)
  }

  gate(): void {
    if (!this.ctx) return
    this.tone('triangle', 520, this.ctx.currentTime, 0.08, 0.05, 0.8)
  }

  /** The crook lands: a wooden thwack, then the wolf's yelp sliding up and away. */
  bonk(): void {
    if (!this.ctx) return
    const ctx = this.ctx
    const t = ctx.currentTime + 0.2
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 900
    filter.Q.value = 2
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.005)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
    src.connect(filter).connect(gain).connect(this.master!)
    src.start(t)
    src.stop(t + 0.15)
    this.tone('triangle', 180, t, 0.08, 0.08, 0.6)
    this.tone('sawtooth', 820, t + 0.08, 0.22, 0.05, 1.7)
    this.tone('sawtooth', 900, t + 0.34, 0.2, 0.04, 1.6)
  }

  /** Feedback for a tap that sets the shepherd's destination. */
  select(): void {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.tone('sine', 740, t, 0.07, 0.04, 1.2)
  }

  tap(): void {
    if (!this.ctx) return
    this.tone('triangle', 660, this.ctx.currentTime, 0.06, 0.04)
  }
}
