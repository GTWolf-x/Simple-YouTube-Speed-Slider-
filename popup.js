// Popup settings for YouTube Speedmaster. Saved with chrome.storage.sync;
// the content script on YouTube picks up changes live.

const DEFAULTS = { minSpeed: 0.10, maxSpeed: 3.00, reverseScroll: false };

const minSelect = document.getElementById('minSpeed');
const maxSelect = document.getElementById('maxSpeed');
const reverseToggle = document.getElementById('reverseScroll');
const directionHint = document.getElementById('directionHint');
const statusEl = document.getElementById('status');
const resetButton = document.getElementById('reset');

// Build dropdown options in 0.05 steps.
// Min: 0.05x to 0.95x. Max: 1.05x to 4.00x. 1.00x always stays inside the range.
function fillOptions(select, from, to) {
    for (let i = Math.round(from * 20); i <= Math.round(to * 20); i++) {
        const value = i / 20;
        const option = document.createElement('option');
        option.value = value.toFixed(2);
        option.textContent = value.toFixed(2) + 'x';
        select.appendChild(option);
    }
}
fillOptions(minSelect, 0.05, 0.95);
fillOptions(maxSelect, 1.05, 4.00);

function updateDirectionHint() {
    directionHint.textContent = reverseToggle.checked
        ? 'Scroll down or swipe down speeds up'
        : 'Scroll up or swipe up speeds up';
}

function showSaved() {
    statusEl.textContent = 'Saved';
    clearTimeout(showSaved.timer);
    showSaved.timer = setTimeout(() => { statusEl.textContent = ''; }, 1200);
}

function save(partial) {
    chrome.storage.sync.set(partial, showSaved);
}

function render(settings) {
    minSelect.value = Number(settings.minSpeed).toFixed(2);
    maxSelect.value = Number(settings.maxSpeed).toFixed(2);
    reverseToggle.checked = !!settings.reverseScroll;
    updateDirectionHint();
}

minSelect.addEventListener('change', () => {
    save({ minSpeed: parseFloat(minSelect.value) });
});

maxSelect.addEventListener('change', () => {
    save({ maxSpeed: parseFloat(maxSelect.value) });
});

reverseToggle.addEventListener('change', () => {
    updateDirectionHint();
    save({ reverseScroll: reverseToggle.checked });
});

resetButton.addEventListener('click', () => {
    render(DEFAULTS);
    chrome.storage.sync.set(DEFAULTS, showSaved);
});

chrome.storage.sync.get(DEFAULTS, render);
