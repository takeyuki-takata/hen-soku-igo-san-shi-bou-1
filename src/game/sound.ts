class SoundManager {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * 通常の碁石を打つ音「パチッ」
   */
  public playStone() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. 短いノイズトランジェント（石と木が触れる瞬間）
    const bufferSize = Math.floor(ctx.sampleRate * 0.025);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.14));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2100 + Math.random() * 250, now);
    filter.Q.setValueAtTime(1.8, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.32, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    // 2. 榧盤の木の胴鳴り（温かみのある低中音）
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(340 + Math.random() * 30, now);
    body.frequency.exponentialRampToValueAtTime(145, now + 0.048);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.22, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    body.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    body.start(now);
    body.stop(now + 0.06);

    // 3. 碁石の硬質なクリック高域
    const click = ctx.createOscillator();
    click.type = 'sine';
    click.frequency.setValueAtTime(1350 + Math.random() * 180, now);
    click.frequency.exponentialRampToValueAtTime(620, now + 0.02);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.11, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

    click.connect(clickGain);
    clickGain.connect(ctx.destination);
    click.start(now);
    click.stop(now + 0.026);
  }

  /**
   * 三子棒を置く音「カコッ」（重みのある二段の響き）
   */
  public playRod() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const triggerClack = (offset: number, volume: number, pitchShift: number) => {
      const t = now + offset;
      const bufSize = Math.floor(ctx.sampleRate * 0.04);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.16));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400 * pitchShift, t);
      filter.Q.setValueAtTime(1.5, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.28 * volume, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
      noise.connect(filter);
      filter.connect(ng);
      ng.connect(ctx.destination);
      noise.start(t);

      // 重めの木製共鳴
      const low = ctx.createOscillator();
      low.type = 'triangle';
      low.frequency.setValueAtTime(215 * pitchShift, t);
      low.frequency.exponentialRampToValueAtTime(98 * pitchShift, t + 0.085);
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0.32 * volume, t);
      lg.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      low.connect(lg);
      lg.connect(ctx.destination);
      low.start(t);
      low.stop(t + 0.1);

      // 中域の硬質共鳴
      const mid = ctx.createOscillator();
      mid.type = 'sine';
      mid.frequency.setValueAtTime(520 * pitchShift, t);
      mid.frequency.exponentialRampToValueAtTime(290 * pitchShift, t + 0.045);
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(0.14 * volume, t);
      mg.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      mid.connect(mg);
      mg.connect(ctx.destination);
      mid.start(t);
      mid.stop(t + 0.055);
    };

    // 主接地音と棒がわずかに落ち着く副音
    triggerClack(0, 1.0, 1.0);
    triggerClack(0.036, 0.42, 1.12);
  }

  /**
   * アゲハマ（石取り）の音
   */
  public playCapture(count: number) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const clicks = Math.min(Math.max(count, 1), 6);

    for (let i = 0; i < clicks; i++) {
      const t = now + 0.075 + i * 0.048;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const base = 1520 + (i % 3) * 210 + Math.random() * 140;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 0.58, t + 0.035);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.085, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    }
  }

  /**
   * パスの静かな音
   */
  public playPass() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /**
   * 無効な着手の低い木音
   */
  public playInvalid() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.08);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /**
   * 待った（巻き戻し）の音
   */
  public playUndo() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(460, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.11);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /**
   * 終局の穏やかな和音
   */
  public playGameOver() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // 和風な響き（D4, A4, D5, E5）
    const notes = [293.66, 440.0, 587.33, 659.25];
    notes.forEach((freq, i) => {
      const t = now + i * 0.095;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.05);

      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.1);
    });
  }
}

export const soundManager = new SoundManager();
