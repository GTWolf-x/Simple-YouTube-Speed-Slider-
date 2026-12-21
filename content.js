// YouTube Speedmaster - content script
// Adds a playback speed slider to the YouTube player controls.

const CONFIG = {
    min: 0.10,
    max: 3.00,
    step: 0.05,
    scrollStep: 0.05,
    default: 1.00,
    thumbWidth: 20,            // must match the thumb width in styles.css
    trackpadPixelsPerStep: 20, // accumulated trackpad pixels needed for one 0.05x step
    mouseWheelMinDelta: 50     // a single wheel event this big is treated as one mouse notch
};

let isDraggingOrClicking = false;
let isHoveringContainer = false;
let fakeMoveToggle = false;
let wheelTimer = null;
let trackpadAccumulator = 0;
let boundVideo = null;
let ui = null; // { container, slider, display, tooltip } once the controls exist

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

function updateSliderFill(slider) {
    const percentage = ((slider.value - CONFIG.min) / (CONFIG.max - CONFIG.min)) * 100;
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
    return clamp(roundToStep(CONFIG.min + ratio * (CONFIG.max - CONFIG.min)));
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
    ui.slider.value = rate;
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

// ---------- tooltip (speed preview under the cursor) ----------

function showTooltip(clientX) {
    if (!ui) return;
    const speed = speedFromClientX(ui.slider, clientX);
    const sliderRect = ui.slider.getBoundingClientRect();
    ui.tooltip.innerText = speed.toFixed(2) + 'x';
    ui.tooltip.style.left = clientX + 'px';
    ui.tooltip.style.top = sliderRect.top + 'px';
    ui.tooltip.classList.add('visible');
}

function hideTooltip() {
    if (ui) ui.tooltip.classList.remove('visible');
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
    // Negated so scrolling up (or swiping down) speeds up, and scrolling down slows down.
    const delta = (e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * -1;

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
    slider.min = CONFIG.min;
    slider.max = CONFIG.max;
    slider.step = CONFIG.step;
    slider.value = CONFIG.default;

    const display = document.createElement('div');
    display.className = 'yt-speed-display';
    display.innerText = CONFIG.default.toFixed(2) + 'x';

    const tooltip = document.createElement('div');
    tooltip.className = 'yt-speed-tooltip';

    container.appendChild(slider);
    container.appendChild(display);
    rightControls.prepend(container);

    // The tooltip lives on the player, not in the control bar, because the control bar
    // clips anything that sticks out above it. The player is also the element that shows in fullscreen.
    document.querySelectorAll('.yt-speed-tooltip').forEach((node) => node.remove());
    const player = document.querySelector('.html5-video-player') || rightControls;
    player.appendChild(tooltip);

    ui = { container, slider, display, tooltip };
    updateSliderFill(slider);

    // Interaction tracking
    container.addEventListener('mousedown', () => { isDraggingOrClicking = true; });
    container.addEventListener('mouseenter', () => {
        isHoveringContainer = true;
        simulatePlayerActivity();
    });
    container.addEventListener('mouseleave', () => {
        isHoveringContainer = false;
        hideTooltip();
    });

    // Hover preview and click-to-jump
    slider.addEventListener('mousemove', (e) => showTooltip(e.clientX));
    slider.addEventListener('mouseleave', hideTooltip);
    // Clicking the track makes Chrome move the thumb to that point and fire "input",
    // so this one handler covers both clicking and dragging.
    slider.addEventListener('input', (e) => {
        updateSliderFill(e.target);
        display.innerText = parseFloat(e.target.value).toFixed(2) + 'x';
        applySpeed(parseFloat(e.target.value));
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
            if (Math.abs(video.playbackRate - parseFloat(ui.slider.value)) > 0.001) {
                syncUi(video.playbackRate);
            }
        });
        syncUi(video.playbackRate || CONFIG.default);
    } else if (justBuilt) {
        syncUi(video.playbackRate || CONFIG.default);
    }
}

// ---------- startup ----------

// Single global listeners (not re-added on every build)
document.addEventListener('mouseup', () => { isDraggingOrClicking = false; });

setInterval(() => {
    if (isDraggingOrClicking || isHoveringContainer) {
        simulatePlayerActivity();
    }
}, 500);

setInterval(ensureControls, 1000);
ensureControls();
