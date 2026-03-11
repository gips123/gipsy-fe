// lib/robotAudio.ts

export class RobotVoiceSynth {
    private ctx: AudioContext | null = null;
    private currentSource: AudioBufferSourceNode | null = null;
    private ringModulator: OscillatorNode | null = null;

    constructor() {
        // We instantiate lazily when needed to comply with browser autoplay policies
    }

    // Returns true if audio context is successfully created
    private initContext() {
        if (!this.ctx) {
            // Use type assertion to unknown first to avoid the any lint error
            const win = window as unknown as { webkitAudioContext: typeof AudioContext };
            this.ctx = new (window.AudioContext || win.webkitAudioContext)();
        }

        // Ensure it's running (might be suspended due to autoplay policy)
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        return this.ctx;
    }

    // Decodes an audio array buffer fetched from the TTS API
    public async playRoboticSpeech(
        audioBuffer: ArrayBuffer,
        ringModFreq: number = 40,
        distortionAmount: number = 20,
        pitchRatio: number = 1.0, // 1.0 is normal, < 1.0 is lower pitch/rate, > 1.0 is higher
        onStart: () => void,
        onEnd: () => void
    ) {
        this.stop(); // Stop anything currently playing
        const ctx = this.initContext();

        try {
            // Decode the raw MP3/audio data into an AudioBuffer
            const decodedData = await ctx.decodeAudioData(audioBuffer);

            // Create main source node
            const source = ctx.createBufferSource();
            source.buffer = decodedData;

            // Apply pitch/rate shifting 
            source.playbackRate.value = pitchRatio;

            this.currentSource = source;

            // Ensure that event handlers fire properly
            source.onstart = onStart;
            source.onended = () => {
                this.stop();
                onEnd();
            };

            // ==== DSP: ROBOT EFFECTS CHAIN ====

            // 1. Dry/Wet Mix for Ring Modulator (VCA)
            const vca = ctx.createGain();
            vca.gain.value = 0; // The VCA volume is controlled by the voice signal

            this.ringModulator = ctx.createOscillator();
            this.ringModulator.type = 'sine';
            this.ringModulator.frequency.value = ringModFreq;

            this.ringModulator.connect(vca.gain);
            source.connect(vca);

            const dryMix = ctx.createGain();
            dryMix.gain.value = 0.5;

            const wetMix = ctx.createGain();
            wetMix.gain.value = 0.8;

            source.connect(dryMix);
            vca.connect(wetMix);

            // 2. Distortion to make it sound like a cheap speaker
            const distortion = ctx.createWaveShaper();
            distortion.curve = this.makeDistortionCurve(distortionAmount);
            distortion.oversample = '4x';

            const preDistortionMix = ctx.createGain();
            preDistortionMix.gain.value = 1.0;

            dryMix.connect(preDistortionMix);
            wetMix.connect(preDistortionMix);
            preDistortionMix.connect(distortion);

            // 3. Bandpass filter to cut out deep bass and super highs (telephone effect)
            const biquadFilter = ctx.createBiquadFilter();
            biquadFilter.type = "bandpass";

            // Adjust center frequency based on pitch ratio so the filter follows the voice down/up
            biquadFilter.frequency.value = 1200 * Math.max(0.5, pitchRatio);
            biquadFilter.Q.value = 0.8; // Bandwidth

            distortion.connect(biquadFilter);

            // 4. Master Volume
            const compressor = ctx.createDynamicsCompressor();
            compressor.threshold.value = -12;
            compressor.knee.value = 10;
            compressor.ratio.value = 8;
            compressor.attack.value = 0.05;
            compressor.release.value = 0.25;

            // Final chain
            biquadFilter.connect(compressor);
            compressor.connect(ctx.destination);

            // We explicitly call onStart since audio starting might not reliably fire the onstart event immediately
            onStart();

            // Start nodes
            this.ringModulator.start(0);
            source.start(0);

        } catch (e) {
            console.error("Audio decoding failed:", e);
            onEnd(); // Recover UI state
        }
    }

    public stop() {
        if (this.currentSource) {
            try { this.currentSource.stop(); } catch { /* ignore */ }
            this.currentSource.disconnect();
            this.currentSource = null;
        }
        if (this.ringModulator) {
            try { this.ringModulator.stop(); } catch { /* ignore */ }
            this.ringModulator.disconnect();
            this.ringModulator = null;
        }
    }

    // Helper function to generate distortion curve mathematically
    private makeDistortionCurve(amount: number) {
        const k = typeof amount === 'number' ? amount : 50;
        const n_samples = 44100;
        const curve = new Float32Array(n_samples);
        const deg = Math.PI / 180;
        let x;
        for (let i = 0; i < n_samples; ++i) {
            x = i * 2 / n_samples - 1;
            curve[i] = (3 + k) * x * 20 * deg / (Math.PI + k * Math.abs(x));
        }
        return curve;
    }
}
