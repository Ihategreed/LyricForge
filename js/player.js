const PEAKS_PER_SECOND = 100;

export class Player {
  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.hasAudio = false;
    this.audioName = '';
    this.silentDuration = 180;
    this.playing = false;
    this.rate = 1;
    this.peaks = null;
    this.onEnded = null;
    this.onPeaks = null;

    this.pauseAt = null;
    this.silentTime = 0;
    this.lastTick = 0;
    this.objectUrl = null;
    this.audioContext = null;
    this.streamDestination = null;
    this.sourceNode = null;

    this.audio.addEventListener('ended', () => {
      this.playing = false;
      this.onEnded?.();
    });
  }

  get duration() {
    if (this.hasAudio && Number.isFinite(this.audio.duration)) return this.audio.duration;
    return this.silentDuration;
  }

  get time() {
    return this.hasAudio ? this.audio.currentTime : this.silentTime;
  }

  play() {
    if (this.playing) return;
    if (this.time >= this.duration - 0.02) this.seek(0);
    this.playing = true;
    if (this.hasAudio) {
      this.resumeAudioContext();
      this.audio.playbackRate = this.rate;
      this.audio.play().catch(() => {
        this.playing = false;
      });
    } else {
      this.lastTick = performance.now();
    }
  }

  pause() {
    this.pauseAt = null;
    if (!this.playing) return;
    this.playing = false;
    if (this.hasAudio) this.audio.pause();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  playUntil(time) {
    this.play();
    this.pauseAt = time;
  }

  seek(time) {
    this.pauseAt = null;
    const target = Math.max(0, Math.min(this.duration, time));
    if (this.hasAudio) this.audio.currentTime = target;
    else this.silentTime = target;
  }

  setRate(rate) {
    this.rate = rate;
    if (this.hasAudio) this.audio.playbackRate = rate;
  }

  setVolume(volume) {
    this.audio.volume = Math.max(0, Math.min(1, volume));
  }

  tick() {
    if (!this.hasAudio && this.playing) {
      const now = performance.now();
      this.silentTime += ((now - this.lastTick) / 1000) * this.rate;
      this.lastTick = now;
      if (this.silentTime >= this.duration) {
        this.silentTime = this.duration;
        this.playing = false;
        this.onEnded?.();
      }
    }
    if (this.pauseAt != null && this.time >= this.pauseAt) this.pause();
  }

  async loadFile(file) {
    this.pause();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = URL.createObjectURL(file);
    this.audio.src = this.objectUrl;

    await new Promise((resolve, reject) => {
      const done = () => {
        this.audio.removeEventListener('loadedmetadata', onLoaded);
        this.audio.removeEventListener('error', onError);
      };
      const onLoaded = () => {
        done();
        resolve();
      };
      const onError = () => {
        done();
        reject(new Error('Could not read that audio file'));
      };
      this.audio.addEventListener('loadedmetadata', onLoaded);
      this.audio.addEventListener('error', onError);
    });

    this.hasAudio = true;
    this.audioName = file.name;
    this.audio.playbackRate = this.rate;
    this.peaks = null;
    this.decodePeaks(file).catch(() => {});
  }

  clearAudio() {
    this.pause();
    this.hasAudio = false;
    this.audioName = '';
    this.peaks = null;
    this.silentTime = 0;
    this.audio.removeAttribute('src');
    this.audio.load();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  getAudioStream() {
    const context = this.resumeAudioContext();
    if (!context?.createMediaStreamDestination) return null;
    if (!this.sourceNode) {
      this.sourceNode = context.createMediaElementSource(this.audio);
      this.streamDestination = context.createMediaStreamDestination();
      this.sourceNode.connect(this.streamDestination);
      this.sourceNode.connect(context.destination);
    }
    return this.streamDestination.stream;
  }

  resumeAudioContext() {
    if (!this.audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) this.audioContext = new AudioContextClass();
    }
    if (this.audioContext?.state === 'suspended') this.audioContext.resume().catch(() => {});
    return this.audioContext;
  }

  async decodePeaks(file) {
    const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const context = OfflineContext ? new OfflineContext(1, 1, 44100) : this.resumeAudioContext();
    const data = await file.arrayBuffer();
    const buffer = await new Promise((resolve, reject) => context.decodeAudioData(data, resolve, reject));
    this.peaks = computePeaks(buffer, PEAKS_PER_SECOND);
    this.onPeaks?.();
  }
}

function computePeaks(buffer, perSecond) {
  const count = Math.ceil(buffer.duration * perSecond);
  const peaks = new Float32Array(count);
  const channels = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));

  const samplesPerPeak = Math.max(1, Math.floor(buffer.sampleRate / perSecond));
  let loudest = 0;
  for (let i = 0; i < count; i++) {
    const from = i * samplesPerPeak;
    const to = Math.min(from + samplesPerPeak, buffer.length);
    const step = Math.max(1, Math.floor((to - from) / 24));
    let peak = 0;
    for (const data of channels) {
      for (let s = from; s < to; s += step) peak = Math.max(peak, Math.abs(data[s]));
    }
    peaks[i] = peak;
    loudest = Math.max(loudest, peak);
  }
  if (loudest > 0) for (let i = 0; i < count; i++) peaks[i] /= loudest;
  return peaks;
}

export const player = new Player();
