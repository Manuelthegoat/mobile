// Rules and vocabulary used by both the server and the browser.

export const TAGS = ['streetwear', 'vintage', 'minimal', 'techwear', 'workwear', 'y2k', 'gorpcore', 'prep', 'punk', 'sporty', 'tailored', 'avantgarde'];

export const REASONS = {
  colour: 'Colour', layers: 'Layering', shape: 'Silhouette', detail: 'Details', original: 'Originality',
};

export const SOURCES = { new: 'Bought new', thrifted: 'Thrifted', handmade: 'Made or reworked', handed: 'Hand-me-down' };

export const THEMES = ['Anything goes', 'All black', 'Under 50 total', 'Thrift only', 'Layers', 'Loudest wins', 'One colour'];

export const BRIEFS = [
  ['One colour, head to toe', 'Different shades count. Different colours do not.'],
  ['Something older than you', 'Borrowed, inherited or dug out of a bin.'],
  ['Dress the shoes first', 'Pick the pair, then build everything up from there.'],
  ['The piece you never wear', 'It has had the tag on long enough. Give it a day out.'],
  ['Two patterns, no apology', 'Stripes with checks. Camo with florals. Make it work.'],
  ['Wrong season', 'Sandals with wool, or a puffer over a vest.'],
  ['Borrow from your parents', 'Their wardrobe or their decade.'],
  ['No logos anywhere', 'Let the cut do the talking.'],
  ['Big over small', 'Play with proportion: one oversized piece, one fitted.'],
  ['Dress like your favourite song', 'Name the track in the caption.'],
  ['Three layers minimum', 'All three have to be visible.'],
  ['Fix it, then wear it', 'Patch, crop, dye or stitch something you own.'],
  ['Uniform day', 'The fit you would wear every day for a year.'],
  ['One loud thing', 'Keep the rest silent.'],
];
export const briefFor = day => {
  const i = Math.floor(Date.parse(day + 'T00:00:00Z') / 864e5) % BRIEFS.length;
  return { id: i, title: BRIEFS[i][0], hint: BRIEFS[i][1] };
};

export const POINTS = { fit: 20, brief: 15, vote: 2, win: 50, draw: 25, loss: 15 };
export const PAID_VOTES = 10;
export const VOTE_GOAL = 5;

export const LEVELS = [[0, 'Fresh tag'], [150, 'In rotation'], [350, 'Regular'], [550, 'Headliner'], [800, 'Archive piece']];

// Style Score: four equal pillars of 250. Each line is [label, stat, target, max points].
// Popularity is one line worth 60 of 1000, on purpose.
export const PILLARS = {
  'Showing up': [
    ['Days posted in the last 30', 'days30', 20, 120],
    ['Battles judged in the last 30 days', 'votes30', 60, 70],
    ['Best streak', 'bestStreak', 14, 60],
  ],
  Creativity: [
    ['Different briefs answered', 'briefs', 10, 80],
    ['Votes won on originality', 'originality', 15, 70],
    ['Styles explored', 'styles', 8, 50],
    ['Thrifted, handmade or handed-down pieces', 'reworked', 10, 50],
  ],
  Battling: [
    ['Battles fought', 'fought', 10, 100],
    ['Battles won', 'wins', 10, 100],
    ['Different opponents', 'opponents', 5, 50],
  ],
  Community: [
    ['Fits you commented on', 'commented', 15, 90],
    ['Props received', 'propsIn', 100, 60],
    ['Challenges you answered', 'answered', 5, 50],
    ['Fits you saved for inspiration', 'saved', 20, 50],
  ],
};

export function styleScore(s) {
  const pillars = Object.entries(PILLARS).map(([name, lines]) => {
    const parts = lines.map(([label, key, target, max]) => {
      const have = Math.min(s[key], target);
      return { label, have, target, max, points: Math.round((have / target) * max) };
    });
    return { name, parts, points: parts.reduce((a, p) => a + p.points, 0) };
  });
  const total = pillars.reduce((a, p) => a + p.points, 0);
  const at = LEVELS.findLastIndex(([min]) => total >= min);
  return { total, pillars, level: LEVELS[at][1], next: LEVELS[at + 1] ? { name: LEVELS[at + 1][1], at: LEVELS[at + 1][0] } : null };
}

export const BADGES = [
  ['first-fit', 'First thread', 'Post your first fit', 'fits', 1],
  ['streak-3', 'Hat trick', 'Keep a 3-day streak', 'bestStreak', 3],
  ['streak-7', 'Seven-day rotation', 'Keep a 7-day streak', 'bestStreak', 7],
  ['streak-30', 'No repeats', 'Keep a 30-day streak', 'bestStreak', 30],
  ['brief-5', 'On brief', 'Answer 5 different briefs', 'briefs', 5],
  ['votes-25', 'Ringside judge', 'Judge 25 battles', 'votes', 25],
  ['win-1', 'First belt', 'Win a battle', 'wins', 1],
  ['win-5', 'Main event', 'Win 5 battles', 'wins', 5],
  ['sweep', 'Clean sweep', 'Win every vote in a battle with 5 or more', 'sweeps', 1],
  ['ring', 'Walk-in', 'Take on an open battle', 'walkins', 1],
  ['thrift-5', 'Bin diver', 'Log 5 thrifted pieces', 'thrifted', 5],
  ['made-1', 'Own label', 'Wear something you made or reworked', 'handmade', 1],
  ['styles-6', 'Shapeshifter', 'Post in 6 different styles', 'styles', 6],
  ['comments-10', 'Hype crew', 'Comment on 10 fits', 'commented', 10],
  ['irl-1', 'Caught on camera', 'Get featured at a Fitcheck IRL event', 'featured', 1],
  ['irl-win', 'Best dressed', 'Win an award at an event', 'honours', 1],
  ['stamps-3', 'On the list', 'Check in at 3 events', 'stamps', 3],
  ['fotd', 'Front page', 'Be Fit of the Day', 'fotd', 1],
];

// Event awards. They judge clothes, never bodies or faces. "editorial" is chosen by the team, not by votes.
export const AWARDS = {
  overall: 'Best dressed', creative: 'Most creative', menswear: 'Best menswear', womenswear: 'Best womenswear',
  sneakers: 'Best sneakers', accessories: 'Best accessories', designer: 'Best designer look', editorial: 'Fitcheck pick',
};
