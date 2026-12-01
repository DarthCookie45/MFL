const defaultPalette = { page: "#fff8fb", primary: "#f8b7d2", accent: "#26388b" };

function colourChannels(hex) {
    return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));
}

function mixColour(first, second, amount) {
    const target = colourChannels(second);
    const mixed = colourChannels(first).map((channel, index) =>
        Math.round(channel * (1 - amount) + target[index] * amount));
    return "#" + mixed.map(channel => channel.toString(16).padStart(2, "0")).join("");
}

function luminance(hex) {
    const [red, green, blue] = colourChannels(hex).map(channel => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function darkAccent(hex) {
    let colour = hex;
    while (luminance(colour) > 0.105) colour = mixColour(colour, "#000000", 0.12);
    return colour;
}

function applySeasonTheme(element, theme, palette) {
    element.dataset.theme = theme;
    const names = ["--paper", "--pink", "--line", "--pink-light", "--blue", "--blue-light", "--rose", "--hero-ink"];
    names.forEach(name => element.style.removeProperty(name));
    if (theme !== "custom" || !palette || !["page", "primary", "accent"].every(
        key => typeof palette[key] === "string" && /^#[0-9a-f]{6}$/i.test(palette[key])
    )) return;

    const colours = [
        mixColour(palette.page, "#ffffff", 0.9),
        palette.primary,
        mixColour(palette.page, "#ffffff", 0.72),
        mixColour(palette.primary, "#ffffff", 0.88),
        darkAccent(palette.accent),
        mixColour(palette.accent, "#ffffff", 0.89),
        darkAccent(palette.primary),
        luminance(palette.primary) > 0.179 ? "#000000" : "#ffffff",
    ];
    names.forEach((name, index) => element.style.setProperty(name, colours[index]));
}
