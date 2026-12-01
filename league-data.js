const clubs = {
    barriers: { name: "Blue Barriers", colour: "blue", kit: "blue-barriers.webp", description: "Built on solid defence, the Blue Barriers block attacks and strike when the opportunity comes." },
    reflectors: { name: "Red Reflectors", colour: "red", kit: "red-reflectors.webp", description: "Quick to react, the Red Reflectors turn pressure into opportunity." },
    galarians: { name: "Green Galarians", colour: "green", kit: "green-galarians.webp", description: "Adaptable and determined, the Green Galarians look to outmanoeuvre opponents with clever play." },
    yogas: { name: "Yellow Yogas", colour: "yellow", kit: "yellow-yogas.webp", description: "The Yellow Yogas combine patience with perfectly timed attacks." },
};

// Use the local admin to record matchdays and start future seasons.
// A new theme uses a matching :root[data-theme="..."] palette in style.css.
const seasons = [{
    number: 1,
    theme: "classic",
    lineup: { blue: "barriers", red: "reflectors", green: "galarians", yellow: "yogas" },
    recordings: {},
    // If clubs finish level on points, goal difference and goals scored,
    // record the official tie-break order here before closing the season.
    tieBreakOrder: [],
}];

const channels = {
    youtube: "https://www.youtube.com/channel/UCU9lisrh62PoLyT5q2QKeVw",
    tiktok: "https://www.tiktok.com/@savegameandquit",
};


function recordingsFor(season) {
    return { ...season.recordings, ...savedRecordings[season.number] };
}

for (const [number, rollover] of Object.entries(savedRecordings.rollovers ?? {})) {
    const completed = seasons.find(season => season.number === Number(number));
    if (!completed) continue;
    completed.tieBreakOrder = rollover.order;
    completed.finalOutcome = rollover;
    const { colour, name, description, kit } = rollover.replacement;
    const id = `club-season-${completed.number + 1}`;
    clubs[id] = { colour, name, description, kit };
    seasons.push({
        number: completed.number + 1,
        theme: rollover.theme ?? completed.theme,
        palette: rollover.theme ? rollover.palette : completed.palette,
        lineup: { ...completed.lineup, [colour]: id },
        recordings: {},
    });
}
