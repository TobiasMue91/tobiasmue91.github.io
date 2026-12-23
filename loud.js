/* A tool whose job is sound is heard on an iPhone whose silent switch is on.

     <script src="../loud.js"></script>        right after the viewport tag, before the page's own scripts

   Safari files Web Audio under "ambient" sound, which the silent switch mutes: the page plays, its meters move, and nothing
   is heard. As "playback" it is heard, like a video. That has two costs, and this file and its users mind both:
   * A page that is "playback" is refused the microphone, or loses it. So while one is asked for or open, the type is "auto".
   * Sound of the type "playback" ends the music of another app. So this is for tools that are there for their sound (a metronome,
     noise, an audio editor). Not for games, or for a chime or click beside something else. An alarm sets the type itself,
     only while it rings: grep audioSession tools/timer.html.
   Nothing happens in other browsers, or before Safari 16.4. The camera is not affected. Test: npm run test:loud */
(() => {
    const session = navigator.audioSession, devices = navigator.mediaDevices;
    if (!session) return;
    let sounds = false, asking = 0;
    const mics = new Set();
    const settle = () => {
        for (const t of mics) if (t.readyState === 'ended') mics.delete(t);
        try { session.type = sounds && !asking && !mics.size ? 'playback' : 'auto'; } catch (e) {}
    };
    for (const name of ['AudioContext', 'webkitAudioContext']) {
        const Native = window[name];
        if (Native) window[name] = class extends Native { constructor(...args) { super(...args); sounds = true; settle(); } };
    }
    if (!devices || !devices.getUserMedia) return;
    const ask = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async want => {
        if (!want || !want.audio) return ask(want);
        asking++; settle();
        try {
            const stream = await ask(want);
            for (const t of stream.getAudioTracks()) {
                const stop = t.stop.bind(t);
                t.stop = () => { stop(); settle(); };
                t.addEventListener('ended', settle);
                mics.add(t);
            }
            return stream;
        } finally { asking--; settle(); }
    };
})();
