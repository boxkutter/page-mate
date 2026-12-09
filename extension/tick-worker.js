// A steady timer for the recorder. Pages in the background get their own timers slowed to about once a second, which would make a
// screen + camera recording jerky as soon as you switch to the window you are teaching from. A worker's timer isn't slowed.
let t = null;
onmessage = e => { clearInterval(t); t = null; if (e.data && e.data.ms) t = setInterval(() => postMessage(0), e.data.ms); };
