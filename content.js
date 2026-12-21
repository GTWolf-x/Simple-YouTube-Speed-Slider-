// YouTube Speedmaster - content script
// Adds a playback speed slider to the YouTube player controls.

// Defaults. min and max can be changed in the popup (saved with chrome.storage.sync).
const DEFAULT_SETTINGS = { minSpeed: 0.10, maxSpeed: 3.00, reverseScroll: false };

const CONFIG = {
    min: DEFAULT_SETTINGS.minSpeed,
    max: DEFAULT_SETTINGS.maxSpeed,
    reverseScroll: DEFAULT_SETTINGS.reverseScroll,
    step: 0.05,
    scrollStep: 0.05,
    default: 1.00,
    thumbWidth: 20,            // must match the thumb width in styles.css
    sliderSteps: 1000,         // slider positions 0..1000; 500 is exactly 1.00x, so the middle of the bar is 1.00x
    trackpadPixelsPerStep: 20, // accumulated trackpad pixels needed for one 0.05x step
    mouseWheelMinDelta: 50     // a single wheel event this big is treated as one mouse notch
};

let isDraggingOrClicking = false;
let isHoveringContainer = false;
let fakeMoveToggle = false;
let wheelTimer = null;
let trackpadAccumulator = 0;
let boundVideo = null;
let pointerDownOnSlider = false;
let lastPointerX = 0;
let ui = null; // { container, slider, display } once the controls exist

// ---------- helpers ----------

function clamp(value) {
    return Math.min(Math.max(value, CONFIG.min), CONFIG.max);
}

function roundToStep(value) {
    return parseFloat((Math.round(value / CONFIG.step) * CONFIG.step).toFixed(2));
}

function getVideo() {
    return document.querySelector('video');
}

// The slider is non-linear: 0.10x to 1.00x fills the left half, 1.00x to 3.00x fills the right half.
// So 1.00x always sits in the middle of the bar. Speeds still land on 0.05 steps.
const MID = CONFIG.sliderSteps / 2;

function speedToPosition(speed) {
    if (speed <= 1) return (speed - CONFIG.min) / (1 - CONFIG.min) * MID;
    return MID + (speed - 1) / (CONFIG.max - 1) * MID;
}

function positionToSpeed(position) {
    if (position <= MID) return CONFIG.min + (position / MID) * (1 - CONFIG.min);
    return 1 + ((position - MID) / MID) * (CONFIG.max - 1);
}

function updateSliderFill(slider) {
    const percentage = (slider.value / CONFIG.sliderSteps) * 100;
    slider.style.backgroundSize = `${percentage}% 100%`;
}

function triggerClickAnimation(element) {
    element.classList.add('clicked');
    setTimeout(() => element.classList.remove('clicked'), 150);
}

// Converts a horizontal mouse position over the slider into the speed it points to.
// The thumb is CONFIG.thumbWidth wide, so the usable travel is slightly narrower than the track.
function speedFromClientX(slider, clientX) {
    const rect = slider.getBoundingClientRect();
    const travel = rect.width - CONFIG.thumbWidth;
    const ratio = Math.min(Math.max((clientX - rect.left - CONFIG.thumbWidth / 2) / travel, 0), 1);
    return clamp(roundToStep(positionToSpeed(ratio * CONFIG.sliderSteps)));
}

// ---------- keep YouTube's controls visible while the user is using the slider ----------

function simulatePlayerActivity() {
    const player = document.querySelector('.html5-video-player');
    if (player) {
        fakeMoveToggle = !fakeMoveToggle;
        const clientX = fakeMoveToggle ? 100 : 101;
        const clientY = fakeMoveToggle ? 100 : 101;
        player.dispatchEvent(new MouseEvent('mousemove', {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: clientX,
            clientY: clientY
        }));
    }
}

// ---------- speed + UI sync ----------

function syncUi(rate) {
    if (!ui) return;
    ui.slider.value = speedToPosition(rate);
    ui.display.innerText = rate.toFixed(2) + 'x';
    updateSliderFill(ui.slider);
}

function applySpeed(newSpeed) {
    const video = getVideo();
    if (!video) return;
    const speed = clamp(parseFloat(newSpeed.toFixed(2)));
    video.playbackRate = speed;
    syncUi(speed);
    simulatePlayerActivity();
}

// ---------- hover preview (the number next to the slider shows the speed under the cursor) ----------

function showPreview(clientX) {
    if (!ui) return;
    const speed = speedFromClientX(ui.slider, clientX);
    ui.display.innerText = speed.toFixed(2) + 'x';
    ui.display.classList.add('previewing');
}

function hidePreview() {
    if (!ui) return;
    ui.display.classList.remove('previewing');
    const video = getVideo();
    ui.display.innerText = (video ? video.playbackRate : CONFIG.default).toFixed(2) + 'x';
}

// ---------- trackpad / mouse wheel ----------

function handleWheel(e) {
    e.preventDefault();
    e.stopPropagation();

    const video = getVideo();
    if (!video) return;

    // Keep the controls visible briefly while scrolling.
    isDraggingOrClicking = true;
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => { isDraggingOrClicking = false; }, 150);

    // Firefox reports line-based deltas; convert them to pixels roughly.
    // Default: scrolling up (or swiping down) speeds up. Reverse setting flips it.
    const direction = CONFIG.reverseScroll ? 1 : -1;
    const delta = direction * (e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY);

    let steps;
    if (Math.abs(delta) >= CONFIG.mouseWheelMinDelta) {
        // Mouse wheel: one notch = one step.
        steps = Math.sign(delta);
    } else {
        // Trackpad: many small events. Add them up and step once per threshold.
        trackpadAccumulator += delta;
        steps = Math.trunc(trackpadAccumulator / CONFIG.trackpadPixelsPerStep);
        trackpadAccumulator -= steps * CONFIG.trackpadPixelsPerStep;
    }

    if (steps === 0) return;
    applySpeed(video.playbackRate + steps * CONFIG.scrollStep);
}

// ---------- build and attach the controls ----------

function buildControls(rightControls) {
    const container = document.createElement('div');
    container.className = 'yt-speed-container';
    container.title = 'Scroll: ±0.05x | Left Click: 1.0x | Right Click: +0.05x | Middle: -0.05x';

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'yt-speed-slider';
    slider.min = 0;
    slider.max = CONFIG.sliderSteps;
    slider.step = 1;
    slider.value = speedToPosition(CONFIG.default);

    const display = document.createElement('div');
    display.className = 'yt-speed-display';
    display.innerText = CONFIG.default.toFixed(2) + 'x';

    container.appendChild(slider);
    container.appendChild(display);
    rightControls.prepend(container);

    ui = { container, slider, display };
    updateSliderFill(slider);

    // Interaction tracking
    container.addEventListener('mousedown', () => { isDraggingOrClicking = true; });
    container.addEventListener('mouseenter', () => {
        isHoveringContainer = true;
        simulatePlayerActivity();
    });
    container.addEventListener('mouseleave', () => {
        isHoveringContainer = false;
        hidePreview();
    });

    // Hover preview and click-to-jump
    slider.addEventListener('mousemove', (e) => {
        lastPointerX = e.clientX;
        showPreview(e.clientX);
    });
    slider.addEventListener('mouseleave', () => {
        // Keep showing the dragged value while the button is held down.
        if (!pointerDownOnSlider) hidePreview();
    });
    slider.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        pointerDownOnSlider = true;
        lastPointerX = e.clientX;
    });
    // Clicking or dragging fires "input". While the mouse is down we use the exact
    // position under the cursor, so the speed always matches the number shown while hovering.
    slider.addEventListener('input', (e) => {
        const speed = pointerDownOnSlider
            ? speedFromClientX(slider, lastPointerX)
            : roundToStep(positionToSpeed(parseFloat(e.target.value)));
        applySpeed(speed);
        if (pointerDownOnSlider) display.classList.add('previewing');
    });

    // Trackpad and mouse wheel
    container.addEventListener('wheel', handleWheel, { passive: false });

    // Number display: left = reset, middle = -0.05x, right = +0.05x
    display.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const video = getVideo();
        if (!video) return;

        if (e.button === 0) {
            applySpeed(1.0);
        } else if (e.button === 1) {
            applySpeed(video.playbackRate - CONFIG.scrollStep);
        }

        if (e.button === 0 || e.button === 1) {
            triggerClickAnimation(display);
        }
    });

    display.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const video = getVideo();
        if (!video) return;

        applySpeed(video.playbackRate + CONFIG.scrollStep);
        triggerClickAnimation(display);
    });
}

// Runs every second. Adds the controls if they are missing (YouTube re-renders the
// player on navigation) and re-attaches the sync listener if the <video> element was replaced.
function ensureControls() {
    const rightControls = document.querySelector('.ytp-right-controls');
    if (!rightControls) return;

    let justBuilt = false;
    if (!document.querySelector('.yt-speed-container')) {
        buildControls(rightControls);
        justBuilt = true;
    }

    const video = getVideo();
    if (!video) return;

    if (video !== boundVideo) {
        boundVideo = video;
        video.addEventListener('ratechange', () => {
            if (Math.abs(video.playbackRate - positionToSpeed(parseFloat(ui.slider.value))) > 0.001) {
                syncUi(video.playbackRate);
            }
        });
        syncUi(video.playbackRate || CONFIG.default);
    } else if (justBuilt) {
        syncUi(video.playbackRate || CONFIG.default);
    }
}

// ---------- startup ----------

// ---------- settings (saved by the popup) ----------

function clampNumber(value, low, high, fallback) {
    const n = parseFloat(value);
    if (Number.isNaN(n)) return fallback;
    return Math.min(Math.max(n, low), high);
}

function applySettings(settings) {
    // Keep 1.00x inside the range so the midpoint of the bar is always 1.00x.
    CONFIG.min = clampNumber(settings.minSpeed, 0.05, 0.95, DEFAULT_SETTINGS.minSpeed);
    CONFIG.max = clampNumber(settings.maxSpeed, 1.05, 4.00, DEFAULT_SETTINGS.maxSpeed);
    CONFIG.reverseScroll = !!settings.reverseScroll;

    const video = getVideo();
    if (ui && video) syncUi(video.playbackRate);
}

function loadSettings() {
    if (typeof chrome === 'undefined' || !chrome.storage) return;
    chrome.storage.sync.get(DEFAULT_SETTINGS, applySettings);
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync') return;
        const next = {};
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
            next[key] = changes[key] ? changes[key].newValue : CONFIG[key === 'minSpeed' ? 'min' : key === 'maxSpeed' ? 'max' : key];
        }
        applySettings(next);
    });
}

// Single global listeners (not re-added on every build)
document.addEventListener('mouseup', () => {
    isDraggingOrClicking = false;
    if (pointerDownOnSlider) {
        pointerDownOnSlider = false;
        if (ui && !ui.slider.matches(':hover')) hidePreview();
    }
});
document.addEventListener('mousemove', (e) => {
    // Follow the cursor while dragging, even outside the slider.
    if (pointerDownOnSlider) lastPointerX = e.clientX;
});

setInterval(() => {
    if (isDraggingOrClicking || isHoveringContainer) {
        simulatePlayerActivity();
    }
}, 500);

setInterval(ensureControls, 1000);
ensureControls();
loadSettings();
