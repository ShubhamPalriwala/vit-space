// Things to *do* on campus: an FFCS timetable with "make it to class" missions and VIT's 75% attendance rule,
// food counters with menus and a food passport, hostel check-in streaks and hostel in-time, and achievements.
// Pure DOM/2D — adds no draw calls to the 3D scene. State persists in localStorage under `vit.gp`.
import { pointInPoly, distToPolyline, rng, hashStr } from './world/geo.js';

const KEY = 'vit.gp';
const IN_TIME = 21.5; // hostel in-time, 9:30 pm
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const istDate = () => new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60000);
const dayKey = (d = istDate()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

// ---------------------------------------------------------------- FFCS slot grid
// Theory: five 50-minute periods each half-day. Morning slots end in 1, afternoon in 2.
const GRID = [
  ['A', 'F', 'D', 'TB', 'TG'],
  ['B', 'G', 'E', 'TC', 'TAA'],
  ['C', 'A', 'F', 'TD', 'TBB'],
  ['D', 'B', 'G', 'TE', 'TCC'],
  ['E', 'C', 'TA', 'TF', 'TDD'],
];
const TH_START = [[8, 9, 10, 11, 12], [14, 15, 16, 17, 18]];
// Labs: three 100-minute pairs each half-day (L1+L2 … L29+L30 mornings, L31+L32 … L59+L60 afternoons).
const LAB_START = [[8, 9 + 50 / 60, 11 + 40 / 60], [14, 15 + 50 / 60, 17 + 40 / 60]];

// ---------------------------------------------------------------- course catalogue (codes styled on VIT's)
const c = (code, title, ltpc) => { const [L, T, P, C] = ltpc.split(' ').map(Number); return { code, title, ltpc, credits: C, th: L + T > 0, lab: P > 0 }; };
const CORE = {
  cs: [c('CSE2001', 'Data Structures and Algorithms', '3 0 2 4'), c('CSE2004', 'Database Management Systems', '3 0 2 4'), c('CSE2005', 'Operating Systems', '3 0 2 4'), c('CSE2006', 'Microprocessor and Interfacing', '2 0 2 3'), c('CSE2002', 'Theory of Computation and Compiler Design', '3 0 0 3'), c('CSE3001', 'Software Engineering', '3 0 0 3'), c('CSE3013', 'Artificial Intelligence', '3 0 0 3'), c('CSE4020', 'Machine Learning', '2 0 2 3')],
  it: [c('ITE2002', 'Operating Systems', '3 0 2 4'), c('ITE2001', 'Data Structures and Algorithms', '3 0 2 4'), c('ITE1002', 'Web Technologies', '2 0 2 3'), c('ITE2003', 'Database Management Systems', '3 0 2 4'), c('ITE2006', 'Computer Networks', '3 0 2 4'), c('ITE3001', 'Software Engineering', '3 0 0 3'), c('ITE4001', 'Network and Information Security', '3 0 0 3')],
  ec: [c('ECE2002', 'Analog Electronic Circuits', '3 0 2 4'), c('ECE2003', 'Digital Logic Design', '3 0 2 4'), c('ECE2004', 'Signals and Systems', '3 0 0 3'), c('ECE2005', 'Probability Theory and Random Processes', '3 0 0 3'), c('ECE3001', 'Analog Communication Systems', '3 0 2 4'), c('ECE3003', 'Microcontroller and its Applications', '3 0 2 4'), c('ECE4001', 'Digital Communication Systems', '3 0 2 4')],
  ee: [c('EEE2001', 'Network Theory', '3 0 2 4'), c('EEE2002', 'Semiconductor Devices and Circuits', '3 0 2 4'), c('EEE2003', 'Electromechanical Energy Conversion', '3 0 2 4'), c('EEE2004', 'Measurement and Instrumentation', '3 0 2 4'), c('EEE3001', 'Control Systems', '3 0 2 4'), c('EEE3003', 'Power System Engineering', '3 0 0 3'), c('EIE2001', 'Sensors and Transducers', '3 0 2 4')],
  me: [c('MEE1003', 'Engineering Thermodynamics', '3 0 0 3'), c('MEE1002', 'Engineering Mechanics', '3 0 0 3'), c('MEE2002', 'Strength of Materials', '2 0 2 3'), c('MEE2004', 'Mechanics of Fluids', '3 0 2 4'), c('MEE2005', 'Kinematics of Machinery', '2 0 2 3'), c('MEE2006', 'Manufacturing Processes', '2 0 2 3'), c('MEE3001', 'Design of Machine Elements', '3 0 0 3')],
  cl: [c('CLE2001', 'Construction Materials', '3 0 0 3'), c('CLE2002', 'Surveying', '2 0 2 3'), c('CLE2003', 'Fluid Mechanics', '3 0 2 4'), c('CLE2004', 'Strength of Materials', '3 0 2 4'), c('CLE2005', 'Soil Mechanics', '3 0 2 4'), c('CLE3001', 'Structural Analysis', '3 0 0 3'), c('CLE3002', 'Environmental Engineering', '3 0 2 4')],
  ch: [c('CHE2001', 'Chemical Process Calculations', '3 0 0 3'), c('CHE2002', 'Fluid Mechanics', '3 0 2 4'), c('CHE2003', 'Heat Transfer', '3 0 2 4'), c('CHE2004', 'Chemical Engineering Thermodynamics', '3 0 0 3'), c('CHE2005', 'Mechanical Operations', '2 0 2 3'), c('CHE3001', 'Mass Transfer', '3 0 2 4'), c('CHE3002', 'Chemical Reaction Engineering', '3 0 2 4')],
  bt: [c('BIT2001', 'Biochemistry', '3 0 2 4'), c('BIT2002', 'Cell and Molecular Biology', '3 0 2 4'), c('BIT2003', 'Microbiology', '3 0 2 4'), c('BIT2004', 'Bioprocess Principles', '3 0 0 3'), c('BIT2005', 'Genetics', '3 0 0 3'), c('BIT3001', 'Genetic Engineering', '3 0 2 4'), c('BIT3002', 'Bioinformatics', '2 0 2 3')],
};
const SPEC = {
  BAI: [c('CSE3013', 'Artificial Intelligence', '3 0 0 3'), c('CSE4020', 'Machine Learning', '2 0 2 3')],
  BDS: [c('CSE3020', 'Data Visualization', '2 0 2 3'), c('CSE3025', 'Big Data Analytics', '3 0 0 3')],
  BCI: [c('CSE3009', 'Internet of Things', '2 0 2 3'), c('CSE3011', 'Robotics and its Applications', '2 0 2 3')],
  MIS: [c('SWE3001', 'Software Testing', '3 0 2 4')],
  BEI: [c('EIE2001', 'Sensors and Transducers', '3 0 2 4')],
};
const INTRO = {
  cs: [c('CSE1001', 'Problem Solving and Programming', '0 0 6 3'), c('CSE1002', 'Problem Solving and Object Oriented Programming', '0 0 6 3')],
  it: [c('CSE1001', 'Problem Solving and Programming', '0 0 6 3'), c('ITE1001', 'Digital Logic and Microprocessors', '3 0 2 4')],
  ec: [c('EEE1001', 'Basic Electrical and Electronics Engineering', '2 0 2 3'), c('CSE1001', 'Problem Solving and Programming', '0 0 6 3')],
  ee: [c('EEE1001', 'Basic Electrical and Electronics Engineering', '2 0 2 3'), c('CSE1001', 'Problem Solving and Programming', '0 0 6 3')],
  me: [c('MEE1001', 'Engineering Drawing', '1 0 4 3'), c('CSE1001', 'Problem Solving and Programming', '0 0 6 3')],
  cl: [c('MEE1001', 'Engineering Drawing', '1 0 4 3'), c('CSE1001', 'Problem Solving and Programming', '0 0 6 3')],
  ch: [c('CHY1701', 'Engineering Chemistry', '3 0 2 4'), c('CSE1001', 'Problem Solving and Programming', '0 0 6 3')],
  bt: [c('BIT1001', 'Biology for Engineers', '3 0 0 3'), c('CHY1701', 'Engineering Chemistry', '3 0 2 4')],
};
const FAMILY = { BCE: 'cs', BCI: 'cs', BAI: 'cs', BDS: 'cs', MIS: 'cs', BIT: 'it', BEC: 'ec', BEE: 'ee', BEI: 'ee', BME: 'me', BCL: 'cl', BCH: 'ch', BBT: 'bt' };
const ELECTIVES = [c('FRE1001', 'Basic French', '2 0 0 2'), c('GER1001', 'Basic German', '2 0 0 2'), c('JAP1001', 'Japanese for Beginners', '2 0 0 2'), c('ESP1001', 'Spanish for Beginners', '2 0 0 2'), c('MGT1022', 'Lean Start-up Management', '1 0 0 1'), c('HUM1021', 'Ethics and Values', '2 0 0 2')];
// building code → [lowest floor, highest floor] for believable room numbers
const ROOMS = { SJT: [1, 8], TT: [1, 7], MB: [1, 3], SMV: [1, 2], GDN: [1, 2], PRP: [1, 7], MGB: [1, 2], CDMM: [1, 3] };
const HUES = [218, 28, 150, 340, 265, 190, 45, 0, 105, 295, 172, 12];
const TH_BLOCKS = ['SJT', 'SJT', 'TT', 'TT', 'MB', 'SMV', 'GDN', 'PRP', 'PRP', 'MGB', 'CDMM'];
const LAB_BLOCKS = { CSE: ['SJT', 'SJT', 'TT', 'PRP'], ITE: ['SJT', 'TT'], SWE: ['SJT', 'PRP'], ECE: ['TT', 'SJT'], EEE: ['TT', 'SMV'], EIE: ['TT'], MEE: ['GDN'], CLE: ['GDN', 'SMV'], CHE: ['CDMM', 'SMV'], BIT: ['CDMM', 'SMV'], MAT: ['SJT', 'TT'], PHY: ['SMV', 'TT'], CHY: ['SMV'] };

// ---------------------------------------------------------------- food
// [id, name, price, veg, emoji, note]
const DISHES = [
  ['dosa', 'Masala dosa', 60, 1, '🫓', 'crisp, with sambar & two chutneys'], ['ghee', 'Ghee roast dosa', 80, 1, '🫓', 'as long as your forearm'],
  ['idli', 'Idli vada', 40, 1, '⚪', 'two idlis, one medu vada'], ['pongal', 'Ven pongal', 45, 1, '🍚', 'ghee and black pepper'],
  ['parotta', 'Parotta & salna', 50, 1, '🥙', 'two layers of flaky goodness'], ['kothu', 'Chicken kothu parotta', 110, 0, '🍳', 'the clang of the tawa is free'],
  ['c65', 'Chicken 65', 120, 0, '🍗', 'red, crisp, curry leaves'], ['shawarma', 'Chicken shawarma', 110, 0, '🌯', 'extra mayo, obviously'],
  ['biryani', 'Chicken biryani', 150, 0, '🍛', 'with onion raita'], ['vfr', 'Veg fried rice', 90, 1, '🍚', 'Indo-Chinese, all wok'],
  ['gobi', 'Gobi manchurian', 80, 1, '🥦', 'dry, not gravy'], ['paneer', 'Paneer roll', 90, 1, '🌯', 'tikka paneer, green chutney'],
  ['meals', 'Veg meals', 80, 1, '🍱', 'rice, sambar, rasam, poriyal, curd'], ['pbm', 'Paneer butter masala & naan', 140, 1, '🍛', 'the North Indian counter'],
  ['eggpuff', 'Egg puff', 25, 0, '🥐', 'half a boiled egg inside'], ['vegpuff', 'Veg puff', 20, 1, '🥐', 'flaky, spicy potato'],
  ['samosa', 'Samosa', 15, 1, '🥟', 'with tomato sauce sachet'], ['bun', 'Cream bun', 25, 1, '🍞', 'sweet, fluffy, nostalgic'],
  ['maggi', 'Maggi', 40, 1, '🍜', 'the 2 a.m. staple'], ['cmaggi', 'Cheese maggi', 60, 1, '🍜', 'Maggi, upgraded'],
  ['omelette', 'Bread omelette', 45, 0, '🍳', 'double egg, pepper'], ['momos', 'Veg momos', 70, 1, '🥟', 'steamed, red chutney'],
  ['burger', 'Chicken burger', 100, 0, '🍔', 'crispy fillet'], ['fries', 'French fries', 70, 1, '🍟', 'peri-peri dust'],
  ['sandwich', 'Grilled veg sandwich', 60, 1, '🥪', 'triangles, as is the law'], ['brownie', 'Chocolate brownie', 60, 1, '🍫', 'warm if you ask nicely'],
  ['pastry', 'Black forest pastry', 45, 1, '🍰', 'birthday-at-midnight essential'], ['icecream', 'Ice cream cone', 30, 1, '🍦', 'butterscotch or chocolate'],
  ['filter', 'Filter coffee', 20, 1, '☕', 'davara-tumbler style'], ['chai', 'Masala chai', 15, 1, '🍵', 'cutting size'],
  ['cappu', 'Cappuccino', 50, 1, '☕', 'for the 8 a.m. at SJT'], ['coldcoffee', 'Cold coffee', 60, 1, '🧋', 'thick, with ice cream'],
  ['fls', 'Fresh lime soda', 35, 1, '🍋', 'sweet, salt or mixed'], ['jigar', 'Jigarthanda', 70, 1, '🥛', 'Madurai’s cold-milk classic'],
  ['melon', 'Watermelon juice', 40, 1, '🍉', 'Vellore summers demand it'], ['mosambi', 'Mosambi juice', 50, 1, '🍊', 'fresh pressed'],
  ['fruit', 'Fruit bowl', 60, 1, '🍓', 'cut fruits, chaat masala'], ['rose', 'Rose milk', 30, 1, '🌸', 'very pink, very sweet'],
  ['badam', 'Badam milk', 35, 1, '🥛', 'hot or chilled'], ['lassi', 'Mango lassi', 50, 1, '🥭', 'thick enough to need a spoon'],
];
const DISH = Object.fromEntries(DISHES.map((d) => [d[0], { id: d[0], name: d[1], price: d[2], veg: !!d[3], emoji: d[4], note: d[5] }]));
const MENUS = [
  [/amul/i, ['icecream', 'lassi', 'rose', 'badam', 'coldcoffee', 'brownie', 'sandwich']],
  [/nescafe/i, ['cappu', 'coldcoffee', 'filter', 'chai', 'maggi', 'cmaggi', 'sandwich', 'samosa', 'omelette']],
  [/bakery|bake/i, ['eggpuff', 'vegpuff', 'bun', 'samosa', 'brownie', 'pastry', 'sandwich', 'coldcoffee', 'chai']],
  [/apple|fruit/i, ['melon', 'mosambi', 'fruit', 'jigar', 'fls', 'rose', 'lassi']],
  [/darling|caterer|sabari|canteen|mess/i, ['meals', 'parotta', 'kothu', 'c65', 'biryani', 'idli', 'pongal', 'dosa', 'filter', 'omelette']],
  [/foodys/i, ['dosa', 'ghee', 'shawarma', 'paneer', 'c65', 'vfr', 'gobi', 'kothu', 'maggi', 'fls', 'coldcoffee', 'jigar', 'melon']],
  [/bites|foodcry/i, ['samosa', 'eggpuff', 'maggi', 'momos', 'fries', 'burger', 'shawarma', 'omelette', 'fls', 'chai']],
];
const FOOD_RE = /foodys|food court|bakery|amul|nescafe|chillout|darling|caterer|quick bites|apples|just bake|one food world|street bites|foodcry|food mall|food park|liv cafeteria|sabari|canteen/i;
const ORDER_LINES = ['“Anna, one more!”', 'Token number called out over the din.', 'Served on a steel plate, still steaming.', 'The counter guy already knows your order.', 'Found a seat. Miracle.', 'Paid by UPI. The speaker said “received”.'];

// ---------------------------------------------------------------- achievements
const ACH = [
  ['nobel', '🧭', 'Nobel walk', 'Walk 10 differently named Nobel laureate roads.', (g) => [g.S.roads.filter((r) => g.nobel.has(r)).length, 10]],
  ['lift', '🛗', 'Lift queue survivor', 'Reach SJT before 8 a.m.', (g) => [g.S.ach.lift ? 1 : 0, 1]],
  ['foodys', '🍽', 'Foodys regular', 'Order 5 times at Foodys.', (g) => [g.S.foodys, 5]],
  ['golden', '🌇', 'Lake at golden hour', 'Be at VIT Lake between 5:00 and 6:12 p.m.', (g) => [g.S.ach.golden ? 1 : 0, 1]],
  ['corners', '📐', 'All 4 corners', 'Reach the northern, southern, eastern and western edges of campus.', (g) => [g.S.corners.length, 4]],
  ['disc50', '🗺', 'Campus cartographer', 'Discover 50 places.', (g) => [g.discCount(), 50]],
  ['bencher', '🎒', 'Front bencher', 'Make it to 5 classes on time.', (g) => [g.S.onTime, 5]],
  ['proxy', '🕶', 'Proxy king', 'Get 3 proxies through without being caught.', (g) => [g.S.proxies, 3]],
  ['passport', '🛂', 'Food passport', 'Taste 12 different dishes.', (g) => [Object.keys(g.S.dishes).length, 12]],
  ['outlets', '🧾', 'Canteen crawler', 'Eat at 8 different food outlets.', (g) => [Object.keys(g.S.outlets).length, 8]],
  ['streak', '🏠', 'Home before in-time', 'Check in at your hostel 3 days in a row.', (g) => [Math.max(g.S.hostel.best, g.S.hostel.streak), 3]],
  ['owl', '🦉', 'Night owl', 'Be out on campus between midnight and 4 a.m.', (g) => [g.S.ach.owl ? 1 : 0, 1]],
];

const CSS = `
#gp-chip { gap: 6px; }
#gp-chip .gp-w { color: #cfd6e6; font-weight: 600; font-family: var(--mono); font-size: 12px; border-left: 1px solid rgba(255,255,255,.18); padding-left: 8px; }
#gp-chip.low b { color: #ff8a7a; }
#mission.gp-on { padding: 12px 14px 10px; }
#mission .gp-row { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
#mission .gp-timer { font-family: var(--mono); font-weight: 700; font-size: 18px; color: var(--navy); letter-spacing: -.02em; }
#mission .gp-timer.hot { color: #c2410c; }
#mission .m-t { font-family: var(--mono); font-size: 14px; letter-spacing: -.01em; }
#mission .m-s { line-height: 1.35; }
#mission.gp-on { width: 318px; }
#mission .gp-act { display: flex; gap: 6px; margin-top: 9px; }
#mission .gp-act button { border: 1px solid #d5d9e2; background: #fff; color: var(--ink); border-radius: 9px; padding: 5px 9px; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap; }
#mission .gp-act button:hover { border-color: var(--blue); color: var(--blue); }
#mission .gp-act .gp-ghost { border-color: transparent; background: transparent; color: #6b7280; margin-left: auto; }
#mission.gp-ok { box-shadow: 0 10px 30px rgba(0,0,0,.25), inset 4px 0 0 #16a34a; }
#mission.gp-bad { box-shadow: 0 10px 30px rgba(0,0,0,.25), inset 4px 0 0 #dc2626; }
#mission .gp-res { font-weight: 800; }
.gp-warn { color: #b91c1c; font-weight: 800; }
.prompt .gp-pr { color: var(--gold); font-family: var(--mono); font-size: 12px; margin-left: 8px; opacity: .9; }

#gp-tt { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(1220px, 96vw); height: min(880px, 94vh); display: flex; flex-direction: column; padding: 20px 24px 16px; }
#gp-tt .gp-head { display: flex; align-items: flex-start; gap: 16px; }
#gp-tt .gp-head h2 { margin: 2px 0 2px; }
#gp-tt .gp-sub { font-size: 12.5px; color: var(--muted); }
#gp-tt .gp-sub b { font-family: var(--mono); color: var(--ink); font-weight: 700; }
#gp-tt .x { position: static; margin-left: auto; flex: none; }
.gp-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin: 14px 0 12px; }
.gp-tile { background: #fff; border: 1px solid #e6e2d6; border-radius: 14px; padding: 10px 14px; min-width: 0; }
.gp-tile small { display: block; font-size: 9.5px; letter-spacing: .16em; font-weight: 800; color: var(--blue); }
.gp-tile b { font-family: var(--serif); font-weight: 400; font-size: 28px; line-height: 1.1; display: block; }
.gp-tile span { font-size: 11.5px; color: var(--muted); display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gp-tile.bad b { color: #b91c1c; }
.gp-meter { position: relative; height: 5px; background: #ece9e1; border-radius: 4px; margin: 5px 0 4px; }
.gp-meter i { position: absolute; inset: 0 auto 0 0; border-radius: 4px; background: #16a34a; }
.gp-meter u { position: absolute; top: -3px; bottom: -3px; left: 75%; width: 2px; background: var(--navy); text-decoration: none; }
.gp-tabs { display: flex; gap: 4px; border-bottom: 1px solid #e4e0d4; margin-bottom: 12px; }
.gp-tabs button { border: 0; background: none; padding: 8px 12px 10px; font-weight: 700; font-size: 13px; color: var(--muted); cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.gp-tabs button.on { color: var(--ink); border-bottom-color: var(--gold); }
.gp-body { overflow: auto; min-height: 0; flex: 1; padding-right: 2px; }
.gp-foot { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; border-top: 1px solid #e4e0d4; padding-top: 12px; margin-top: 12px; font-size: 12.5px; color: var(--muted); }
.gp-foot button, .gp-btn { border: 1px solid #d1d5db; background: #fff; border-radius: 10px; padding: 7px 12px; cursor: pointer; font-weight: 700; font-size: 12.5px; color: var(--ink); }
.gp-foot button.primary, .gp-btn.primary { border: 0; background: var(--gold); box-shadow: none; padding: 8px 14px; }
.gp-foot .gp-sp { flex: 1; }
.gp-switch { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; user-select: none; }
.gp-switch i { width: 32px; height: 18px; border-radius: 10px; background: #cbd0da; position: relative; transition: background .2s; }
.gp-switch i::after { content: ''; position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: transform .2s; box-shadow: 0 1px 2px rgba(0,0,0,.2); }
.gp-switch.on i { background: var(--blue); }
.gp-switch.on i::after { transform: translateX(14px); }

/* VTOP-style weekly grid, 10-minute columns */
.gp-grid { display: grid; grid-template-columns: 58px repeat(32, minmax(0, 1fr)) 18px repeat(32, minmax(0, 1fr)); grid-auto-rows: minmax(22px, auto); gap: 3px 0; font-size: 11px; min-width: 900px; }
.gp-grid .gp-hd { font-family: var(--mono); font-size: 9.5px; color: #7b8190; text-align: center; padding: 2px 0; border-bottom: 1px solid #ebe7dc; white-space: nowrap; overflow: hidden; }
.gp-grid .gp-hd.k { text-align: left; font-family: var(--sans); font-weight: 800; letter-spacing: .12em; color: var(--blue); font-size: 9px; }
.gp-grid .gp-day { font-weight: 800; font-size: 12px; display: flex; flex-direction: column; justify-content: center; padding-left: 4px; color: var(--ink); }
.gp-grid .gp-day small { font-size: 8.5px; letter-spacing: .14em; color: #9aa0ab; font-weight: 700; }
.gp-grid .gp-day.today { color: var(--blue); }
.gp-grid .gp-day.today::before { content: 'TODAY'; font-size: 8px; letter-spacing: .14em; color: #b8860b; font-weight: 800; }
.gp-grid .gp-lunch { grid-column: 34; writing-mode: vertical-rl; transform: rotate(180deg); text-align: center; font-size: 8.5px; letter-spacing: .3em; color: #a3a8b3; font-weight: 800; background: repeating-linear-gradient(45deg, #f3f0e8 0 4px, #ece8de 4px 8px); border-radius: 6px; margin: 0 3px; }
.gp-e { margin: 0 2px; border: 1px dashed #e0dccf; border-radius: 7px; color: #b3b7bf; font-family: var(--mono); font-size: 9.5px; display: grid; place-items: center; min-height: 34px; }
.gp-e.lab { min-height: 30px; }
.gp-cl { margin: 0 2px; border-radius: 8px; padding: 4px 6px; background: hsl(var(--h) 75% 92%); border-left: 3px solid hsl(var(--h) 55% 45%); color: hsl(var(--h) 55% 22%); min-height: 34px; overflow: hidden; cursor: default; position: relative; }
.gp-cl b { display: block; font-family: var(--mono); font-size: 10.5px; letter-spacing: -.02em; }
.gp-cl span { display: block; font-size: 9.5px; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gp-cl.lab { background: repeating-linear-gradient(135deg, hsl(var(--h) 75% 92%) 0 8px, hsl(var(--h) 70% 89%) 8px 16px); min-height: 30px; }
.gp-cl.next { outline: 2px solid var(--gold); outline-offset: 1px; }
.gp-cl.next::after { content: 'NEXT'; position: absolute; right: 4px; top: 3px; font-size: 8px; font-weight: 800; letter-spacing: .1em; color: #8a6200; }

.gp-table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 14px; }
.gp-table th { text-align: left; font-size: 9.5px; letter-spacing: .14em; color: #7b8190; font-weight: 800; padding: 6px 8px; border-bottom: 1px solid #e4e0d4; }
.gp-table td { padding: 7px 8px; border-bottom: 1px solid #efece4; vertical-align: middle; }
.gp-table td.m { font-family: var(--mono); font-size: 11.5px; white-space: nowrap; }
.gp-dot { display: inline-block; width: 9px; height: 9px; border-radius: 3px; background: hsl(var(--h) 55% 50%); margin-right: 7px; vertical-align: 0; }
.gp-type { font-size: 9.5px; font-weight: 800; letter-spacing: .08em; padding: 2px 6px; border-radius: 5px; background: #eef1f7; color: #44506a; }
.gp-pct { font-family: var(--mono); font-weight: 700; }
.gp-mt { display: none; font-size: 9px; color: #7b8190; font-weight: 700; }
.gp-pct.ok { color: #15803d; } .gp-pct.mid { color: #b45309; } .gp-pct.bad { color: #b91c1c; }
.gp-attbar { position: relative; height: 8px; background: #ece9e1; border-radius: 5px; min-width: 120px; }
.gp-attbar i { position: absolute; inset: 0 auto 0 0; border-radius: 5px; }
.gp-attbar u { position: absolute; top: -3px; bottom: -3px; left: 75%; width: 2px; background: var(--navy); }
.gp-note { background: #fff8e6; border: 1px solid #f3dea3; border-radius: 12px; padding: 10px 14px; font-size: 12.5px; color: #6b5310; margin-bottom: 12px; }
.gp-note.bad { background: #fdecec; border-color: #f5c2c2; color: #8f1d1d; }

.gp-agenda { display: none; }
.gp-dchips { display: flex; gap: 6px; margin-bottom: 10px; }
.gp-dchips button { flex: 1; border: 1px solid #d9d6cc; background: #fff; border-radius: 10px; padding: 7px 0; font-weight: 800; font-size: 12px; cursor: pointer; }
.gp-dchips button.on { background: var(--navy); color: #fff; border-color: var(--navy); }
.gp-ag { display: grid; grid-template-columns: 58px 1fr; gap: 8px; align-items: stretch; margin-bottom: 7px; }
.gp-ag time { font-family: var(--mono); font-size: 11.5px; font-weight: 700; color: #4b5563; padding-top: 6px; }
.gp-ag time small { display: block; font-weight: 500; color: #9aa0ab; font-size: 10px; }
.gp-ag .gp-cl { margin: 0; padding: 7px 10px; }
.gp-ag .gp-cl b { font-size: 12px; }
.gp-ag .gp-cl span { font-size: 11.5px; white-space: normal; }

.gp-pass { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.gp-stamp { background: #fff; border: 1px solid #e6e2d6; border-radius: 12px; padding: 9px 10px; display: flex; gap: 9px; align-items: center; position: relative; }
.gp-stamp .em { font-size: 22px; line-height: 1; }
.gp-stamp b { font-size: 12.5px; display: block; line-height: 1.2; }
.gp-stamp small { font-size: 10.5px; color: var(--muted); }
.gp-stamp.no { background: transparent; border-style: dashed; }
.gp-stamp.no .em { filter: grayscale(1); opacity: .35; }
.gp-stamp.no b { color: #9aa0ab; font-weight: 600; }
.gp-stamp .n { position: absolute; right: 7px; top: 6px; font-family: var(--mono); font-size: 10px; font-weight: 700; color: #fff; background: var(--blue); border-radius: 6px; padding: 0 5px; }
.gp-h3 { font-size: 10px; letter-spacing: .18em; font-weight: 800; color: var(--blue); margin: 16px 0 8px; }
.gp-outs { display: flex; flex-wrap: wrap; gap: 6px; }
.gp-outs span { font-size: 12px; padding: 4px 10px; border-radius: 999px; border: 1px dashed #d4d0c4; color: #9aa0ab; }
.gp-outs span.on { border: 1px solid var(--navy); background: var(--navy); color: #fff; }

.gp-ach { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
.gp-a { display: grid; grid-template-columns: 40px 1fr; gap: 10px; align-items: center; background: #fff; border: 1px solid #e6e2d6; border-radius: 14px; padding: 10px 12px; }
.gp-a .ic { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; font-size: 20px; background: #eef1f7; filter: grayscale(1); opacity: .6; }
.gp-a.done .ic { background: #fdf3d6; filter: none; opacity: 1; box-shadow: inset 0 0 0 2px var(--gold); }
.gp-a b { font-size: 13.5px; display: block; }
.gp-a p { margin: 1px 0 5px; font-size: 11.5px; color: var(--muted); line-height: 1.35; }
.gp-a .gp-meter { margin: 0; }
.gp-a .gp-meter i { background: var(--blue); }
.gp-a.done .gp-meter i { background: #16a34a; }
.gp-a b em { font-style: normal; font-family: var(--mono); font-size: 10.5px; color: #7b8190; float: right; font-weight: 500; }

#gp-menu { max-height: 88vh; display: flex; flex-direction: column; width: min(480px, 94vw); padding: 22px 22px 16px; }
#gp-menu h2 { margin-bottom: 2px; }
#gp-menu .gp-sub { font-size: 12.5px; color: var(--muted); margin-bottom: 10px; }
#gp-menu ul { list-style: none; margin: 0; padding: 0; overflow: auto; min-height: 0; flex: 1; }
#gp-menu li { display: grid; grid-template-columns: 30px 1fr auto auto; gap: 10px; align-items: center; padding: 8px 4px; border-bottom: 1px solid #efece4; }
#gp-menu li .em { font-size: 20px; text-align: center; }
#gp-menu li b { font-size: 14px; display: flex; align-items: center; gap: 6px; }
#gp-menu li small { display: block; font-size: 11.5px; color: var(--muted); }
#gp-menu li .pr { font-family: var(--mono); font-weight: 700; font-size: 13px; }
#gp-menu li button { border: 0; background: var(--navy); color: #fff; border-radius: 9px; padding: 6px 12px; font-weight: 700; font-size: 12px; cursor: pointer; }
#gp-menu li button:disabled { background: #cbd0da; cursor: not-allowed; }
#gp-menu li .cnt { font-family: var(--mono); font-size: 10px; color: var(--blue); font-weight: 700; margin-left: 4px; }
.gp-veg { width: 11px; height: 11px; border: 1.5px solid #15803d; display: inline-grid; place-items: center; border-radius: 2px; flex: none; }
.gp-veg::after { content: ''; width: 5px; height: 5px; border-radius: 50%; background: #15803d; }
.gp-veg.nv { border-color: #9a3412; }
.gp-veg.nv::after { background: #9a3412; border-radius: 0; width: 0; height: 0; border-left: 3px solid transparent; border-right: 3px solid transparent; border-bottom: 5px solid #9a3412; background: none; }
#gp-menu .gp-mfoot { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 12.5px; color: var(--muted); flex-wrap: wrap; }
#gp-menu .gp-mfoot b { font-family: var(--mono); color: var(--ink); }

@media (max-width: 860px) {
  #mission.gp-on { padding: 10px 12px; }
  #mission .m-s { font-size: 11.5px; }
  #mission .gp-act button { padding: 5px 8px; font-size: 11.5px; }
  #gp-chip .gp-w { display: none; }
  #mission.gp-on { width: calc(100vw - 20px); top: 202px; bottom: auto; } /* below the minimap, clear of the E prompt at bottom:210px */
  /* phones: one line + timer; tap the card to expand the details and buttons */
  #mission.gp-on { padding: 7px 12px 8px; cursor: pointer; }
  #mission.gp-on:not(.gp-open) .m-s, #mission.gp-on:not(.gp-open) .gp-act { display: none; }
  #mission.gp-on:not(.gp-open) .m-t { font-size: 12.5px; margin: 1px 0 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #mission.gp-on:not(.gp-open) .m-bar { margin-top: 5px; height: 3px; }
  #mission.gp-on .gp-timer { font-size: 15px; }
  #mission.gp-on .m-k::after { content: ' ▾'; color: #9aa0ab; }
  #mission.gp-on.gp-open .m-k::after { content: ' ▴'; }
  #gp-tt { width: 100vw; max-height: 100%; height: 100%; border-radius: 0; padding: 16px 14px 12px; }
  #gp-tt .gp-head h2 { font-size: 24px; }
  .gp-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 10px 0; }
  .gp-tile { padding: 8px 11px; }
  .gp-tile b { font-size: 22px; }
  .gp-tabs { overflow-x: auto; }
  .gp-tabs button { padding: 7px 9px 9px; white-space: nowrap; font-size: 12.5px; }
  .gp-grid { display: none; }
  .gp-agenda { display: block; }
  .gp-table .gp-hide { display: none; }
  .gp-attbar { min-width: 60px; }
  .gp-mt { display: inline; }
  .gp-table td, .gp-table th { padding: 6px 5px; }
  .gp-foot { gap: 8px; }
  .gp-foot .gp-sp { display: none; }
}
`;

export default async function gameplay(ctx) {
  const { world, ui, player, me, regOf, data } = ctx;
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- persistent state
  const DEF = { att: {}, wallet: 2500, spent: 0, orders: 0, dishes: {}, outlets: {}, foodys: 0, ach: {}, roads: [], corners: [], hostel: { last: '', streak: 0, best: 0, total: 0 }, remind: true, onTime: 0, proxies: 0, caught: 0, late: 0, topups: 0 };
  let S;
  try { S = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { S = { ...DEF }; }
  // a hand-edited / older save must not crash the HUD: coerce every field back to the expected shape
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  for (const k of Object.keys(DEF)) {
    const d = DEF[k];
    if (Array.isArray(d)) S[k] = Array.isArray(S[k]) ? S[k] : [];
    else if (isObj(d)) S[k] = isObj(S[k]) ? { ...S[k] } : {};
    else if (typeof d === 'number') S[k] = Number.isFinite(S[k]) ? S[k] : d;
    else if (typeof d === 'boolean') S[k] = typeof S[k] === 'boolean' ? S[k] : d;
  }
  S.hostel = { ...DEF.hostel, ...S.hostel };
  let saveT = 0;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode */ } }, 250); };

  // ---------------------------------------------------------------- places & geometry helpers
  const places = ui.places;
  const byShort = {};
  for (const p of places) if (p.short && p.b && !byShort[p.short]) byShort[p.short] = p;
  const isFood = (p) => p && (p.cat === 'food' || (!p.cat?.startsWith('hostel') && FOOD_RE.test(p.name)));
  const foodPlaces = places.filter(isFood);
  const edgeDist = (p, x, z) => {
    if (p.b) { if (pointInPoly(x, z, p.b.pts)) return 0; let d = Infinity; const pts = p.b.pts; for (let i = 0; i < pts.length; i++) d = Math.min(d, distToPolyline(x, z, [pts[i], pts[(i + 1) % pts.length]])); return d; }
    if (p.area) { if (pointInPoly(x, z, p.area.pts)) return 0; return Math.max(0, distToPolyline(x, z, [...p.area.pts, p.area.pts[0]])); }
    return Math.hypot(p.x - x, p.z - z);
  };
  const distTo = (p) => Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
  const fmtD = (d) => (d < 1000 ? Math.round(d / 5) * 5 + ' m' : (d / 1000).toFixed(1) + ' km');
  const hostelPlace = () => (me.hostel ? places.find((p) => p.id === me.hostel) : null);
  const lake = places.find((p) => p.name === 'VIT Lake');
  const sjt = byShort.SJT;
  const nobel = new Set(data.roads.map((r) => r.name).filter((n) => n && !/subway|hostel|katpadi|tiruvalam/i.test(n)));
  const ring = data.boundary.flat();
  const ext = { n: Math.min(...ring.map((p) => p[1])), s: Math.max(...ring.map((p) => p[1])), w: Math.min(...ring.map((p) => p[0])), e: Math.max(...ring.map((p) => p[0])) };

  // ---------------------------------------------------------------- timetable generation
  let TT = null;
  const studyYear = () => {
    const d = istDate(); const ay = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
    return Math.max(1, Math.min(me.prog === 'MIS' ? 5 : 4, ay - (2000 + +me.year) + 1));
  };
  const semName = () => { const d = istDate(); const ay = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; return `${d.getMonth() >= 6 ? 'FALL' : 'WINTER'} SEMESTER ${ay}–${String(ay + 1).slice(2)}`; };

  function buildTimetable() {
    const reg = regOf(me);
    const r = rng(hashStr('ffcs' + reg));
    const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const fam = FAMILY[me.prog] || 'cs';
    const yr = studyYear();
    const core = CORE[fam];
    let list = [];
    if (yr === 1) {
      list = [c('MAT1011', 'Calculus for Engineers', '3 0 2 4'), c('PHY1701', 'Engineering Physics', '3 0 2 4'), c('ENG1901', 'Technical English – I', '2 0 0 2'), ...INTRO[fam], c('CHY1002', 'Environmental Sciences', '3 0 0 3'), c('STS1021', 'Introduction to Soft Skills', '3 0 0 1')];
    } else if (yr === 2) {
      list = [c('MAT2002', 'Applications of Differential and Difference Equations', '3 0 2 4'), ...core.slice(0, 4), r() < 0.5 ? c('PHY1701', 'Engineering Physics', '3 0 2 4') : c('ENG1901', 'Technical English – I', '2 0 0 2'), c('STS2021', 'Reasoning Skill Enhancement', '3 0 0 1')];
    } else {
      list = [r() < 0.5 ? c('MAT2001', 'Statistics for Engineers', '3 0 2 4') : c('MAT3004', 'Applied Linear Algebra', '3 0 0 3'), ...shuffle(core.slice(3)).slice(0, 3), ...(SPEC[me.prog] || []).slice(0, 2), c('STS3021', 'Preparing for Industry', '3 0 0 1')];
    }
    list.push(ELECTIVES[Math.floor(r() * ELECTIVES.length)]);
    const seen = new Set(); list = list.filter((x) => !seen.has(x.code) && seen.add(x.code));
    // keep ~24 credits and at most 3 lab-heavy courses so the lab half fits
    while (list.reduce((a, x) => a + x.credits, 0) > 27) list.splice(list.findIndex((x, i) => i > 0 && x.credits >= 3), 1);

    const thHalf = r() < 0.62 ? 0 : 1; // theory mornings + labs afternoons is the classic FFCS pick
    const labHalf = 1 - thHalf, sfx = thHalf + 1;
    const letters = shuffle(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    const singles = shuffle(['TAA', 'TBB', 'TCC', 'TDD']);
    const labSlots = shuffle([0, 1, 2, 3, 4].flatMap((d) => [0, 1, 2].map((k) => [d, k])));
    const usedLabDays = new Set();
    const room = (blk) => { const [lo, hi] = ROOMS[blk] || [1, 3]; const f = lo + Math.floor(r() * (hi - lo + 1)); return `${blk} ${f}${String(1 + Math.floor(r() * 39)).padStart(2, '0')}`; };
    const entries = [];
    list.forEach((co, i) => {
      const h = HUES[i % HUES.length];
      if (co.th) {
        let slot;
        if (co.credits <= 1) slot = (singles.shift() || 'TAA') + sfx;
        else if (co.credits >= 4 || (co.credits === 3 && !co.lab)) { const L = letters.shift(); slot = L ? `${L}${sfx}+T${L}${sfx}` : (singles.shift() || 'TBB') + sfx; }
        else { const L = letters.shift(); slot = L ? `${L}${sfx}` : (singles.shift() || 'TCC') + sfx; }
        entries.push({ co, type: co.lab ? 'ETH' : 'TH', slot, venue: room(TH_BLOCKS[Math.floor(r() * TH_BLOCKS.length)]), h, key: co.code + '-TH' });
      }
      if (co.lab) {
        const pairs = co.credits >= 3 && !co.th ? 2 : 1; // lab-only courses (6 P) get two sessions a week
        const slots = [];
        for (let k = 0; k < pairs; k++) {
          let idx = labSlots.findIndex(([d]) => !usedLabDays.has(d));
          if (idx < 0) idx = 0;
          const [d, kk] = labSlots.splice(idx, 1)[0] || [0, 0]; usedLabDays.add(d);
          const n = labHalf * 30 + d * 6 + kk * 2 + 1; slots.push(`L${n}+L${n + 1}`);
        }
        const pre = co.code.slice(0, 3), blks = LAB_BLOCKS[pre] || ['SJT'];
        entries.push({ co, type: co.th ? 'ELA' : 'LO', slot: slots.join('+'), venue: room(blks[Math.floor(r() * blks.length)]), h, key: co.code + '-LAB', lab: true });
        if (usedLabDays.size >= 5) usedLabDays.clear();
      }
    });
    // sessions: concrete weekly meetings
    const sessions = [];
    for (const e of entries) {
      const parts = e.slot.split('+');
      if (e.lab) {
        for (const p of parts) { const n = +p.slice(1); if (n % 2 === 0) continue; const half = n > 30 ? 1 : 0, m = (n - 1) % 30, d = Math.floor(m / 6), k = Math.floor((m % 6) / 2); sessions.push({ e, day: d, start: LAB_START[half][k], dur: 100 / 60, half, unit: k * 11, span: 10, slotName: `${p}+L${n + 1}` }); }
      } else {
        for (let d = 0; d < 5; d++) for (let half = 0; half < 2; half++) for (let k = 0; k < 5; k++) if (parts.includes(GRID[d][k] + (half + 1))) sessions.push({ e, day: d, start: TH_START[half][k], dur: 50 / 60, half, unit: k * 6, span: 5, slotName: GRID[d][k] + (half + 1) });
      }
    }
    sessions.sort((a, b) => a.day * 24 + a.start - (b.day * 24 + b.start));
    for (const e of entries) e.perWeek = sessions.filter((s) => s.e === e).length;
    // attendance so far this semester (week ~7), seeded once per course component
    const ar = rng(hashStr('att' + reg));
    const thIdx = entries.map((e, i) => (e.lab ? -1 : i)).filter((i) => i >= 0);
    const risky = thIdx[Math.floor(ar() * thIdx.length)];
    entries.forEach((e, i) => {
      if (S.att[e.key]) return;
      const total = Math.max(4, Math.round(e.perWeek * (6 + ar() * 2)));
      const miss = i === risky ? total - Math.ceil(total * 0.75) : Math.floor(total * (0.02 + ar() * 0.16));
      S.att[e.key] = [total - miss, total];
    });
    save();
    TT = { entries, sessions, credits: list.reduce((a, x) => a + x.credits, 0), yr, thHalf };
  }

  const pct = (k) => { const a = S.att[k]; return a && a[1] ? (100 * a[0]) / a[1] : 100; };
  const overall = () => { let a = 0, t = 0; for (const e of TT?.entries || []) { const v = S.att[e.key]; if (v) { a += v[0]; t += v[1]; } } return t ? (100 * a) / t : 100; };
  const pctCls = (v) => (v >= 85 ? 'ok' : v >= 75 ? 'mid' : 'bad');
  const venuePlace = (venue) => byShort[venue.split(' ')[0]] || byShort.SJT || places[0];
  const nowKey = () => { const d = istDate(); const dow = (d.getDay() + 6) % 7; return dow >= 5 ? -1 : dow * 24 + ui.hours(); };
  const handled = new Set(); // sessions already played this round, so missions walk forward through the week
  const sessKey = (s) => `${s.day}-${s.start}-${s.e.key}`;
  function nextSession() {
    const ss = TT.sessions; if (!ss.length) return null;
    const nk = nowKey();
    let i = ss.findIndex((s) => s.day * 24 + s.start >= nk - 0.2);
    if (i < 0) i = 0;
    for (let n = 0; n < ss.length; n++) { const s = ss[(i + n) % ss.length]; if (!handled.has(sessKey(s))) return s; }
    handled.clear();
    return ss[i];
  }

  // ---------------------------------------------------------------- DOM
  const style = document.createElement('style'); style.id = 'gp-style'; style.textContent = CSS; document.head.appendChild(style);
  const chip = document.createElement('button');
  chip.id = 'gp-chip'; chip.className = 'chip'; chip.title = 'Timetable, attendance & wallet (C)';
  chip.innerHTML = '<span>🗓</span><b id="gp-chip-a">—</b><span class="gp-w" id="gp-chip-w"></span>';
  document.querySelector('.top-right')?.prepend(chip);
  chip.addEventListener('click', () => openTT());

  const tt = document.createElement('section');
  tt.id = 'gp-tt'; tt.className = 'panel'; tt.hidden = true;
  tt.innerHTML = `<div class="gp-head"><div><div class="eyebrow" id="gp-sem">FFCS</div><h2>Your timetable.</h2><div class="gp-sub" id="gp-who"></div></div><button class="x" aria-label="Close">×</button></div>
    <div class="gp-tiles" id="gp-tiles"></div>
    <div class="gp-tabs" id="gp-tabs"><button data-t="tt" class="on">Timetable</button><button data-t="att">Attendance</button><button data-t="food">Food passport</button><button data-t="ach">Achievements</button></div>
    <div class="gp-body" id="gp-body"></div>
    <div class="gp-foot" id="gp-foot"></div>`;
  document.body.appendChild(tt);
  tt.querySelector('.x').addEventListener('click', () => ui.closePanels());
  let tab = 'tt', agendaDay = null;
  tt.querySelector('#gp-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; renderTT(); });

  const menu = document.createElement('section');
  menu.id = 'gp-menu'; menu.className = 'panel card'; menu.hidden = true;
  document.body.appendChild(menu);
  ui.extraPanels ||= [];
  ui.extraPanels.push('gp-tt', 'gp-menu');

  const mission = $('mission');
  const phone = matchMedia('(max-width: 860px)');
  mission?.addEventListener('click', (e) => { if (phone.matches && !e.target.closest('button')) mission.classList.toggle('gp-open'); });

  // ---------------------------------------------------------------- HUD chip
  let chipTxt = '';
  function refreshChip() {
    if (!TT) return;
    const o = overall();
    const a = Math.round(o) + '%', w = inr(S.wallet);
    if (a + w === chipTxt) return; // called every second; don't touch the DOM unless something changed
    chipTxt = a + w;
    $('gp-chip-a').textContent = a;
    $('gp-chip-w').textContent = w;
    chip.classList.toggle('low', o < 75);
  }

  // ---------------------------------------------------------------- timetable panel
  function openTT(t) {
    if (t) tab = t;
    if (!TT) buildTimetable();
    renderTT();
    ui.openPanel('gp-tt');
  }

  function tiles() {
    const o = overall(), hp = hostelPlace();
    const done = ACH.filter((a) => S.ach[a[0]]).length;
    const today = S.hostel.last === dayKey();
    return `<div class="gp-tile ${o < 75 ? 'bad' : ''}"><small>ATTENDANCE</small><b>${o.toFixed(1)}%</b><div class="gp-meter"><i style="width:${Math.min(100, o)}%;background:${o >= 85 ? '#16a34a' : o >= 75 ? '#d97706' : '#dc2626'}"></i><u></u></div><span>${o < 75 ? '<span class="gp-warn">Debarred risk!</span> Below 75% = no FAT.' : 'VIT needs 75% to sit the FAT.'}</span></div>
      <div class="gp-tile"><small>WALLET</small><b>${inr(S.wallet)}</b><span>${inr(S.spent)} spent · ${S.orders} order${S.orders === 1 ? '' : 's'}</span></div>
      <div class="gp-tile"><small>HOSTEL</small><b>${S.hostel.streak ? '🔥 ' + S.hostel.streak : '—'}</b><span>${hp ? `${esc(hp.name)} · ${today ? 'checked in today' : 'not checked in today'}` : 'Day scholar'}</span></div>
      <div class="gp-tile"><small>ACHIEVEMENTS</small><b>${done}<span style="display:inline;font-family:var(--sans);font-size:15px"> / ${ACH.length}</span></b><span>${S.roads.filter((r) => nobel.has(r)).length} Nobel roads walked</span></div>`;
  }

  function gridHTML() {
    const nx = nextSession();
    const dowNow = (istDate().getDay() + 6) % 7;
    let h = '';
    const col = (half, unit) => (half ? 35 : 2) + unit;
    // header rows: theory times, lab times
    h += `<div class="gp-hd k" style="grid-row:1;grid-column:1">THEORY</div>`;
    h += `<div class="gp-hd k" style="grid-row:2;grid-column:1">LAB</div>`;
    for (let half = 0; half < 2; half++) {
      for (let k = 0; k < 5; k++) h += `<div class="gp-hd" style="grid-row:1;grid-column:${col(half, k * 6)} / span 5">${hhmm(TH_START[half][k])}</div>`;
      for (let k = 0; k < 3; k++) h += `<div class="gp-hd" style="grid-row:2;grid-column:${col(half, k * 11)} / span 10">${hhmm(LAB_START[half][k])}–${hhmm(LAB_START[half][k] + 100 / 60)}</div>`;
    }
    h += `<div class="gp-lunch" style="grid-row:3 / span 10">LUNCH</div>`;
    const occ = new Set();
    for (const s of TT.sessions) occ.add(`${s.day}-${s.e.lab ? 'L' : 'T'}-${s.half}-${s.unit}`);
    for (let d = 0; d < 5; d++) {
      const rT = 3 + d * 2, rL = rT + 1;
      h += `<div class="gp-day ${d === dowNow ? 'today' : ''}" style="grid-row:${rT} / span 2;grid-column:1">${DAYS[d]}</div>`;
      for (let half = 0; half < 2; half++) {
        for (let k = 0; k < 5; k++) if (!occ.has(`${d}-T-${half}-${k * 6}`)) h += `<div class="gp-e" style="grid-row:${rT};grid-column:${col(half, k * 6)} / span 5">${GRID[d][k]}${half + 1}</div>`;
        for (let k = 0; k < 3; k++) if (!occ.has(`${d}-L-${half}-${k * 11}`)) { const n = half * 30 + d * 6 + k * 2 + 1; h += `<div class="gp-e lab" style="grid-row:${rL};grid-column:${col(half, k * 11)} / span 10">L${n}+L${n + 1}</div>`; }
      }
    }
    for (const s of TT.sessions) {
      const r = 3 + s.day * 2 + (s.e.lab ? 1 : 0);
      h += `<div class="gp-cl ${s.e.lab ? 'lab' : ''} ${s === nx ? 'next' : ''}" style="--h:${s.e.h};grid-row:${r};grid-column:${col(s.half, s.unit)} / span ${s.span}" title="${esc(s.e.co.title)} · ${s.slotName} · ${s.e.venue}"><b>${s.e.co.code}</b><span>${s.e.lab ? s.slotName + ' · ' : ''}${s.e.venue}</span></div>`;
    }
    return `<div class="gp-grid">${h}</div>`;
  }

  function agendaHTML() {
    const dowNow = (istDate().getDay() + 6) % 7;
    const d = agendaDay ?? (dowNow < 5 ? dowNow : 0);
    const nx = nextSession();
    const list = TT.sessions.filter((s) => s.day === d);
    return `<div class="gp-agenda"><div class="gp-dchips">${DAYS.map((n, i) => `<button data-d="${i}" class="${i === d ? 'on' : ''}">${n}</button>`).join('')}</div>
      ${list.map((s) => `<div class="gp-ag"><time>${hhmm(s.start)}<small>${hhmm(s.start + s.dur)}</small></time><div class="gp-cl ${s.e.lab ? 'lab' : ''} ${s === nx ? 'next' : ''}" style="--h:${s.e.h}"><b>${s.e.co.code} · ${s.slotName}</b><span>${esc(s.e.co.title)}</span><span>${s.e.venue} · ${s.e.type}</span></div></div>`).join('') || '<p class="gp-sub">No classes. Foodys?</p>'}</div>`;
  }

  function courseTable() {
    return `<table class="gp-table"><thead><tr><th>COURSE</th><th class="gp-hide">TITLE</th><th>TYPE</th><th>SLOT</th><th>VENUE</th><th class="gp-hide">L T P C</th><th>ATT.</th></tr></thead><tbody>${TT.entries.map((e) => {
      const v = pct(e.key);
      return `<tr><td class="m"><span class="gp-dot" style="--h:${e.h}"></span>${e.co.code}</td><td class="gp-hide">${esc(e.co.title)}</td><td><span class="gp-type">${e.type}</span></td><td class="m">${e.slot}</td><td class="m">${e.venue}</td><td class="m gp-hide">${e.co.ltpc}</td><td><span class="gp-pct ${pctCls(v)}">${Math.round(v)}%</span></td></tr>`;
    }).join('')}</tbody></table>`;
  }

  function attHTML() {
    const o = overall();
    const low = TT.entries.filter((e) => pct(e.key) < 75);
    const note = low.length
      ? `<div class="gp-note bad"><b>Debarred risk!</b> ${low.map((e) => e.co.code).join(', ')} ${low.length > 1 ? 'are' : 'is'} below 75%. No FAT hall ticket unless you climb back up — go to class (or find a very good friend).</div>`
      : `<div class="gp-note">VIT’s 75% rule: drop below it in any course and you’re debarred from that course’s FAT. Overall you’re at <b>${o.toFixed(1)}%</b>. On-time arrivals: ${S.onTime} · proxies: ${S.proxies} · caught: ${S.caught}.</div>`;
    return note + `<table class="gp-table"><thead><tr><th>COURSE</th><th class="gp-hide">TITLE</th><th class="gp-hide">TYPE</th><th>ATTENDED</th><th style="width:40%">PROGRESS</th><th>%</th></tr></thead><tbody>${TT.entries.map((e) => {
      const [a, t] = S.att[e.key] || [0, 0], v = pct(e.key), col = v >= 85 ? '#16a34a' : v >= 75 ? '#d97706' : '#dc2626';
      const canMiss = Math.floor(a / 0.75 - t);
      return `<tr><td class="m"><span class="gp-dot" style="--h:${e.h}"></span>${e.co.code}<small class="gp-mt"> ${e.lab ? 'LAB' : 'TH'}</small></td><td class="gp-hide">${esc(e.co.title)}</td><td class="gp-hide"><span class="gp-type">${e.type}</span></td><td class="m">${a} / ${t}</td><td><div class="gp-attbar"><i style="width:${v}%;background:${col}"></i><u></u></div><small style="color:var(--muted);font-size:10.5px">${v < 75 ? `attend ${Math.ceil((0.75 * t - a) / 0.25)} in a row to recover` : `can skip ${Math.max(0, canMiss)} more`}</small></td><td><span class="gp-pct ${pctCls(v)}">${v.toFixed(1)}%</span></td></tr>`;
    }).join('')}</tbody></table>`;
  }

  function foodHTML() {
    const nD = Object.keys(S.dishes).length;
    const outs = [...new Set(foodPlaces.map((p) => p.name))].sort();
    return `<div class="gp-note">Order at any food counter on campus — walk up and press <b>E</b>. ${nD} of ${DISHES.length} dishes tasted · ${Object.keys(S.outlets).length} of ${outs.length} outlets · ${inr(S.spent)} spent.${S.wallet < 300 ? ' <button class="gp-btn primary" data-topup>Ask home for ₹1,000</button>' : ''}</div>
      <div class="gp-pass">${DISHES.map(([id, name, price, , em]) => { const n = S.dishes[id] || 0; return `<div class="gp-stamp ${n ? '' : 'no'}"><span class="em">${em}</span><span><b>${name}</b><small>${n ? 'from ' + inr(price) : '???'}</small></span>${n ? `<span class="n">×${n}</span>` : ''}</div>`; }).join('')}</div>
      <div class="gp-h3">OUTLETS</div><div class="gp-outs">${outs.map((o) => `<span class="${S.outlets[o] ? 'on' : ''}">${esc(o)}${S.outlets[o] ? ' · ' + S.outlets[o] : ''}</span>`).join('')}</div>`;
  }

  const G = { S, nobel, discCount: () => [...ui.discovered].filter((id) => places.some((p) => p.id === id)).length };
  function achHTML() {
    return `<div class="gp-ach">${ACH.map(([id, ic, title, desc, prog]) => {
      const [a, b] = prog(G), done = !!S.ach[id];
      return `<div class="gp-a ${done ? 'done' : ''}"><div class="ic">${ic}</div><div><b>${title}${done ? ' <span style="color:#16a34a">✓</span>' : ''}<em>${Math.min(a, b)} / ${b}</em></b><p>${desc}</p><div class="gp-meter"><i style="width:${(100 * Math.min(a, b)) / b}%"></i></div></div></div>`;
    }).join('')}</div>` + `<div class="gp-h3">NOBEL ROADS WALKED</div><div class="gp-outs">${[...nobel].sort().map((r) => `<span class="${S.roads.includes(r) ? 'on' : ''}">${esc(r)}</span>`).join('')}</div>`;
  }

  function renderTT() {
    if (!TT) buildTimetable();
    $('gp-sem').textContent = `FFCS · ${semName()}`;
    const prog = ui.PROGRAMMES?.find((p) => p[0] === me.prog)?.[1] || me.prog;
    $('gp-who').innerHTML = `<b>${esc(regOf(me))}</b> · ${esc(prog)} · year ${TT.yr} · ${TT.entries.length} components · ${TT.credits} credits`;
    $('gp-tiles').innerHTML = tiles();
    tt.querySelectorAll('#gp-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    const body = $('gp-body');
    body.innerHTML = tab === 'tt' ? gridHTML() + agendaHTML() + courseTable() : tab === 'att' ? attHTML() : tab === 'food' ? foodHTML() : achHTML();
    body.querySelectorAll('.gp-dchips button').forEach((b) => (b.onclick = () => { agendaDay = +b.dataset.d; renderTT(); }));
    body.querySelector('[data-topup]')?.addEventListener('click', () => { topUp(); renderTT(); });
    const hp = hostelPlace();
    const foot = $('gp-foot');
    foot.innerHTML = `<label class="gp-switch ${S.remind ? 'on' : ''}" id="gp-rem"><i></i>Class reminders</label><span class="gp-sp">${S.remind ? 'A class pops up every few minutes. Nothing nags at night.' : 'Reminders off — attend from here.'}</span>
      ${hp ? `<button id="gp-home">Ride home · ${esc(hp.name)}</button>` : ''}<button class="primary" id="gp-go">Go to next class →</button>`;
    $('gp-rem').onclick = () => { S.remind = !S.remind; save(); renderTT(); };
    $('gp-go').onclick = () => { ui.closePanels(); startClass(); };
    if (hp) $('gp-home').onclick = () => { ui.closePanels(); startHome(); };
  }

  // ---------------------------------------------------------------- food
  function menuFor(p) {
    for (const [re, ids] of MENUS) if (re.test(p.name)) return ids;
    const r = rng(hashStr(p.name));
    const mains = ['dosa', 'shawarma', 'paneer', 'vfr', 'gobi', 'c65', 'biryani', 'pbm', 'kothu', 'momos', 'burger', 'fries', 'maggi', 'sandwich', 'parotta'];
    const drinks = ['fls', 'coldcoffee', 'jigar', 'melon', 'chai', 'filter', 'rose', 'lassi'];
    const pick = (a, n) => a.slice().sort(() => r() - 0.5).slice(0, n);
    return [...pick(mains, 7), ...pick(drinks, 4)];
  }
  const priceAt = (p, d) => { const r = rng(hashStr(p.name + d.id)); return Math.max(10, Math.round((d.price * (0.9 + r() * 0.25)) / 5) * 5); };
  let menuPlace = null, lastOrder = '';
  function openMenu(p) {
    menuPlace = p; lastOrder = '';
    renderMenu();
    ui.openPanel('gp-menu');
  }
  function renderMenu() {
    const p = menuPlace; if (!p) return;
    const ids = menuFor(p);
    const visits = S.outlets[p.name] || 0;
    menu.innerHTML = `<button class="x" aria-label="Close">×</button><div class="eyebrow">ORDER · ${p.cat === 'food' ? 'FOOD' : 'CAMPUS FOOD'}</div><h2>${esc(p.name)}</h2>
      <div class="gp-sub">${lastOrder || (visits ? `Visit #${visits + 1}. The counter knows your face.` : 'First time here — passport stamp waiting.')} <span class="gp-veg"></span> veg · <span class="gp-veg nv"></span> non-veg</div>
      <ul>${ids.map((id) => { const d = DISH[id]; const pr = priceAt(p, d); const n = S.dishes[id] || 0; return `<li><span class="em">${d.emoji}</span><span><b><span class="gp-veg ${d.veg ? '' : 'nv'}"></span>${d.name}${n ? `<span class="cnt">×${n}</span>` : ''}</b><small>${d.note}</small></span><span class="pr">${inr(pr)}</span><button data-id="${id}" data-pr="${pr}" ${S.wallet < pr ? 'disabled' : ''}>Order</button></li>`; }).join('')}</ul>
      <div class="gp-mfoot">Wallet <b>${inr(S.wallet)}</b> · spent ${inr(S.spent)}<span style="flex:1"></span>${S.wallet < 300 ? '<button class="gp-btn primary" data-topup>Ask home for ₹1,000</button>' : ''}<button class="gp-btn" data-about>About ${esc(p.short || p.name)}</button></div>`;
    menu.querySelector('.x').onclick = () => ui.closePanels();
    menu.querySelector('[data-about]').onclick = () => ui.openPlace(p);
    menu.querySelector('[data-topup]')?.addEventListener('click', () => { topUp(); renderMenu(); });
    menu.querySelectorAll('li button').forEach((b) => (b.onclick = () => order(p, DISH[b.dataset.id], +b.dataset.pr)));
  }
  function order(p, d, pr) {
    if (S.wallet < pr) { ui.toast('Payment declined', '“Bro, GPay me na?”'); return; }
    const firstDish = !S.dishes[d.id], firstOutlet = !S.outlets[p.name];
    S.wallet -= pr; S.spent += pr; S.orders++;
    S.dishes[d.id] = (S.dishes[d.id] || 0) + 1;
    S.outlets[p.name] = (S.outlets[p.name] || 0) + 1;
    if (/foodys/i.test(p.name)) S.foodys++;
    save();
    const token = 10 + (hashStr(p.name + S.orders) % 190);
    ui.toast(firstDish ? 'Passport stamp · new dish' : firstOutlet ? 'Passport stamp · new outlet' : `Token #${token}`, `${d.emoji} ${d.name} · ${inr(pr)} — ${ORDER_LINES[S.orders % ORDER_LINES.length]}`);
    lastOrder = `<b style="color:var(--ink)">Token #${token}</b> · ${d.name} coming up. ${firstDish ? 'New passport stamp!' : ORDER_LINES[S.orders % ORDER_LINES.length]}`;
    renderMenu(); refreshChip(); checkAch();
  }
  function topUp() {
    S.wallet += 1000; S.topups++; save(); refreshChip();
    const lines = ['Amma: “Already? Eat properly, okay.”', 'Appa: “Is the money for books?” Sure.', '₹1,000 credited. Spend it on dosa, not regret.'];
    ui.toast('Money from home', lines[S.topups % lines.length]);
  }

  // ---------------------------------------------------------------- hostel
  function checkIn(p) {
    const today = dayKey();
    if (S.hostel.last === today) { ui.toast('Already checked in', `${p.name} · streak ${S.hostel.streak}`); return; }
    const y = istDate(); y.setDate(y.getDate() - 1);
    S.hostel.streak = S.hostel.last === dayKey(y) ? S.hostel.streak + 1 : 1;
    S.hostel.best = Math.max(S.hostel.best, S.hostel.streak);
    S.hostel.last = today; S.hostel.total++;
    save();
    const h = ui.hours();
    const late = h >= IN_TIME || h < 5;
    const flav = late ? 'Late entry — your reg number goes in the warden’s register.' : h >= 19 ? 'In before in-time (9:30 pm). The warden nods.' : h < 12 ? 'Back already? Somebody’s bunking.' : 'Afternoon nap unlocked.';
    ui.toast(`Checked in · 🔥 ${S.hostel.streak} day${S.hostel.streak > 1 ? 's' : ''}`, `${p.name}. ${flav}`);
    if (M?.kind === 'home') finish(late ? 'late-home' : 'home');
    refreshChip(); checkAch();
  }

  // ---------------------------------------------------------------- missions
  let M = null; // { kind:'class'|'home', s, place, t, T, d0, state:'go'|'here'|'done' }
  let clock = 0, nextAt = Infinity, started = false, nightToast = '', inTimeWarned = '';

  function cardHTML(k, title, sub, act) {
    return `<div class="gp-row"><div class="m-k">${k}</div><div class="gp-timer" id="gp-timer"></div></div><div class="m-t">${title}</div><div class="m-s" id="gp-msub">${sub}</div><div class="m-bar"><i id="gp-mbar" style="width:100%"></i></div><div class="gp-act">${act}</div>`;
  }
  function showCard(html, cls = '') {
    mission.className = 'mission gp-on ' + cls;
    mission.innerHTML = html;
    mission.hidden = false;
  }
  function hideCard() { mission.hidden = true; mission.className = 'mission'; }

  function startClass(s) {
    if (!TT) buildTimetable();
    s ||= nextSession();
    if (!s) return;
    if (M) abandon(false);
    const place = venuePlace(s.e.venue);
    const d = edgeDist(place, player.pos.x, player.pos.z);
    const T = Math.round(Math.min(300, Math.max(75, 45 + (d * 1.35) / 4.2)) / 5) * 5;
    M = { kind: 'class', s, place, t: T, T, d0: Math.max(1, d), state: 'go' };
    handled.add(sessKey(s));
    ui.setWaypoint(place);
    const v = pct(s.e.key);
    showCard(cardHTML(`NEXT CLASS · ${DAYS[s.day].toUpperCase()} ${hhmm(s.start)}`, `${s.e.co.code} · ${s.slotName} · ${s.e.venue}`,
      `${esc(s.e.co.title)}${s.e.lab ? ' (lab)' : ''}`, `<button data-a="proxy">Skip (proxy?)</button><button data-a="tt">Timetable</button><button class="gp-ghost" data-a="later">Not now</button>`));
    bindCard();
    ui.toast('Make it to class', `${s.e.co.code} at ${s.e.venue}. Follow the gold beam.${v < 75 ? ' Attendance ' + Math.round(v) + '% — debarred risk!' : ''}`);
    tickMission(0);
  }

  function startHome(late) {
    const hp = hostelPlace();
    if (!hp) return;
    if (M) abandon(false);
    const d = edgeDist(hp, player.pos.x, player.pos.z);
    M = { kind: 'home', place: hp, d0: Math.max(1, d), state: 'go', t: 0, T: 0 };
    ui.setWaypoint(hp);
    if (player.mode === 'walk' && d > 120 && player.toggleCycle) player.toggleCycle();
    const h = ui.hours();
    const k = late ? 'PAST IN-TIME · LATE ENTRY' : h >= 19 ? 'HOSTEL IN-TIME · 9:30 PM' : 'RIDE HOME';
    showCard(cardHTML(k, esc(hp.name), '', `<button data-a="tt">Timetable</button><button class="gp-ghost" data-a="later">Not now</button>`));
    bindCard();
    ui.toast(late ? 'Hostel in-time!' : 'Ride home', late ? `It’s past 9:30 pm. Get to ${hp.name} before the warden does the rounds.` : `Follow the gold beam to ${hp.name}${player.mode === 'cycle' ? ' — you’re on your cycle.' : '.'}`);
    tickMission(0);
  }

  function bindCard() {
    mission.querySelectorAll('[data-a]').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const a = b.dataset.a;
      if (a === 'proxy') proxy();
      else if (a === 'tt') openTT('tt');
      else if (a === 'later') abandon(true);
    }));
  }

  function clearOurWaypoint() { if (M && ui.waypoint === M.place) ui.setWaypoint(null); }
  function abandon(user) {
    clearOurWaypoint();
    M = null; hideCard();
    nextAt = clock + (user ? 300 : 150);
  }

  function proxy() {
    if (!M || M.kind !== 'class') return;
    const caught = Math.random() < 0.3;
    finish(caught ? 'caught' : 'proxy');
  }

  function finish(res) {
    if (!M) return;
    const m = M;
    clearOurWaypoint();
    let k = '', t = '', sub = '', cls = 'gp-ok';
    if (m.kind === 'class') {
      const a = S.att[m.s.e.key] || (S.att[m.s.e.key] = [0, 0]);
      a[1]++;
      if (res === 'present' || res === 'proxy') a[0]++;
      if (res === 'present') S.onTime++;
      if (res === 'proxy') S.proxies++;
      if (res === 'caught') S.caught++;
      if (res === 'absent') S.late++;
      const v = pct(m.s.e.key), o = overall();
      const lines = {
        present: ['PRESENT ✓', 'Made it before the faculty closed the door.'],
        proxy: ['PROXY MARKED', 'Your friend said “present sir” in two voices. You owe them a shawarma.'],
        caught: ['CAUGHT!', 'Faculty did a head-count. Absent — and a stern look.'],
        absent: ['MARKED ABSENT', '“Sir, one minute sir…” Door closed. Attendance already uploaded.'],
      }[res];
      k = lines[0]; t = `${m.s.e.co.code} · ${m.s.e.venue}`;
      sub = `${lines[1]} ${m.s.e.co.code} now <b class="gp-pct ${pctCls(v)}">${v.toFixed(1)}%</b> · overall ${o.toFixed(1)}%${v < 75 ? ' · <span class="gp-warn">Debarred risk!</span>' : ''}`;
      cls = res === 'present' || res === 'proxy' ? 'gp-ok' : 'gp-bad';
      ui.toast(k.replace(' ✓', ''), `${m.s.e.co.code} · ${v.toFixed(1)}%${v < 75 ? ' — Debarred risk!' : ''}`);
    } else {
      k = res === 'late-home' ? 'LATE ENTRY' : 'HOME ✓'; t = esc(m.place.name);
      sub = res === 'late-home' ? 'Signed the late register. Tomorrow, leave Foodys earlier.' : `Checked in. Streak 🔥 ${S.hostel.streak}.`;
      cls = res === 'late-home' ? 'gp-bad' : 'gp-ok';
    }
    save();
    M = null;
    showCard(`<div class="gp-row"><div class="m-k">${k}</div></div><div class="m-t">${t}</div><div class="m-s">${sub}</div>`, cls);
    clearTimeout(finish.t);
    finish.t = setTimeout(() => { if (!M) hideCard(); }, 6500);
    nextAt = clock + 150;
    refreshChip(); checkAch();
  }

  function tickMission() {
    if (!M) return;
    const p = player.pos;
    const d = edgeDist(M.place, p.x, p.z);
    const timer = $('gp-timer'), bar = $('gp-mbar'), sub = $('gp-msub');
    if (M.kind === 'class') {
      if (d < 14) { finish('present'); return; }
      if (M.t <= 0) { finish('absent'); return; }
      if (timer) { timer.textContent = mmss(M.t) + ' left'; timer.classList.toggle('hot', M.t < 30); }
      if (bar) { bar.style.width = (100 * M.t) / M.T + '%'; bar.style.background = M.t < 30 ? '#dc2626' : M.t < 60 ? '#d97706' : ''; }
      if (sub) { const v = pct(M.s.e.key); sub.innerHTML = `${esc(M.s.e.co.title)}${M.s.e.lab ? ' (lab)' : ''} · ${fmtD(d)} away · <span class="gp-pct ${pctCls(v)}">${Math.round(v)}%</span>${v < 75 ? ' <span class="gp-warn">Debarred risk!</span>' : ''}`; }
    } else {
      const h = ui.hours();
      const here = d < 16;
      if (here !== (M.state === 'here')) M.state = here ? 'here' : 'go';
      if (timer) timer.textContent = h >= 19 && h < IN_TIME ? 'in ' + Math.max(0, Math.round((IN_TIME - h) * 60)) + ' min' : '';
      if (bar) bar.style.width = Math.max(4, 100 * (1 - Math.min(1, d / M.d0))) + '%';
      if (sub) sub.innerHTML = here ? 'You’re here. Press <b>E</b> at the block to check in.' : `${fmtD(d)} away · streak 🔥 ${S.hostel.streak}${S.hostel.last === dayKey() ? ' · already in today' : ''}`;
    }
  }

  ui.on('arrive', (w) => { if (M && w === M.place && M.kind === 'class') finish('present'); });

  // ---------------------------------------------------------------- achievements
  function unlock(id) {
    if (S.ach[id]) return;
    S.ach[id] = Date.now(); save();
    const a = ACH.find((x) => x[0] === id);
    if (a) setTimeout(() => ui.toast('Achievement unlocked', `${a[1]} ${a[2]}`), 900);
  }
  function checkAch() {
    for (const [id, , , , prog] of ACH) { if (S.ach[id]) continue; const [a, b] = prog(G); if (a >= b) unlock(id); }
  }
  ui.on('discover', () => checkAch());

  // ---------------------------------------------------------------- hooks
  // (not while riding a battery car: E must hop off, even when the car stops next to Foodys)
  const myPrompt = () => {
    const p = ui.interact;
    if (!p || ui.state !== 'play' || ui.vitRiding) return null;
    if (isFood(p)) return `<kbd>E</kbd>Order at ${esc(p.name)}<span class="gp-pr">${inr(S.wallet)}</span>`;
    if (me.hostel && p.id === me.hostel && S.hostel.last !== dayKey()) return `<kbd>E</kbd>Check in · ${esc(p.name)}${S.hostel.streak ? `<span class="gp-pr">🔥 ${S.hostel.streak}</span>` : ''}`;
    return null;
  };
  const myInteract = () => {
    const p = ui.interact;
    if (!p || ui.vitRiding) return false;
    if (isFood(p)) { openMenu(p); return true; }
    if (me.hostel && p.id === me.hostel && S.hostel.last !== dayKey()) { checkIn(p); return true; }
    return false;
  };
  const prevPrompt = ui.promptOverride;
  ui.promptOverride = () => myPrompt() || prevPrompt?.() || null;
  const prevInteract = ui.interactOverride;
  ui.interactOverride = () => myInteract() || !!prevInteract?.();

  const prevActions = ui.placeActions;
  ui.placeActions = (p) => {
    const out = [...(prevActions?.(p) || [])];
    if (isFood(p)) out.push(['Order food', () => openMenu(p), true]);
    if (me.hostel && p.id === me.hostel) {
      const near = edgeDist(p, player.pos.x, player.pos.z) < 30;
      if (near && S.hostel.last !== dayKey()) out.push(['Check in', () => { ui.closePanels(); checkIn(p); }, true]);
      else if (!near) out.push(['Ride home', () => { ui.closePanels(); startHome(); }, true]);
    }
    if (p.short && TT) {
      const mine = TT.entries.filter((e) => e.venue.split(' ')[0] === p.short && byShort[p.short] === p);
      if (mine.length) out.push([`My classes here (${mine.length})`, () => openTT('tt')]);
    }
    return out;
  };

  const prevMini = ui.minimapExtra;
  ui.minimapExtra = (x, p, s) => {
    prevMini?.(x, p, s);
    x.save();
    x.lineWidth = 1.5; x.strokeStyle = '#fff'; x.fillStyle = '#e4572e';
    for (const f of foodPlaces) {
      const a = (f.x - p.x) * s, c = (f.z - p.z) * s;
      if (a * a + c * c > 105 * 105) continue;
      x.beginPath(); x.arc(a, c, 3.4, 0, 6.3); x.fill(); x.stroke();
    }
    const hp = hostelPlace();
    if (hp) {
      let a = (hp.x - p.x) * s, c = (hp.z - p.z) * s; const d = Math.hypot(a, c);
      if (d > 86) { a *= 86 / d; c *= 86 / d; }
      x.fillStyle = '#0f1d3a'; x.strokeStyle = '#f2c14e'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(a, c - 7); x.lineTo(a + 6, c - 1); x.lineTo(a + 6, c + 5); x.lineTo(a - 6, c + 5); x.lineTo(a - 6, c - 1); x.closePath(); x.fill(); x.stroke();
    }
    if (M && ui.waypoint !== M.place) {
      let a = (M.place.x - p.x) * s, c = (M.place.z - p.z) * s; const d = Math.hypot(a, c);
      if (d > 86) { a *= 86 / d; c *= 86 / d; }
      x.strokeStyle = '#1f4aa8'; x.lineWidth = 3; x.beginPath(); x.arc(a, c, 6, 0, 6.3); x.stroke();
    }
    x.restore();
  };

  // handle for other layers / debugging
  ui.gameplay = { state: S, startClass: () => startClass(), startHome, abandon: (user = true) => { if (M) abandon(user); }, openTimetable: openTT, openMenu, finish, get mission() { return M; } };

  ui.on('timetable', () => { if (ui.panelOpen('gp-tt')) ui.closePanels(); else openTT(); });
  ui.on('start', () => {
    buildTimetable(); refreshChip();
    if (!started) { started = true; nextAt = clock + 20; }
  });

  // ---------------------------------------------------------------- per-frame
  let acc = 0, achAcc = 0, wasTour = false;
  const last = { x: player.pos.x, z: player.pos.z };
  const roadDist = {};

  function trackRoads() {
    const p = player.pos;
    const step = Math.hypot(p.x - last.x, p.z - last.z);
    last.x = p.x; last.z = p.z;
    if (step < 0.05 || step > 12) return; // standing still, or a teleport
    let best = null, bd = Infinity;
    for (const rd of world.roadGrid.query(p.x, p.z, 10)) {
      if (!rd.name || !nobel.has(rd.name)) continue;
      const d = distToPolyline(p.x, p.z, rd.pts);
      if (d < rd.w / 2 + 2.5 && d < bd) { bd = d; best = rd.name; }
    }
    if (!best || S.roads.includes(best)) return;
    roadDist[best] = (roadDist[best] || 0) + step;
    if (roadDist[best] >= 25) {
      S.roads.push(best); save();
      const n = S.roads.filter((r) => nobel.has(r)).length;
      ui.toast(`Nobel walk · ${n}/10`, `${best}`);
      checkAch();
    }
  }

  function placeAch(h) {
    const p = player.pos;
    if (!S.ach.lift && sjt && h >= 4 && h < 8 && edgeDist(sjt, p.x, p.z) < 30) unlock('lift');
    if (!S.ach.golden && lake && h >= 17 && h <= 18.2 && edgeDist(lake, p.x, p.z) < 35) unlock('golden');
    if (!S.ach.owl && h >= 0 && h < 4) unlock('owl');
    const C = [['N', p.z < ext.n + 130], ['S', p.z > ext.s - 130], ['E', p.x > ext.e - 130], ['W', p.x < ext.w + 130]];
    for (const [k, ok] of C) if (ok && !S.corners.includes(k)) {
      S.corners.push(k); save();
      ui.toast(`All 4 corners · ${S.corners.length}/4`, { N: 'Northern edge', S: 'Southern edge', E: 'Eastern edge', W: 'Western edge' }[k] + ' of campus');
    }
    checkAch();
  }

  function scheduler(h) {
    if (clock < nextAt || M || player.frozen || ui.tour || !TT) return;
    const today = dayKey();
    const night = h >= 20.5 || h < 5;
    if (night) {
      const hp = hostelPlace();
      const late = h >= IN_TIME || h < 5;
      if (hp && S.hostel.last !== today && nightToast !== today + late) { nightToast = today + late; startHome(late); return; }
      if (!hp && nightToast !== today) { nightToast = today; ui.toast('Day scholar', 'Campus is winding down. The Main Gate is that way — or stay for the stars.'); }
      nextAt = clock + 120; return;
    }
    if (h < 7 || h >= 19.5 || !S.remind) { nextAt = clock + 90; return; }
    startClass();
  }

  return {
    update(dt, f) {
      if (ui.state !== 'play') return;
      clock += dt;
      if (M?.kind === 'class' && !player.frozen) M.t -= dt;
      acc += dt; achAcc += dt;
      if (acc >= 0.25) {
        acc = 0;
        trackRoads();
        if (M) tickMission();
        // the campus tour just finished (ui.tour went null): give the player a minute before the first class pops up
        if (ui.tour) wasTour = true;
        else if (wasTour) { wasTour = false; nextAt = Math.max(nextAt, clock + 60); }
        scheduler(f.hours);
        // hostel in-time flavour as 9:30 pm approaches / passes
        const today = dayKey();
        if (f.hours >= 21 && f.hours < IN_TIME && me.hostel && S.hostel.last !== today && inTimeWarned !== today + 'a') { inTimeWarned = today + 'a'; ui.toast('Hostel in-time', `9:30 pm in-time in ${Math.round((IN_TIME - f.hours) * 60)} min. Wardens don’t do “one minute sir”.`); }
      }
      if (achAcc >= 1) { achAcc = 0; placeAch(f.hours); refreshChip(); }
    },
  };
}
