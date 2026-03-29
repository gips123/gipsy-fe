// lib/robotAudio.ts

type Disposable = { dispose: () => void };

export class RobotVoiceSynth {
    private ctx: AudioContext | null = null;
    private currentSource: AudioBufferSourceNode | null = null;
    private ringModulator: OscillatorNode | null = null;

    /** Waktu (AudioContext) untuk chunk berikutnya — antrean terjadwal tanpa jeda callback. */
    private scheduleNextTime = 0;
    private scheduleSessionId = 0;
    private scheduledDisposers: Disposable[] = [];

    constructor() {
        // We instantiate lazily when needed to comply with browser autoplay policies
    }

    /** Panggil dari gestur pengguna (klik). Mengembalikan true jika AudioContext sudah running. */
    async unlockAudio(): Promise<boolean> {
        await this.getActiveContext();
        return this.ctx?.state === "running";
    }

    /**
     * Wajib await sebelum play — browser men-suspend AudioContext sampai ada gestur pengguna;
     * tanpa await, resume() belum selesai dan audio tidak keluar (mis. TTS otomatis dari vision).
     */
    private async getActiveContext(): Promise<AudioContext> {
        if (!this.ctx) {
            const win = window as unknown as { webkitAudioContext: typeof AudioContext };
            this.ctx = new (window.AudioContext || win.webkitAudioContext)();
        }
        if (this.ctx.state === "suspended") {
            try {
                await this.ctx.resume();
            } catch (e) {
                console.warn("AudioContext.resume() gagal:", e);
            }
        }
        if (this.ctx.state !== "running") {
            console.warn(
                `[Robot TTS] AudioContext status "${this.ctx.state}" — jika tidak ada suara, klik sekali di halaman (autoplay browser).`
            );
        }
        return this.ctx;
    }

    /**
     * Mulai sesi pemutaran berantai: chunk berikutnya dijadwalkan di ujung chunk sebelumnya
     * (lebih rapat daripada play → onended → play).
     */
    async beginScheduledSession(): Promise<void> {
        this.stop();
        const ctx = await this.getActiveContext();
        // Jeda minimal sebelum chunk pertama (autoplay / sink buffer).
        this.scheduleNextTime = ctx.currentTime + 0.012;
    }

    /**
     * Satu chunk WAV dari TTS; di-decode dan dijadwalkan pada timeline AudioContext.
     */
    public async enqueueScheduledRoboticSpeech(
        audioBuffer: ArrayBuffer,
        ringModFreq: number = 40,
        distortionAmount: number = 20,
        pitchRatio: number = 1.0
    ): Promise<void> {
        const session = this.scheduleSessionId;
        const ctx = await this.getActiveContext();

        let decodedData: AudioBuffer;
        try {
            decodedData = await ctx.decodeAudioData(audioBuffer.slice(0));
        } catch (e) {
            console.error("Audio decoding failed:", e);
            return;
        }

        if (session !== this.scheduleSessionId) {
            return;
        }

        const startWhen = Math.max(this.scheduleNextTime, ctx.currentTime + 0.006);
        const wallDuration = decodedData.duration / pitchRatio;
        this.scheduleNextTime = startWhen + wallDuration;

        return new Promise((resolve) => {
            if (session !== this.scheduleSessionId) {
                resolve();
                return;
            }

            const source = ctx.createBufferSource();
            source.buffer = decodedData;
            source.playbackRate.value = pitchRatio;

            const ringMod = ctx.createOscillator();
            ringMod.type = "sine";
            ringMod.frequency.value = ringModFreq;

            const vca = ctx.createGain();
            vca.gain.value = 0;
            ringMod.connect(vca.gain);
            source.connect(vca);

            const dryMix = ctx.createGain();
            dryMix.gain.value = 0.5;
            const wetMix = ctx.createGain();
            wetMix.gain.value = 0.8;
            source.connect(dryMix);
            vca.connect(wetMix);

            const distortion = ctx.createWaveShaper();
            distortion.curve = this.makeDistortionCurve(distortionAmount);
            distortion.oversample = "4x";

            const preDistortionMix = ctx.createGain();
            preDistortionMix.gain.value = 1.0;
            dryMix.connect(preDistortionMix);
            wetMix.connect(preDistortionMix);
            preDistortionMix.connect(distortion);

            const biquadFilter = ctx.createBiquadFilter();
            biquadFilter.type = "bandpass";
            biquadFilter.frequency.value = 1200 * Math.max(0.5, pitchRatio);
            biquadFilter.Q.value = 0.8;
            distortion.connect(biquadFilter);

            const compressor = ctx.createDynamicsCompressor();
            compressor.threshold.value = -12;
            compressor.knee.value = 10;
            compressor.ratio.value = 8;
            compressor.attack.value = 0.05;
            compressor.release.value = 0.25;
            biquadFilter.connect(compressor);
            compressor.connect(ctx.destination);

            const disposer: Disposable = {
                dispose: () => {
                    try {
                        source.stop(0);
                    } catch {
                        /* */
                    }
                    try {
                        ringMod.stop(0);
                    } catch {
                        /* */
                    }
                    try {
                        source.disconnect();
                    } catch {
                        /* */
                    }
                    try {
                        ringMod.disconnect();
                    } catch {
                        /* */
                    }
                    try {
                        vca.disconnect();
                    } catch {
                        /* */
                    }
                    try {
                        dryMix.disconnect();
                    } catch {
                        /* */
                    }
                    try {
                        wetMix.disconnect();
                    } catch {
                        /* */
                    }
                    try {
                        preDistortionMix.disconnect();
                    } catch {
                        /* */
                    }
                    try {
                        distortion.disconnect();
                    } catch {
                        /* */
                    }
                    try {
                        biquadFilter.disconnect();
                    } catch {
                        /* */
                    }
                    try {
                        compressor.disconnect();
                    } catch {
                        /* */
                    }
                },
            };

            this.scheduledDisposers.push(disposer);

            source.onended = () => {
                disposer.dispose();
                const i = this.scheduledDisposers.indexOf(disposer);
                if (i >= 0) {
                    this.scheduledDisposers.splice(i, 1);
                }
                resolve();
            };

            try {
                ringMod.start(startWhen);
                source.start(startWhen);
            } catch (e) {
                console.error(e);
                disposer.dispose();
                resolve();
            }
        });
    }

    public async playRoboticSpeech(
        audioBuffer: ArrayBuffer,
        ringModFreq: number = 40,
        distortionAmount: number = 20,
        pitchRatio: number = 1.0,
        onStart: () => void,
        onEnd: () => void
    ) {
        this.stop();
        const ctx = await this.getActiveContext();

        try {
            const decodedData = await ctx.decodeAudioData(audioBuffer.slice(0));

            const source = ctx.createBufferSource();
            source.buffer = decodedData;
            source.playbackRate.value = pitchRatio;

            this.currentSource = source;

            source.onended = () => {
                this.stop();
                onEnd();
            };

            this.ringModulator = ctx.createOscillator();
            this.ringModulator.type = "sine";
            this.ringModulator.frequency.value = ringModFreq;

            const vca = ctx.createGain();
            vca.gain.value = 0;
            this.ringModulator.connect(vca.gain);
            source.connect(vca);

            const dryMix = ctx.createGain();
            dryMix.gain.value = 0.5;

            const wetMix = ctx.createGain();
            wetMix.gain.value = 0.8;

            source.connect(dryMix);
            vca.connect(wetMix);

            const distortion = ctx.createWaveShaper();
            distortion.curve = this.makeDistortionCurve(distortionAmount);
            distortion.oversample = "4x";

            const preDistortionMix = ctx.createGain();
            preDistortionMix.gain.value = 1.0;

            dryMix.connect(preDistortionMix);
            wetMix.connect(preDistortionMix);
            preDistortionMix.connect(distortion);

            const biquadFilter = ctx.createBiquadFilter();
            biquadFilter.type = "bandpass";
            biquadFilter.frequency.value = 1200 * Math.max(0.5, pitchRatio);
            biquadFilter.Q.value = 0.8;

            distortion.connect(biquadFilter);

            const compressor = ctx.createDynamicsCompressor();
            compressor.threshold.value = -12;
            compressor.knee.value = 10;
            compressor.ratio.value = 8;
            compressor.attack.value = 0.05;
            compressor.release.value = 0.25;

            biquadFilter.connect(compressor);
            compressor.connect(ctx.destination);

            onStart();

            this.ringModulator.start(0);
            source.start(0);
        } catch (e) {
            console.error("Audio decoding failed:", e);
            onEnd();
        }
    }

    public stop() {
        this.scheduleSessionId += 1;

        for (const d of this.scheduledDisposers) {
            try {
                d.dispose();
            } catch {
                /* */
            }
        }
        this.scheduledDisposers = [];
        this.scheduleNextTime = 0;

        if (this.currentSource) {
            try {
                this.currentSource.stop();
            } catch {
                /* */
            }
            try {
                this.currentSource.disconnect();
            } catch {
                /* */
            }
            this.currentSource = null;
        }
        if (this.ringModulator) {
            try {
                this.ringModulator.stop();
            } catch {
                /* */
            }
            try {
                this.ringModulator.disconnect();
            } catch {
                /* */
            }
            this.ringModulator = null;
        }
    }

    private makeDistortionCurve(amount: number) {
        const k = typeof amount === "number" ? amount : 50;
        const n_samples = 44100;
        const curve = new Float32Array(n_samples);
        const deg = Math.PI / 180;
        let x;
        for (let i = 0; i < n_samples; ++i) {
            x = (i * 2) / n_samples - 1;
            curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
        }
        return curve;
    }
}
