// Configuration
const CONFIG = {
    min: 0.10,
    max: 3.00,
    step: 0.05, // Now updates in 0.05 increments when dragged
    scrollStep: 0.05,
    default: 1.00
};

// State variables to track if the user is interacting with the control
let isDraggingOrClicking = false;
let isHoveringContainer = false;

// Helper to update the visual gradient fill
function updateSliderFill(sliderElement) {
    const percentage = ((sliderElement.value - CONFIG.min) / (CONFIG.max - CONFIG.min)) * 100;
    sliderElement.style.backgroundSize = `${percentage}% 100%`;
}

// Helper to trigger the "click" animation on the text
function triggerClickAnimation(element) {
    element.classList.add('clicked');
    setTimeout(() => {
        element.classList.remove('clicked');
    }, 150); // Remove class after 150ms
}

// NEW FUNCTION: Simulates a mouse move on the main player to prevent the HUD from hiding.
let fakeMoveToggle = false;
function simulatePlayerActivity() {
    const player = document.querySelector('.html5-video-player');
    if (player) {
        fakeMoveToggle = !fakeMoveToggle;
        const clientX = fakeMoveToggle ? 100 : 101;
        const clientY = fakeMoveToggle ? 100 : 101;
        // Dispatch a synthetic mousemove event to reset YouTube's internal activity timer
        player.dispatchEvent(new MouseEvent('mousemove', {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: clientX,
            clientY: clientY
        }));
    }
}

// Continuous loop to keep the HUD visible while the user is interacting
setInterval(() => {
    if (isDraggingOrClicking || isHoveringContainer) {
        simulatePlayerActivity();
    }
}, 500); // Send activity signal every 500ms

function createSpeedController() {
    if (document.querySelector('.yt-speed-container')) return;

    const rightControls = document.querySelector('.ytp-right-controls');
    if (!rightControls) return;

    // --- Create Elements ---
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

    container.appendChild(slider);
    container.appendChild(display);
    rightControls.prepend(container);

    updateSliderFill(slider);

    // --- Interaction Start/End Tracking ---

    // Start tracking on mouse down over the container (slider or display)
    container.addEventListener('mousedown', () => {
        isDraggingOrClicking = true;
    });

    // Stop tracking when mouse is released anywhere on the document
    document.addEventListener('mouseup', () => {
        isDraggingOrClicking = false;
    });

    // Hover Tracking to prevent Autohide
    container.addEventListener('mouseenter', () => {
        isHoveringContainer = true;
        simulatePlayerActivity();
    });

    container.addEventListener('mouseleave', () => {
        isHoveringContainer = false;
    });

    // --- Core Speed Updater ---
    const updateSpeed = (newSpeed) => {
        const video = document.querySelector('video');
        if (video) {
            // Clamp value
            newSpeed = Math.min(Math.max(newSpeed, CONFIG.min), CONFIG.max);

            video.playbackRate = newSpeed;
            slider.value = newSpeed;
            display.innerText = newSpeed.toFixed(2) + 'x';
            updateSliderFill(slider);

            // FIX: Simulate player activity to prevent HUD from dropping down (immediate update)
            simulatePlayerActivity();
        }
    };

    // --- Event Listeners ---

    // 1. Slider Drag and Input
    slider.addEventListener('input', (e) => {
        // Since CONFIG.step is now 0.05, the input value is already snapped
        updateSliderFill(e.target);
        display.innerText = parseFloat(e.target.value).toFixed(2) + 'x';
        updateSpeed(parseFloat(e.target.value));
    });

    // 2. Hover Preview Logic - REMOVED (No mousemove or mouseout listeners here)

    // 3. Scroll Wheel (On the whole container - affects slider & display)
    container.addEventListener('wheel', (e) => {
        e.preventDefault();
        // FIX: Stop propagation to prevent fullscreen video player from scrolling down
        e.stopPropagation();

        const video = document.querySelector('video');
        if (!video) return;

        // Since scroll is continuous interaction, we start activity tracking here temporarily
        isDraggingOrClicking = true;
        setTimeout(() => isDraggingOrClicking = false, 100); // Stop after short buffer

        let currentSpeed = parseFloat(video.playbackRate);

        if (e.deltaY > 0) {
            currentSpeed += CONFIG.scrollStep;
        } else {
            currentSpeed -= CONFIG.scrollStep;
        }

        currentSpeed = parseFloat(currentSpeed.toFixed(2));

        updateSpeed(currentSpeed);
    }, { passive: false });

    // 4. Mouse Interactions on the Number Display (Left and Middle Click)
    display.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const video = document.querySelector('video');
        if (!video) return;

        let currentSpeed = parseFloat(video.playbackRate);

        // Left Click (0) -> Reset to 1.0x
        if (e.button === 0) {
            updateSpeed(1.0);
        }
        // Middle Click (1) -> Decrease by 0.05
        else if (e.button === 1) {
            let newSpeed = currentSpeed - CONFIG.scrollStep;
            newSpeed = parseFloat(newSpeed.toFixed(2));
            updateSpeed(newSpeed);
        }

        // Only trigger animation for Left and Middle click
        if (e.button === 0 || e.button === 1) {
            triggerClickAnimation(display);
        }
        // Note: isDraggingOrClicking is set to true by the container mousedown listener
    });

    // 5. Right Click Logic (Context Menu)
    display.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();

        const video = document.querySelector('video');
        if (!video) return;

        let currentSpeed = parseFloat(video.playbackRate);
        let newSpeed = currentSpeed + CONFIG.scrollStep;
        newSpeed = parseFloat(newSpeed.toFixed(2));

        updateSpeed(newSpeed);
        triggerClickAnimation(display);
        // Note: isDraggingOrClicking is set to true by the container mousedown listener
    });

    // --- Sync with YouTube Native Controls ---
    const video = document.querySelector('video');
    if (video) {
        // Ensure the initial video speed is set correctly
        const initialRate = video.playbackRate || CONFIG.default;
        updateSpeed(initialRate);

        video.addEventListener('ratechange', () => {
            const currentRate = video.playbackRate;
            // Only update if it differs significantly
            if (Math.abs(currentRate - parseFloat(slider.value)) > 0.001) {
                slider.value = currentRate;
                display.innerText = currentRate.toFixed(2) + 'x';
                updateSliderFill(slider);
            }
        });
    }
}

// Initialization Loop
setInterval(() => {
    createSpeedController();
}, 1000);