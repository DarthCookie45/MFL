const firstLeg = [
    [["red", "blue"], ["green", "yellow"]],
    [["yellow", "red"], ["blue", "green"]],
    [["green", "red"], ["yellow", "blue"]],
    [["blue", "red"], ["yellow", "green"]],
    [["red", "yellow"], ["green", "blue"]],
    [["red", "green"], ["blue", "yellow"]],
];

function pairedMatchday(day) {
    return day % 2 === 0 ? day - 1 : day + 1;
}

function validVideo(id) {
    return typeof id === "string" && /^[\w-]{11}$/.test(id);
}

function matchdayVideo(recordings, day) {
    const partner = pairedMatchday(day);
    const own = recordings[day];
    const owner = [day, partner].find(number =>
        recordings[number]?.shareWithPair === true && validVideo(recordings[number].youtube));
    if (owner !== undefined) {
        return { id: recordings[owner].youtube, owner, matchdays: [Math.min(day, partner), Math.max(day, partner)] };
    }
    if (validVideo(own?.youtube)) return { id: own.youtube, owner: day, matchdays: [day] };
    return null;
}

function matchdayVideoLabel(matchdays) {
    return matchdays.length === 2 ? `Matchdays ${matchdays.join(" & ")}` : `Matchday ${matchdays[0]}`;
}

function seasonReport(season) {
    const teams = Object.fromEntries(Object.entries(season.lineup).map(([colour, id]) => [
        colour, { ...clubs[id], id, gp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
    ]));
    const compare = (a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf;
    const order = season.tieBreakOrder ?? [];
    const compareOfficial = (a, b) => {
        const aOrder = order.indexOf(a.id);
        const bOrder = order.indexOf(b.id);
        return compare(a, b) || (aOrder < 0 ? order.length : aOrder) - (bOrder < 0 ? order.length : bOrder);
    };
    const sortedTeams = compareTeams => Object.values(teams).sort(compareTeams);
    const recordings = recordingsFor(season);
    const days = [...firstLeg, ...firstLeg.map(day => day.map(([home, away]) => [away, home]))]
        .map((pairings, index) => {
            const number = index + 1;
            const recording = recordings[number];
            const played = Object.keys(teams).every(colour =>
                Number.isInteger(recording?.[colour]) && recording[colour] >= 0 && recording[colour] <= 5);
            const games = pairings.map(([home, away]) => {
                const homeScore = played ? recording[home] : null;
                const awayScore = played ? recording[away] : null;
                if (played) {
                    for (const [team, scored, conceded] of [
                        [teams[home], homeScore, awayScore], [teams[away], awayScore, homeScore],
                    ]) {
                        team.gp++;
                        team.gf += scored;
                        team.ga += conceded;
                        if (scored > conceded) {
                            team.w++;
                            team.pts += 3;
                        } else if (scored === conceded) {
                            team.d++;
                            team.pts++;
                        } else {
                            team.l++;
                        }
                    }
                }
                return { home: teams[home], away: teams[away], homeScore, awayScore };
            });
            const ranked = played ? sortedTeams(compare) : [];
            const positions = Object.fromEntries(ranked.map(team => [
                team.id, ranked.findIndex(other => compare(team, other) === 0) + 1,
            ]));
            const replay = matchdayVideo(recordings, number);
            return { number, played, games, positions, video: replay?.id, videoMatchdays: replay?.matchdays ?? [number] };
        });

    const standings = days.some(day => day.played)
        ? sortedTeams(compareOfficial)
        : sortedTeams((a, b) => a.name.localeCompare(b.name, "en-GB"));
    const complete = days.every(day => day.played);
    function decided(team, neighbour) {
        return compare(team, neighbour) !== 0 || [team, neighbour].every(club => order.includes(club.id));
    }
    return {
        ...season, days, standings, complete,
        champion: season.finalOutcome ? standings.find(team => team.id === season.finalOutcome.champion)
            : complete && decided(standings[0], standings[1]) ? standings[0] : null,
        relegated: season.finalOutcome ? standings.find(team => team.id === season.finalOutcome.relegated)
            : complete && decided(standings[3], standings[2]) ? standings[3] : null,
    };
}

