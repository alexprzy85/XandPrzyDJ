import 'https://cdnjs.cloudflare.com/ajax/libs/tone/14.7.77/Tone.js';

function setupFX(audioContext) {
    const distortion = new Tone.Distortion(0.4).toDestination();
    const horn = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "sawtooth" },
        envelope: { attack: 0.001, decay: 0.5, sustain: 0.1, release: 0.2 },
        volume: -2
    }).connect(distortion);

    const laser = new Tone.Synth({
        oscillator: { type: "sawtooth" },
        envelope: { attack: 0.01, decay: 0.2, sustain: 0.1, release: 0.1 },
        volume: -10
    }).toDestination();
    const laserPitchEnv = new Tone.FrequencyEnvelope({
        attack: 0.01, decay: 0.2, sustain: 0, release: 0.1,
        baseFrequency: "G5", octaves: -3
    }).connect(laser.frequency);

    document.getElementById('bomb-fx').addEventListener('click', () => {
        if (audioContext.state === 'suspended') audioContext.resume();
        const now = Tone.now();
        const noise = new Tone.Noise("white").toDestination(); noise.volume.value = -10;
        const filter = new Tone.Filter(2000, "lowpass").toDestination();
        noise.connect(filter);
        filter.frequency.rampTo(100, 1, now);
        noise.start(now).stop(now + 1);
        const synth = new Tone.MembraneSynth().toDestination();
        synth.triggerAttackRelease("C1", "8n", now + 0.9);
    });

    document.getElementById('horn-fx').addEventListener('click', () => {
        if (audioContext.state === 'suspended') audioContext.resume();
        horn.triggerAttackRelease(["C4", "G4", "C5"], "0.5s");
    });

    document.getElementById('laser-fx').addEventListener('click', () => {
        if (audioContext.state === 'suspended') audioContext.resume();
        const now = Tone.now();
        laser.triggerAttackRelease("0.2s", now);
        laserPitchEnv.triggerAttackRelease("0.2s", now);
    });
}

export { setupFX };