// Help guide: how to play, with screenshots (help/*.jpg, made by tools/make-help-shots.mjs) and tips.
import { esc } from '../components.js';

const shot = (file, alt) => `<figure class="help-shot"><img src="help/${file}.jpg" alt="${esc(alt)}" loading="lazy" decoding="async" width="390" height="760"><figcaption>${esc(alt)}</figcaption></figure>`;

const SECTIONS = [
  {
    id: 'start', short: 'Start', title: 'Getting started', shots: [['start', 'Create a team or take over an existing one'], ['sponsors', 'Sign a sponsor for each partner slot: long, steady or high-stakes deals'], ['home', 'Home: your next race and what needs attention']],
    body: `<p>You are the team principal. You don't drive: you choose how the weekend is run, what the factory builds, who drives and how the money is spent. The season is 24 rounds, with some sprint weekends.</p>`,
    tips: [
      'Start with a <b>new team</b> to learn the game with low expectations. A top team\'s board expects wins from day one.',
      'Next you sign three <b>sponsors</b>. Long-term deals pay less with easy targets; high-stakes deals pay the most for one season and set a target above your car\'s level. A missed target upsets the sponsor.',
      '<b>Home</b> lists everything waiting for you: the next race, decisions, contract news and board mood. Check it between rounds.',
      'The game saves itself after every action. It works offline once it is on your home screen.',
    ],
  },
  {
    id: 'weekend', short: 'Weekend', title: 'Race weekend', shots: [['practice', 'Practice: pick a programme for each session'], ['learned', 'What we learned: your pace, the weak spot, what to run next'], ['qplan', 'Qualifying plan: trim, Q1 tyre, runs and approach per driver'], ['quali-live', 'Live qualifying: the red zone gets knocked out'], ['quali', 'Qualifying result, explained'], ['briefing', 'Race briefing: choose a strategy for each car']],
    body: `<p>A weekend runs <b>Practice → Qualifying → Briefing → Race</b>. Sprint weekends add a short sprint race on Saturday.</p>
      <p>After each practice session, <b>What we learned</b> sums up where you stand and suggests a programme for the next session. Qualifying plays out live: Q1 and Q2 each knock out the slowest five, and the top ten fight for pole in Q3. Afterwards a summary explains your result and what it means for the race.</p>`,
    tips: [
      '<b>Set-up work</b> makes the car faster all weekend. <b>Race simulation</b> shows true race pace. <b>Tyre comparison</b> sharpens strategy forecasts. <b>Qualifying simulation</b> helps one-lap pace.',
      'Early in a season, or at a new circuit, set-up work in FP1 is rarely wrong. Use FP2 for long runs. The suggested programme follows the same logic.',
      'Ignore the practice timesheet order: teams run different fuel loads. The <b>Expected competitiveness</b> table is the better guide.',
      '<b>Qualifying plan:</b> each driver has 6 new Soft sets (3 on sprint weekends) for qualifying and the race. Every qualifying run on Softs uses one. Mediums in Q1 or one late run per segment save sets for the race, but risk an early exit. Qualifying trim is faster over a lap but wears tyres in the race; race trim is the opposite. All-out is faster with more mistakes.',
      'Under a <b>safety car</b> each driver card shows what a stop costs and where you would rejoin. Weather calls from the pit wall include the driver\'s feel for the track and how fast the stop pays back.',
      'In live qualifying, rows in the <b>red zone</b> would be knocked out if the session ended now. Press <b>Result only</b> to skip straight to the grid.',
      'At the briefing each strategy shows its risk and estimated race time. "Fastest on paper" is not always best: with rain about, or starting in traffic, a lower-risk plan can win.',
      'In a hurry? <b>Simulate rest of weekend</b> hands the rest of it to your engineers.',
    ],
  },
  {
    id: 'race', short: 'Live race', title: 'Running the race', shots: [['live', 'Live race: track map and timing'], ['live-controls', 'Driver controls: pace, pit plan, tyres, Box']],
    body: `<p>The race plays out live and fits one phone screen. The <b>bar at the top</b> has the lap count and one strip of controls: pause (❚❚), 1× to 10× (5× is the default), <b>Next</b> to fast-forward to the next thing that matters, and <b>End</b> to simulate to the finish. Under it is the latest race message (tap it to see them all) and the weather. Your two <b>driver cards</b> come next. Each shows the tyres: compound, laps on the set, a bar of the life left (green, then amber below 25%, red when they are past their best) and roughly how many more laps they will last at the current pace. Under a safety car the pace buttons give way to a box-now helper. Then comes one panel that switches between <b>Track</b>, <b>Timing</b>, <b>Radio</b> (all messages) and <b>Orders</b> (team orders). The <b>Track</b> tab shows a small map beside the <b>race feed</b>: the latest events in full, newest at the top, under the race leader and their gap to second. On the map the leader has a gold ring and a <b>P1</b> label.</p>
      <p>Each <b>driver card</b> says in plain words how far you are from the cars ahead and behind, whether the gap is closing, how much tyre life is used, and when the next stop is planned.</p>`,
    tips: [
      '<b>Pace modes:</b> Push is faster but wears the tyres, Normal is race pace, Save tyres stretches a stint, Auto lets the engineer decide.',
      'Use <b>−1 / +1</b> to move the planned stop. Pick a compound and press <b>Box</b> to pit at the end of the lap.',
      'A <b>safety car</b> makes a stop much cheaper. If your stop is within a few laps, boxing under the safety car usually pays.',
      'When rain arrives, the first cars onto intermediates gain or lose the most. Watch the lap times of the cars that pitted early.',
      '<b>Team orders</b> (Hold or Swap) protect a result but hurt the driver who is told to wait.',
      'Turn on <b>Pause on key moments</b> (at the briefing, or Career → Saves) to stop the race for safety cars, engineer calls and incidents involving your cars.',
    ],
  },
  {
    id: 'replay', short: 'Replay', title: 'After the race and Strategy Replay', shots: [['results', 'Results, points and what changed'], ['replay', 'Strategy Replay: was it the call or was it luck?']],
    body: `<p>After the race you get results, points and the team's reaction. <b>Strategy Replay</b> re-runs the race with a different strategy and with different luck, so you can tell a bad call from bad luck.</p>`,
    tips: [
      'If the luck spread is larger than the gap between strategies, the call didn\'t decide the result. Don\'t change a sound approach because of one race.',
      'Replay is free and doesn\'t change your career. Use it to learn each circuit.',
    ],
  },
  {
    id: 'factory', short: 'Factory', title: 'Factory and development', shots: [['factory', 'Factory: car ratings, cost cap and facilities'], ['factory-project', 'Starting a development project']],
    body: `<p>Start projects to improve aero, power unit, chassis or reliability. Each project costs money and wind-tunnel time and takes some races to deliver. Results can come in better or worse than the estimate.</p>`,
    tips: [
      'Home shows <b>this track vs our car</b>: how much of the lap is fast corners, slow corners, straights and braking, our rank of 10 in each, and time gained or lost per lap. Tap the button under it to open the Factory area that fixes the weakest one.',
      'Parts are <b>not on the car</b> until a project finishes: each card says which race it is ready for. When parts arrive, Home shows <b>New parts fitted</b> with what you actually got, and the car ratings show a green <b>new</b> marker until the next race.',
      'Spending is limited by the <b>cost cap</b>. Going over is fined at twice the overspend and costs aero testing next year.',
      'Small projects deliver steadily. Big ones are riskier but can change your season.',
      'Better <b>facilities</b> make every later project deliver more, and a bigger factory runs more projects at once. Build them early: the payoff takes years.',
      'When a <b>regulation change</b> is announced, only part of your car\'s advantage carries over. Late in the season, money spent on <b>research</b> for the new rules usually beats a small upgrade.',
    ],
  },
  {
    id: 'team', short: 'Team', title: 'Drivers, staff and money', shots: [['team', 'Team: drivers, contracts and morale'], ['money', 'Money: income, costs and cash']],
    body: `<p>The <b>Team</b> tab covers drivers, staff, money and partners. Driver morale affects performance. Sponsors pay more when you meet their targets.</p>`,
    tips: [
      'Sign drivers in the off-season, before a rival does. Young drivers improve towards their potential and peak at around 28 to 31. After that they decline.',
      'Strong <b>staff</b> (Technical Director, Chief Designer, Head of Race Engineering, Sporting Director) cost less than a top driver and help every race.',
      'Keep a cash reserve. Running out of money limits development and annoys the board.',
      'Pick sponsors whose targets you can meet. A missed target costs you at renewal.',
    ],
  },
  {
    id: 'breaking', short: 'Decisions', title: 'Breaking Point decisions', shots: [['dilemma', 'A Breaking Point decision on Home']],
    body: `<p>Now and then a hard decision lands on Home: a sponsor's request, an unhappy driver, a grey area in the rules. Each option shows what it does.</p>`,
    tips: [
      'If you don\'t decide by the end of the next race, the last option applies.',
      'Grey-area options can be audited later. The gain is real, and so is the risk.',
    ],
  },
  {
    id: 'career', short: 'Career', title: 'Board, off-season and career', shots: [['board', 'Board confidence'], ['offseason', 'Off-season review'], ['market', 'Driver market'], ['history', 'History: your career as principal']],
    body: `<p>The <b>board</b> judges you against what your team can be expected to do. If confidence drops too low at the end of a season, you're fired. Win more than expected and other teams make <b>job offers</b>.</p>`,
    tips: [
      'Board confidence is measured against expectations, not points. Fifth in a midfield car can please the board more than a title fight in a top car.',
      'In the off-season: renew or replace drivers, pick sponsors and plan facilities, then start the next season from Home.',
      'Taking a job at a bigger team raises expectations. Your <b>legacy</b> score in History follows you between teams.',
      'The game saves automatically after every action. The <b>menu button</b> (☰, top right) has <b>Save now</b> and <b>Save and exit to main menu</b>. Opening it during a race pauses the race, and an unfinished race resumes from the same lap next time.',
      'There are <b>three career slots</b>. The main page lists them: continue a career, start a new one in an empty slot, or delete one. <b>Career → Saves</b> also has <b>Export</b>, to keep a backup file or move a career to another device.',
    ],
  },
];

const GENERAL_TIPS = [
  'The light/dark button at the top switches the theme. Career → Saves also has an <b>Auto</b> option that follows your phone.',
  'On iPhone, use Share → <b>Add to Home Screen</b> to install it. It then runs full-screen and offline.',
  'After an update, close and reopen the app to load the new version.',
];

export function render() {
  return `<div class="stack help">
    <div class="row between" style="align-items:flex-end">
      <div><div class="eyebrow">Help</div><h1>How to play</h1></div>
      <a class="btn small ghost" href="#/home">Close</a>
    </div>
    <nav class="help-toc" aria-label="Help topics">${SECTIONS.map((s) => `<button class="chip hc-${s.id}" data-act="jump" data-arg="${s.id}">${esc(s.short)}</button>`).join('')}<button class="chip" data-act="jump" data-arg="tips">Tips</button></nav>
    ${SECTIONS.map((s) => `<section class="section help-sec" id="help-${s.id}">
      <h2>${esc(s.title)}</h2>
      ${s.body}
      <div class="help-shots">${s.shots.map(([f, a]) => shot(f, a)).join('')}</div>
      <h3>Tips</h3>
      <ul class="help-tips">${s.tips.map((t) => `<li>${t}</li>`).join('')}</ul>
    </section>`).join('')}
    <section class="section help-sec" id="help-tips"><h2>Quick tips</h2><ul class="help-tips">${GENERAL_TIPS.map((t) => `<li>${t}</li>`).join('')}</ul></section>
  </div>`;
}

export const actions = {
  jump: (el) => {
    document.getElementById(`help-${el.dataset.arg}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return false;
  },
};
