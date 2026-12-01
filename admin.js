const season = [...seasons].sort((a, b) => a.number - b.number).at(-1);
const recordings = recordingsFor(season);
const form = document.getElementById("recording-form");
const matchday = form.elements.matchday;
const youtube = form.elements.youtube;
const shareWithPair = form.elements.shareWithPair;
const pairLabel = document.getElementById("video-pair-label");
const videoCoverage = document.getElementById("video-coverage");
const status = document.getElementById("save-status");
const save = form.querySelector("button[type=submit]");
const resetMatchdays = document.getElementById("reset-matchdays");
const days = Array.from({ length: 12 }, (_, index) => index + 1);
const colours = Object.keys(season.lineup);

document.getElementById("admin-season").textContent = `Season ${season.number}`;
document.getElementById("admin-scores").innerHTML = colours.map(colour =>
    `<label>${clubs[season.lineup[colour]].name}
        <input type="number" name="${colour}" min="0" max="5" step="1" inputmode="numeric" required>
    </label>`).join("");

function loadDays(selected) {
    matchday.innerHTML = days.map(day => `<option value="${day}">Matchday ${day}${recordings[day] ? " (recorded)" : ""}</option>`).join("");
    matchday.value = String(selected);
}

function loadRecording() {
    const day = Number(matchday.value);
    const partner = pairedMatchday(day);
    const recording = recordings[day];
    const replay = matchdayVideo(recordings, day);
    const sharedFromPartner = Boolean(replay && replay.owner !== day);
    for (const colour of colours) form.elements[colour].value = recording?.[colour] ?? "";
    youtube.setCustomValidity("");
    youtube.value = replay ? `https://www.youtube.com/watch?v=${replay.id}` : "";
    youtube.disabled = sharedFromPartner;
    shareWithPair.checked = replay?.matchdays.length === 2;
    shareWithPair.disabled = sharedFromPartner;
    const pair = [Math.min(day, partner), Math.max(day, partner)];
    pairLabel.textContent = `This video covers ${matchdayVideoLabel(pair)}`;
    videoCoverage.textContent = sharedFromPartner
        ? `This link is shared from Matchday ${replay.owner}. Edit it there.`
        : "Tick the box if one upload covers both matchdays. Save the scores on each day as usual.";
}

function videoId(value) {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol)) return null;
    const host = url.hostname.replace(/^(www\.|m\.)/, "");
    const path = url.pathname.split("/").filter(Boolean);
    const id = host === "youtu.be" ? path[0] : host === "youtube.com"
        ? url.searchParams.get("v") ?? (["shorts", "live", "embed"].includes(path[0]) ? path[1] : null)
        : null;
    return typeof id === "string" && /^[\w-]{11}$/.test(id) ? id : null;
}

loadDays(days.find(day => !recordings[day]) ?? days.at(-1));
loadRecording();
matchday.addEventListener("change", () => {
    status.textContent = "";
    loadRecording();
});
youtube.addEventListener("input", () => youtube.setCustomValidity(""));

if (location.hostname !== "127.0.0.1" || location.port !== "8765") {
    save.disabled = true;
    status.textContent = "Start the admin page with Start Admin.cmd in the MFL folder.";
}

form.addEventListener("submit", async event => {
    event.preventDefault();
    const day = Number(matchday.value);
    const record = Object.fromEntries(colours.map(colour => [colour, form.elements[colour].valueAsNumber]));
    if (!youtube.disabled && youtube.value.trim()) {
        const id = videoId(youtube.value.trim());
        if (!id) {
            youtube.setCustomValidity("Enter a YouTube link for a single video.");
            youtube.reportValidity();
            return;
        }
        record.youtube = id;
        if (shareWithPair.checked) record.shareWithPair = true;
    }
    save.disabled = true;
    resetMatchdays.disabled = true;
    matchday.disabled = true;
    status.textContent = "Saving…";
    try {
        const response = await fetch("/api/recordings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ season: season.number, day, record }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "The recording could not be saved.");
        recordings[day] = record;
        season.recordings[day] = record;
        (savedRecordings[season.number] ??= {})[day] = record;
        loadRollover();
        loadDays(day);
        loadRecording();
        status.textContent = `Matchday ${day} saved. Results, standings and videos now use this recording.`;
    } catch (error) {
        status.textContent = error.message;
    } finally {
        save.disabled = false;
        resetMatchdays.disabled = !days.some(day => recordings[day]);
        matchday.disabled = false;
    }
});

const rolloverForm = document.getElementById("rollover-form");
const rolloverProgress = document.getElementById("rollover-progress");
const rolloverStatus = document.getElementById("rollover-status");
const rolloverColour = document.getElementById("rollover-colour");
const canSave = !save.disabled;
const { kit, theme } = rolloverForm.elements;
const kitPreview = document.getElementById("kit-preview");
const themePreview = document.getElementById("theme-preview");

applySeasonTheme(document.documentElement, season.theme, season.palette);
if ([...theme.options].some(option => option.value === season.theme)) theme.value = season.theme;
const customColours = document.getElementById("custom-colours");
const colourFields = { page: "pageColour", primary: "primaryColour", accent: "accentColour" };
for (const [key, name] of Object.entries(colourFields)) {
    const input = rolloverForm.elements[name];
    input.value = season.palette?.[key] ?? defaultPalette[key];
    input.addEventListener("input", previewTheme);
}
function selectedPalette() {
    return Object.fromEntries(Object.entries(colourFields).map(([key, name]) =>
        [key, rolloverForm.elements[name].value]));
}
function previewTheme() {
    customColours.hidden = theme.value !== "custom";
    applySeasonTheme(themePreview, theme.value, selectedPalette());
}
theme.addEventListener("change", previewTheme);
previewTheme();

async function prepareKit(file) {
    if (!file) return "";
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024) {
        throw new Error("Choose a PNG, JPEG or WebP image up to 12 MB.");
    }
    let bitmap;
    try {
        bitmap = await createImageBitmap(file);
    } catch {
        throw new Error("This image could not be opened. Choose another kit image.");
    }
    try {
        const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const encoded = canvas.toDataURL("image/webp", 0.85);
        if (!encoded.startsWith("data:image/webp;base64,")) {
            throw new Error("This browser could not prepare the kit image. Try Chrome or Edge.");
        }
        const data = encoded.split(",")[1];
        if (data.length > 1400000) throw new Error("The kit image is too large. Choose a smaller image.");
        return data;
    } finally {
        bitmap.close();
    }
}

let kitPending = Promise.resolve("");
kit.addEventListener("change", () => {
    kit.setCustomValidity("");
    kitPreview.hidden = true;
    kitPreview.removeAttribute("src");
    const pending = prepareKit(kit.files[0]);
    kitPending = pending;
    pending.then(data => {
        if (kitPending !== pending || !data) return;
        kitPreview.src = `data:image/webp;base64,${data}`;
        kitPreview.hidden = false;
    }, error => {
        if (kitPending !== pending) return;
        kit.setCustomValidity(error.message);
        kit.reportValidity();
    });
});

function loadRollover() {
    const report = seasonReport(season);
    const played = report.days.filter(day => day.played).length;
    rolloverProgress.textContent = report.complete
        ? "Review the final table and set up the replacement club. If clubs are level on all ranking criteria, choose which tied club takes the title or goes down."
        : `Complete all 12 matchdays to finish this season. ${played} of 12 recorded.`;
    rolloverForm.hidden = !report.complete || !canSave;
    if (rolloverForm.hidden) return;

    const { standings } = report;
    const equallyRanked = (a, b) => a.pts === b.pts && a.gf === b.gf && a.ga === b.ga;
    for (const [field, decided, boundary] of [
        ["champion", report.champion, standings[0]],
        ["relegated", report.relegated, standings.at(-1)],
    ]) {
        const select = rolloverForm.elements[field];
        const candidates = decided ? [decided] : standings.filter(team => equallyRanked(team, boundary));
        select.replaceChildren(...candidates.map(team => new Option(team.name, team.id)));
        if (!decided) {
            select.prepend(new Option("Choose a club", "", true, true));
        }
    }
    updateRolloverColour();
}

function updateRolloverColour() {
    const club = clubs[rolloverForm.elements.relegated.value];
    rolloverColour.textContent = club ? `The replacement takes the ${club.colour} slot next season.` : "";
}

rolloverForm.elements.relegated.addEventListener("change", updateRolloverColour);
rolloverForm.addEventListener("submit", async event => {
    event.preventDefault();
    const { champion, relegated, clubName, description } = rolloverForm.elements;
    if (champion.value === relegated.value) {
        rolloverStatus.textContent = "Choose different clubs for champion and relegation.";
        return;
    }
    const standings = seasonReport(season).standings;
    const order = [champion.value, ...standings.map(team => team.id)
        .filter(id => id !== champion.value && id !== relegated.value), relegated.value];
    const button = rolloverForm.querySelector("button");
    button.disabled = true;
    kit.disabled = true;
    rolloverStatus.textContent = "Saving final standings…";
    try {
        const kitData = await kitPending;
        const response = await fetch("/api/rollover", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                season: season.number, order, lineup: season.lineup, recordings, theme: theme.value, palette: theme.value === "custom" ? selectedPalette() : null, kit: kitData,
                replacement: { name: clubName.value.trim(), description: description.value.trim() },
            }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        location.replace("admin.html?started=" + result.season);
    } catch (error) {
        rolloverStatus.textContent = error.message;
        button.disabled = false;
        kit.disabled = false;
    }
});

const startedSeason = new URLSearchParams(location.search).get("started");
if (startedSeason === String(season.number)) {
    status.textContent = `Season ${season.number} is ready. The previous season is in History.`;
}
loadRollover();


resetMatchdays.disabled = !canSave || !days.some(day => recordings[day]);
resetMatchdays.addEventListener("click", async () => {
    if (!window.confirm(`Reset all Season ${season.number} matchdays? This clears their scores and saved YouTube links.`)) return;
    save.disabled = true;
    resetMatchdays.disabled = true;
    rolloverForm.hidden = true;
    status.textContent = "Resetting matchdays…";
    try {
        const response = await fetch("/api/reset-matchdays", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ season: season.number }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "The matchdays could not be reset.");
        location.replace("admin.html?reset=" + season.number);
    } catch (error) {
        status.textContent = error.message;
        save.disabled = false;
        resetMatchdays.disabled = false;
        loadRollover();
    }
});
if (new URLSearchParams(location.search).get("reset") === String(season.number)) {
    status.textContent = "Matchdays reset. You’re ready to record Matchday 1.";
}
