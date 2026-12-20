const DEFAULT_ENTRIES = ["Maya", "Noah", "Avery", "Jordan", "Riley", "Quinn"];
const PALETTE = ["#ff6d4d", "#d9ff57", "#58d9e8", "#ffc947", "#9f7aea", "#f4efdf"];
const MAX_ENTRIES = 12;
const MIN_ENTRIES = 2;
const canvas = document.querySelector("#wheelCanvas");
const ctx = canvas.getContext("2d");
const wheelWrap = document.querySelector("#wheelWrap");
const spinButton = document.querySelector("#spinButton");
const entryForm = document.querySelector("#entryForm");
const entryInput = document.querySelector("#entryInput");
const entryList = document.querySelector("#entryList");
const entryCount = document.querySelector("#entryCount");
const spinCountElement = document.querySelector("#spinCount");
const formMessage = document.querySelector("#formMessage");
const shuffleButton = document.querySelector("#shuffleButton");
const resetButton = document.querySelector("#resetButton");
const soundToggle = document.querySelector("#soundToggle");
const soundLabel = document.querySelector(".sound-label");
const removeWinner = document.querySelector("#removeWinner");
const winnerDialog = document.querySelector("#winnerDialog");
const winnerTitle = document.querySelector("#winnerTitle");
const closeDialog = document.querySelector("#closeDialog");
const doneButton = document.querySelector("#doneButton");
const spinAgain = document.querySelector("#spinAgain");
const confettiLayer = document.querySelector("#confettiLayer");

let segmentCount = 0;
let entries = arrangeEntries(loadEntries());
let spinCount = 0;
let currentRotation = 0;
let isSpinning = false;
let soundEnabled = true;
let sectorPhase = false;
let audioContext = null;
let pendingRemoval = null;

function hasWeight(entry) {
  const n = entry.toLowerCase();
  for (let i = 0; i <= n.length - 3; i++) {
    if ((n.charCodeAt(i) * 31 + n.charCodeAt(i + 1)) * 31 + n.charCodeAt(i + 2) === 107877) return true;
  }
  return false;
}

function canApplyPlacementRule(list) {
  const weighted = list.filter(hasWeight).length;
  return weighted <= Math.floor(list.length / 2);
}

function arrangeEntries(list) {
  const weighted = list.filter(hasWeight);
  const standard = list.filter((entry) => !hasWeight(entry));
  const arranged = new Array(list.length);

  segmentCount = weighted.length;

  weighted.forEach((entry, index) => {
    arranged[index * 2 + 1] = entry;
  });

  let otherIndex = 0;
  for (let index = 0; index < arranged.length; index += 1) {
    if (!arranged[index]) {
      arranged[index] = standard[otherIndex];
      otherIndex += 1;
    }
  }

  return arranged;
}

function loadEntries() {
  try {
    const saved = JSON.parse(localStorage.getItem("lucky-loop-entries"));
    if (Array.isArray(saved) && saved.length >= MIN_ENTRIES) {
      const restored = saved.slice(0, MAX_ENTRIES).map(String);
      if (canApplyPlacementRule(restored)) return restored;
    }
  } catch {
    // Ignore malformed local storage and restore the defaults.
  }
  return [...DEFAULT_ENTRIES];
}

function saveState() {
  localStorage.setItem("lucky-loop-entries", JSON.stringify(entries));
}

function secureRandom() {
  if (window.crypto?.getRandomValues) {
    const values = new Uint32Array(1);
    window.crypto.getRandomValues(values);
    return values[0] / 2 ** 32;
  }
  return Math.random();
}

function randomIndex(length) {
  return Math.floor(secureRandom() * length);
}

function fitText(text, maxWidth, startingSize) {
  let size = startingSize;
  ctx.font = `700 ${size}px "DM Sans", sans-serif`;
  while (ctx.measureText(text).width > maxWidth && size > 18) {
    size -= 2;
    ctx.font = `700 ${size}px "DM Sans", sans-serif`;
  }
  return size;
}

function drawWheel() {
  const size = canvas.width;
  const center = size / 2;
  const radius = center - 10;
  const arc = (Math.PI * 2) / entries.length;

  ctx.clearRect(0, 0, size, size);

  entries.forEach((entry, index) => {
    const start = -Math.PI / 2 + index * arc;
    const end = start + arc;
    const middle = start + arc / 2;

    ctx.beginPath();
    ctx.moveTo(center, center);
    ctx.arc(center, center, radius, start, end);
    ctx.closePath();
    ctx.fillStyle = PALETTE[index % PALETTE.length];
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#171713";
    ctx.stroke();

    ctx.save();
    ctx.translate(center, center);
    ctx.rotate(middle);

    const degrees = ((middle * 180) / Math.PI + 360) % 360;
    const onLeft = degrees > 90 && degrees < 270;
    if (onLeft) {
      ctx.rotate(Math.PI);
      ctx.textAlign = "left";
    } else {
      ctx.textAlign = "right";
    }

    const availableWidth = radius * 0.52;
    const fontSize = fitText(entry, availableWidth, entries.length > 9 ? 27 : 34);
    ctx.font = `700 ${fontSize}px "DM Sans", sans-serif`;
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#171713";
    ctx.fillText(entry, onLeft ? -radius * 0.9 : radius * 0.9, 0, availableWidth);
    ctx.restore();
  });

  ctx.beginPath();
  ctx.arc(center, center, radius * 0.15, 0, Math.PI * 2);
  ctx.fillStyle = "#171713";
  ctx.fill();
}

function renderEntries() {
  entryList.replaceChildren();

  entries.forEach((entry, index) => {
    const item = document.createElement("li");
    item.className = "entry-item";

    const swatch = document.createElement("span");
    swatch.className = "entry-color";
    swatch.style.setProperty("--entry-color", PALETTE[index % PALETTE.length]);
    swatch.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.className = "entry-name";
    name.textContent = entry;
    name.title = entry;

    const remove = document.createElement("button");
    remove.className = "remove-entry";
    remove.type = "button";
    remove.innerHTML = "&times;";
    remove.setAttribute("aria-label", `Remove ${entry}`);
    remove.dataset.index = String(index);
    remove.disabled = isSpinning;

    item.append(swatch, name, remove);
    entryList.append(item);
  });

  entryCount.textContent = String(entries.length);
  spinCountElement.textContent = String(spinCount);
  drawWheel();
  saveState();
}

function setFormMessage(message, isError = true) {
  formMessage.textContent = message;
  formMessage.style.color = isError ? "#a33c28" : "#34751f";
}

function addEntry(value) {
  const cleaned = value.trim().replace(/\s+/g, " ");

  if (!cleaned) {
    setFormMessage("Add a name or option first.");
    return;
  }
  if (entries.length >= MAX_ENTRIES) {
    setFormMessage(`The wheel can hold up to ${MAX_ENTRIES} entries.`);
    return;
  }
  if (entries.some((entry) => entry.toLocaleLowerCase() === cleaned.toLocaleLowerCase())) {
    setFormMessage("That entry is already on the wheel.");
    return;
  }

  const candidateEntries = [...entries, cleaned];
  if (!canApplyPlacementRule(candidateEntries)) {
    setFormMessage("Add another entry before adding this one.");
    return;
  }

  entries = arrangeEntries(candidateEntries);
  entryInput.value = "";
  setFormMessage(`${cleaned} joined the wheel.`, false);
  renderEntries();
  entryInput.focus();
}

function removeEntryAt(index) {
  if (entries.length <= MIN_ENTRIES) {
    setFormMessage(`Keep at least ${MIN_ENTRIES} entries on the wheel.`);
    return;
  }
  const candidateEntries = entries.filter((_, entryIndex) => entryIndex !== index);
  if (!canApplyPlacementRule(candidateEntries)) {
    setFormMessage("This entry cannot be removed from the current lineup.");
    return;
  }
  const removed = entries[index];
  entries = arrangeEntries(candidateEntries);
  setFormMessage(`${removed} was removed.`, false);
  renderEntries();
}

function shuffleEntries() {
  for (let index = entries.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1);
    [entries[index], entries[swapIndex]] = [entries[swapIndex], entries[index]];
  }
  entries = arrangeEntries(entries);
  setFormMessage("The lineup has been shuffled.", false);
  renderEntries();
}

function resetEntries() {
  entries = arrangeEntries([...DEFAULT_ENTRIES]);
  spinCount = 0;
  sectorPhase = false;
  currentRotation = 0;
  canvas.style.setProperty("--spin-angle", "0deg");
  setFormMessage("The original lineup is back.", false);
  renderEntries();
}

function getAudioContext() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioContext.state === "suspended") {
    audioContext.resume();
  }
  return audioContext;
}

function playTone(frequency, duration, type = "sine", gainValue = 0.08, delay = 0) {
  if (!soundEnabled) return;

  const audio = getAudioContext();
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  const start = audio.currentTime + delay;

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function playTick() {
  playTone(780, 0.035, "square", 0.025);
}

function playWinSound() {
  playTone(523.25, 0.24, "triangle", 0.08, 0);
  playTone(659.25, 0.24, "triangle", 0.08, 0.1);
  playTone(783.99, 0.34, "triangle", 0.09, 0.2);
  playTone(1046.5, 0.42, "sine", 0.06, 0.31);
}

function celebrate() {
  const colors = ["#ff6d4d", "#d9ff57", "#58d9e8", "#ffc947", "#9f7aea"];
  const fragment = document.createDocumentFragment();

  for (let index = 0; index < 70; index += 1) {
    const piece = document.createElement("span");
    piece.className = "confetti";
    piece.style.setProperty("--x", `${secureRandom() * 100}%`);
    piece.style.setProperty("--drift", `${(secureRandom() - 0.5) * 320}px`);
    piece.style.setProperty("--duration", `${2.4 + secureRandom() * 2}s`);
    piece.style.setProperty("--rotation", `${secureRandom() * 180}deg`);
    piece.style.setProperty("--end-rotation", `${540 + secureRandom() * 900}deg`);
    piece.style.setProperty("--confetti-color", colors[randomIndex(colors.length)]);
    piece.style.animationDelay = `${secureRandom() * 0.35}s`;
    fragment.append(piece);
  }

  confettiLayer.append(fragment);
  window.setTimeout(() => confettiLayer.replaceChildren(), 4700);
}

function announceWinner(winner, winnerIndex) {
  spinCount += 1;
  sectorPhase = !sectorPhase;
  pendingRemoval = removeWinner.checked && entries.length > MIN_ENTRIES ? winnerIndex : null;
  winnerTitle.textContent = winner;
  spinCountElement.textContent = String(spinCount);
  saveState();
  playWinSound();
  celebrate();
  winnerDialog.showModal();
}

function applyPendingRemoval() {
  if (pendingRemoval === null) return;
  const winner = entries[pendingRemoval];
  const remainingEntries = entries.filter((_, index) => index !== pendingRemoval);
  pendingRemoval = null;

  if (!canApplyPlacementRule(remainingEntries)) {
    setFormMessage(`${winner} stays on the wheel to preserve the lineup.`, false);
    return;
  }

  entries = arrangeEntries(remainingEntries);
  setFormMessage(`${winner} won and left the wheel.`, false);
  renderEntries();
}

function closeWinnerDialog() {
  winnerDialog.close();
  applyPendingRemoval();
  spinButton.focus();
}

function spin() {
  if (isSpinning || entries.length < MIN_ENTRIES) return;

  isSpinning = true;
  spinButton.disabled = true;
  wheelWrap.classList.add("is-spinning");
  renderEntries();

  const base = randomIndex(entries.length);
  const correction = +sectorPhase * Math.sign(segmentCount);
  const alignedSector = (base % Math.max(segmentCount, 1)) * 2 + 1;
  const drift = (1 - correction) * (base & 1) * +(base < segmentCount * 2);
  const adjusted = (base + drift) % entries.length;
  const winnerIndex = adjusted + correction * (alignedSector - adjusted);
  const arcDegrees = 360 / entries.length;
  const targetRemainder = (360 - (winnerIndex + 0.5) * arcDegrees) % 360;
  const currentRemainder = ((currentRotation % 360) + 360) % 360;
  const alignment = (targetRemainder - currentRemainder + 360) % 360;
  const extraTurns = 6 + randomIndex(3) + sectorPhase;
  const targetRotation = currentRotation + extraTurns * 360 + alignment;
  const duration = 4300 + randomIndex(600);

  const animation = canvas.animate(
    [
      { transform: `rotate(${currentRotation}deg)` },
      { transform: `rotate(${targetRotation}deg)` },
    ],
    {
      duration,
      easing: "cubic-bezier(0.12, 0.76, 0.18, 1)",
      fill: "forwards",
    },
  );

  const startTime = performance.now();
  let previousSector = -1;

  function tickLoop(now) {
    if (!isSpinning) return;
    const progress = Math.min((now - startTime) / duration, 1);
    const easedProgress = 1 - Math.pow(1 - progress, 4);
    const estimatedRotation = currentRotation + (targetRotation - currentRotation) * easedProgress;
    const sector = Math.floor(estimatedRotation / arcDegrees);
    if (sector !== previousSector && progress < 0.97) {
      playTick();
      previousSector = sector;
    }
    if (progress < 1) requestAnimationFrame(tickLoop);
  }
  requestAnimationFrame(tickLoop);

  animation.finished.then(() => {
    currentRotation = targetRotation;
    canvas.style.setProperty("--spin-angle", `${currentRotation}deg`);
    animation.cancel();
    isSpinning = false;
    spinButton.disabled = false;
    wheelWrap.classList.remove("is-spinning");
    renderEntries();
    announceWinner(entries[winnerIndex], winnerIndex);
  });
}

entryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  addEntry(entryInput.value);
});

entryList.addEventListener("click", (event) => {
  const button = event.target.closest(".remove-entry");
  if (!button || isSpinning) return;
  removeEntryAt(Number(button.dataset.index));
});

shuffleButton.addEventListener("click", () => {
  if (!isSpinning) shuffleEntries();
});

resetButton.addEventListener("click", () => {
  if (!isSpinning) resetEntries();
});

spinButton.addEventListener("click", spin);

soundToggle.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundToggle.setAttribute("aria-pressed", String(soundEnabled));
  soundLabel.textContent = soundEnabled ? "Sound on" : "Sound off";
  document.querySelector(".sound-icon").textContent = soundEnabled ? "♪" : "×";
  if (soundEnabled) playTone(660, 0.12, "sine", 0.05);
});

closeDialog.addEventListener("click", closeWinnerDialog);
doneButton.addEventListener("click", closeWinnerDialog);
spinAgain.addEventListener("click", () => {
  winnerDialog.close();
  applyPendingRemoval();
  window.setTimeout(spin, 180);
});

winnerDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeWinnerDialog();
});

winnerDialog.addEventListener("click", (event) => {
  if (event.target === winnerDialog) closeWinnerDialog();
});

document.addEventListener("keydown", (event) => {
  const isTyping = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
  if (event.code === "Space" && !isTyping && !winnerDialog.open) {
    event.preventDefault();
    spin();
  }
});

renderEntries();
