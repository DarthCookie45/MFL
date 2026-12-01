const reports = [...seasons].sort((a, b) => a.number - b.number).map(seasonReport);
const current = reports.at(-1);
const completedDays = current.days.filter(day => day.played);
const nextDay = current.days.find(day => !day.played);
applySeasonTheme(document.documentElement, current.theme, current.palette);

function render(id, html) {
    const target = document.getElementById(id);
    if (target) target.innerHTML = html;
}

function escapeHtml(value) {
    return value.replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[character]);
}

function nameOf(team, linked = true) {
    return linked
        ? `<a class="club club-link ${team.colour}" href="teams.html?club=${encodeURIComponent(team.id)}">${escapeHtml(team.name)}</a>`
        : `<span class="club ${team.colour}">${escapeHtml(team.name)}</span>`;
}

function careerStats(team) {
    const totals = { gp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    let unbeaten = 0;
    let longestUnbeaten = 0;
    let cleanSheets = 0;
    let fiveGoalGames = 0;
    let biggestWin = null;
    for (const report of reports) {
        const entry = report.standings.find(club => club.id === team.id);
        if (!entry) continue;
        for (const key of Object.keys(totals)) totals[key] += entry[key];

        for (const day of report.days) {
            if (!day.played) continue;
            const game = day.games.find(match => match.home.id === team.id || match.away.id === team.id);
            const atHome = game.home.id === team.id;
            const scored = atHome ? game.homeScore : game.awayScore;
            const conceded = atHome ? game.awayScore : game.homeScore;
            const margin = scored - conceded;
            unbeaten = margin < 0 ? 0 : unbeaten + 1;
            longestUnbeaten = Math.max(longestUnbeaten, unbeaten);
            if (conceded === 0) cleanSheets++;
            if (scored === 5) fiveGoalGames++;
            const video = validVideo(day.video) ? day.video : null;
            if (margin > 0 && (
                !biggestWin || margin > biggestWin.margin ||
                (margin === biggestWin.margin && video && !biggestWin.video)
            )) {
                biggestWin = {
                    margin, scored, conceded, video, opponent: atHome ? game.away : game.home,
                    season: report.number, matchday: day.number,
                };
            }
        }
    }
    const outcomes = [["Wins", "w"], ["Draws", "d"], ["Losses", "l"]].map(([label, key]) => ({
        label, key, count: totals[key], share: totals.gp ? totals[key] / totals.gp : 0,
    }));
    const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 });
    const matchLabel = biggestWin ? `Season ${biggestWin.season} · Matchday ${biggestWin.matchday}` : "";
    return `<section class="career-stats">
        <h3>All-time record</h3>
        <dl class="team-stats">
            <div><dt>Played</dt><dd>${totals.gp}</dd></div>
            <div><dt>Goals for</dt><dd>${totals.gf}</dd></div>
            <div><dt>Goals against</dt><dd>${totals.ga}</dd></div>
            <div><dt>Longest unbeaten streak</dt><dd>${longestUnbeaten} ${longestUnbeaten === 1 ? "match" : "matches"}</dd></div>
            <div><dt>Clean sheets</dt><dd>${cleanSheets}</dd></div>
            <div><dt>Five-goal games</dt><dd>${fiveGoalGames}</dd></div>
            <div class="biggest-win"><dt>Biggest win</dt><dd>${biggestWin
                ? `${biggestWin.scored}–${biggestWin.conceded} vs ${nameOf(biggestWin.opponent)}
                    <span class="record-matchday">${matchLabel}</span>
                    ${recordingLink(biggestWin.video, matchLabel)}`
                : "–"}</dd></div>
        </dl>
        <div class="record-bar" aria-hidden="true">${outcomes.filter(item => item.count).map(item =>
            `<span class="record-${item.key}" style="flex-grow:${item.count}"></span>`).join("")}</div>
        <ul class="record-legend">${outcomes.map(item =>
            `<li><span class="record-${item.key}"></span>${item.label} <strong>${totals.gp ? percent.format(item.share) : "–"}</strong></li>`).join("")}</ul>
    </section>`;
}

function matchRows(day) {
    return day.games.map(game => `
        <div class="match">
            <span class="home">${nameOf(game.home)}</span>
            <strong class="score">${day.played ? `${game.homeScore}–${game.awayScore}` : "vs"}</strong>
            <span>${nameOf(game.away)}</span>
        </div>`).join("");
}

function standingsTable(report, full = false) {
    const headers = full ? ["Pos", "Team", "GP", "W", "D", "L", "GF", "GA", "GD", "Pts"] : ["Pos", "Team", "GP", "Pts"];
    const rows = report.standings.map((team, index) => {
        const gd = team.gf - team.ga;
        const rankClass = team.gp && index === 0 ? "leader" : team.gp && index === 3 ? "relegation" : "";
        const stats = full ? [team.w, team.d, team.l, team.gf, team.ga, gd > 0 ? `+${gd}` : gd] : [];
        return `<tr class="${rankClass}"><td>${team.gp ? index + 1 : "–"}</td><th scope="row">${nameOf(team)}</th><td>${team.gp}</td>
            ${stats.map(stat => `<td>${stat}</td>`).join("")}<td><strong>${team.pts}</strong></td></tr>`;
    }).join("");
    return `<div class="table-scroll ${full ? "full-table" : ""}" tabindex="0" role="region" aria-label="Season ${report.number} standings">
        <table><thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function dayCard(day) {
    return `<article class="panel day-card" id="matchday-${day.number}">
        <div class="card-heading"><h2>Matchday ${day.number}</h2><span class="status ${day.played ? "played" : ""}">${day.played ? "Full time" : "Upcoming"}</span></div>
        <div class="sides"><span>Home</span><span>Away</span></div>
        ${matchRows(day)}${recordingLink(day.video, `Season ${current.number} · ${matchdayVideoLabel(day.videoMatchdays)}`, "Watch the recording")}
    </article>`;
}

function recordingLink(id, label, content = "Watch recording", className = "record-video") {
    if (!validVideo(id)) return "";
    return `<a class="${className}" href="https://www.youtube.com/watch?v=${id}"
        data-record-video="${id}" data-match-label="${label}" aria-haspopup="dialog">${content}</a>`;
}

function player(id, title) {
    return `<iframe class="video" src="https://www.youtube-nocookie.com/embed/${id}" title="${title}" loading="lazy" allowfullscreen></iframe>`;
}

function channelLink(url, host, label, { asButton = true, icon = "" } = {}) {
    try {
        const parsed = new URL(url);
        if (parsed.protocol === "https:" && [host, `www.${host}`].includes(parsed.hostname)) {
            const link = document.createElement("a");
            link.href = parsed.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = label;
            if (asButton) link.className = "button";
            if (icon) link.insertAdjacentHTML("afterbegin", icon);
            return link.outerHTML;
        }
    } catch {
        // The channel has not been configured yet.
    }
    return asButton ? '<span class="status">Channel coming soon</span>' : "";
}

const latest = completedDays.at(-1);
const videos = reports.flatMap(report => report.days.filter(day => validVideo(day.video) && day.number === day.videoMatchdays[0])
    .map(day => ({ ...day, season: report.number }))).reverse();

document.querySelectorAll("[data-season]").forEach(element => {
    element.textContent = `Season ${current.number}`;
});
document.querySelectorAll("[data-progress]").forEach(element => {
    element.textContent = `${completedDays.length} of ${current.days.length} matchdays played`;
});

render("home-table", standingsTable(current));
render("full-table", standingsTable(current, true));
render("latest-results", latest ? `<p class="kicker">Matchday ${latest.number} · Full time</p>${matchRows(latest)}` : "<p>No results yet.</p>");
render("next-fixtures", nextDay ? `<p class="kicker">Matchday ${nextDay.number}</p>${matchRows(nextDay)}` : "<p>All matchdays are complete.</p>");
if (nextDay) document.getElementById("next-link")?.setAttribute("href", `results.html#matchday-${nextDay.number}`);
if (latest) document.getElementById("latest-link")?.setAttribute("href", `results.html#matchday-${latest.number}`);
const daySelector = document.getElementById("day-nav");
if (daySelector) {
    const fallbackDay = nextDay ?? current.days.at(-1);
    render("day-nav", current.days.map(day => `<button type="button" data-day="${day.number}" class="${day.played ? "played" : ""}"
        aria-label="Matchday ${day.number}${day.played ? ", full time" : day === nextDay ? ", next fixture" : ""}"
        aria-controls="fixtures">${day.number}</button>`).join(""));

    function showMatchday() {
        const number = Number(location.hash.match(/^#matchday-(\d+)$/)?.[1]);
        const day = current.days.find(item => item.number === number) ?? fallbackDay;
        daySelector.querySelectorAll("button").forEach(button => {
            button.setAttribute("aria-pressed", String(Number(button.dataset.day) === day.number));
        });
        render("fixtures", dayCard(day));
    }
    daySelector.addEventListener("click", event => {
        const button = event.target.closest("button[data-day]");
        if (!button) return;
        history.replaceState(null, "", `#matchday-${button.dataset.day}`);
        showMatchday();
    });
    window.addEventListener("hashchange", showMatchday);
    showMatchday();
}

function positionChart(title, entries, labels, unit, empty) {
    const first = labels[0] ?? 0;
    const span = (labels.at(-1) ?? 0) - first;
    const x = number => span ? 35 + (number - first) * 275 / span : 172;
    const y = position => 27 + (position - 1) * 31;
    const points = entries.map(({ number, position }) => `${x(number)},${y(position)}`).join(" ");
    const grid = [1, 2, 3, 4].map(position => `
        <line x1="35" x2="310" y1="${y(position)}" y2="${y(position)}" class="grid-line"/>
        <text x="18" y="${y(position) + 4}" text-anchor="middle">${position}</text>`).join("");
    const ticks = labels.map(number => `<text x="${x(number)}" y="145" text-anchor="middle">${number}</text>`).join("");
    const dots = entries.map(({ number, position }) =>
        `<circle cx="${x(number)}" cy="${y(position)}" r="4"/>`).join("");
    return `<section class="position-chart">
        <h3>${title}</h3>
        <svg viewBox="0 0 330 153" aria-hidden="true">
            ${grid}${ticks}${entries.length ? `<polyline points="${points}"/>${dots}` : ""}</svg>
        <p class="chart-axis">${unit}</p>
        ${entries.length ? `<details><summary>Position data</summary><ul>${entries.map(({ number, position }) =>
                `<li>${unit} ${number}, position ${position}</li>`).join("")}</ul></details>`
            : `<p class="chart-empty">${empty}</p>`}
    </section>`;
}

const teamPicker = document.getElementById("team-picker");
if (teamPicker) {
    const lineup = [...current.standings].sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
    const requestedClub = new URLSearchParams(location.search).get("club");
    const archivedClub = [...reports].reverse().flatMap(report => report.standings)
        .find(team => team.id === requestedClub && !lineup.some(active => active.id === team.id));
    const choices = archivedClub
        ? [...lineup, archivedClub].sort((a, b) => a.name.localeCompare(b.name, "en-GB"))
        : lineup;
    render("team-picker", choices.map(team => `<button type="button" class="team-choice ${team.colour}" data-club="${team.id}"
        aria-controls="team-panel"><span class="team-swatch" aria-hidden="true"></span>${nameOf(team, false)}</button>`).join(""));

    function showTeam(team) {
        teamPicker.querySelectorAll("button").forEach(button => {
            button.setAttribute("aria-pressed", String(button.dataset.club === team.id));
        });
        const kitFile = team.kit && (team.kit.endsWith(".webp") ? team.kit : `${team.kit}-full.webp`);
        const position = current.standings.indexOf(team) + 1;
        const seasonEntries = (position ? completedDays : []).map(day => ({ number: day.number, position: day.positions[team.id] }));
        const pastEntries = reports.filter(report => report !== current && report.complete)
            .flatMap(report => {
                const index = report.standings.findIndex(club => club.id === team.id);
                return index < 0 ? [] : [{ number: report.number, position: index + 1 }];
            });
        const pastLabels = pastEntries.map(entry => entry.number);
        const pastTicks = pastLabels.length <= 8 ? pastLabels : pastLabels.filter((_, index) =>
            index % Math.ceil(pastLabels.length / 7) === 0 || index === pastLabels.length - 1);

        render("team-panel", `<article class="panel team-card ${team.colour}">
            <div class="team-profile">
                ${kitFile ? `<img src="kits/${kitFile}" alt="${escapeHtml(team.name)} shirt, shorts and socks" width="540" height="543">` : ""}
                <div class="team-body"><h2>${nameOf(team, false)}</h2><p>${escapeHtml(team.description)}</p>
                    <dl class="team-stats">
                        <div><dt>Position</dt><dd>${position && team.gp ? position : "–"}</dd></div>
                        <div><dt>Points</dt><dd>${position ? team.pts : "–"}</dd></div>
                        <div><dt>Seasons</dt><dd>${reports.filter(report => report.standings.some(club => club.id === team.id)).length}</dd></div>
                        <div><dt>Titles</dt><dd>${reports.filter(report => report.champion?.id === team.id).length}</dd></div>
                    </dl>
                </div>
            </div>
            ${careerStats(team)}
            <div class="team-charts">
                ${positionChart("This season’s positions", seasonEntries, current.days.map(day => day.number), "Matchday", "Positions appear after the first result.")}
                ${positionChart("Past season finishes", pastEntries, pastTicks, "Season", "No previous seasons finished with this club.")}
            </div>
        </article>`);
    }
    teamPicker.addEventListener("click", event => {
        const button = event.target.closest("button[data-club]");
        if (!button) return;
        history.replaceState(null, "", `?club=${encodeURIComponent(button.dataset.club)}`);
        showTeam(choices.find(team => team.id === button.dataset.club));
    });
    showTeam(choices.find(team => team.id === requestedClub) ?? lineup[0]);
}

const recordingPanel = document.getElementById("fixtures")
    ?? document.getElementById("team-panel")
    ?? document.getElementById("video-list");
if (recordingPanel && typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.showModal === "function") {
    const title = recordingPanel.id === "team-panel" ? "Biggest win replay" : "Matchday replay";
    recordingPanel.insertAdjacentHTML("afterend", `
        <dialog id="record-dialog" class="record-dialog" aria-labelledby="record-video-title" aria-describedby="record-video-caption">
            <div class="record-dialog-heading">
                <div>
                    <h2 id="record-video-title">${title}</h2>
                    <p id="record-video-caption"></p>
                </div>
                <form method="dialog"><button class="button" autofocus>Close</button></form>
            </div>
            <div class="record-dialog-body">
                <div id="record-video-player"></div>
                <p><a id="record-youtube-link" href="https://www.youtube.com/">Watch on YouTube</a></p>
            </div>
        </dialog>`);
    const recordDialog = document.getElementById("record-dialog");
    const videoPage = document.getElementById("record-youtube-link");
    recordingPanel.addEventListener("click", event => {
        const link = event.target.closest("[data-record-video]");
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const { recordVideo, matchLabel } = link.dataset;
        if (!validVideo(recordVideo)) return;

        event.preventDefault();
        document.getElementById("record-video-caption").textContent = matchLabel;
        videoPage.href = link.href;
        render("record-video-player", player(recordVideo, `${title}, ${matchLabel}`));
        recordDialog.showModal();
    });
    recordDialog.addEventListener("close", () => render("record-video-player", ""));
}

const relegations = reports.filter(report => report.relegated).reverse();
render("past-teams", relegations.length ? relegations.map(report => `<details><summary>${nameOf(report.relegated, false)} · Season ${report.number}</summary>
    <p>${escapeHtml(report.relegated.description)}</p><p>${nameOf(report.relegated)}</p></details>`).join("") : "<p>The first relegated club will appear here after the season is decided.</p>");

render("history", reports.map(report => `
    <article class="panel archive">
        <div class="card-heading"><h2>Season ${report.number}</h2><span class="status">${report.complete ? "Complete" : "In progress"}</span></div>
        <dl class="archive-outcomes">
            <div><dt>Champion</dt><dd>${report.champion ? nameOf(report.champion) : report.complete ? "Awaiting tie-break" : "To be decided"}</dd></div>
            <div><dt>Relegated</dt><dd>${report.relegated ? nameOf(report.relegated) : report.complete ? "Awaiting tie-break" : "To be decided"}</dd></div>
        </dl>
        ${report.complete ? `<details><summary>Final standings</summary>${standingsTable(report, true)}</details>` : '<a href="table.html">View current standings</a>'}
    </article>`).join(""));

const youtubeIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="currentColor" fill-rule="evenodd" d="M2 8a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4zm8 0v8l6-4z"/>
</svg>`;
const tiktokIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M14 2h3.3a5 5 0 0 0 4.7 4.7V10a8.1 8.1 0 0 1-4.7-1.5v7.1A6.4 6.4 0 1 1 11 9.2v3.4a3.1 3.1 0 1 0 3 3z"/>
</svg>`;

render("youtube-channel", channelLink(channels.youtube, "youtube.com", "Open YouTube channel", { icon: youtubeIcon }));
render("tiktok-channel", channelLink(channels.tiktok, "tiktok.com", "Open TikTok profile", { icon: tiktokIcon }));
const footerSocials = document.getElementById("footer-socials");
if (footerSocials) {
    footerSocials.innerHTML = [
        channelLink(channels.youtube, "youtube.com", "YouTube", { asButton: false, icon: youtubeIcon }),
        channelLink(channels.tiktok, "tiktok.com", "TikTok", { asButton: false, icon: tiktokIcon }),
    ].join("");
    footerSocials.hidden = !footerSocials.innerHTML;
}
if (videos.length) {
    const featured = videos[0];
    render("hero-media", player(featured.video, `Season ${featured.season}, ${matchdayVideoLabel(featured.videoMatchdays)}`));
    render("video-list", videos.map(day => recordingLink(
        day.video,
        `Season ${day.season} · ${matchdayVideoLabel(day.videoMatchdays)}`,
        `<div><p class="kicker">Season ${day.season}</p><h3>${matchdayVideoLabel(day.videoMatchdays)}</h3></div>
         <span class="video-card-play">Play</span>`,
        "panel video-card",
    )).join(""));
}
