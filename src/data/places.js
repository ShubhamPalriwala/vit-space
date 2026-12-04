// Curated knowledge layered on top of OpenStreetMap footprints: what each place is called on campus, how tall it is,
// how it looks, what the sign on it says and a line or two about it. Keys are OSM ids (w = way, r = relation).
// Heights and façades are stylised; footprints are real. Facts (floors, names, dates, who lives where) come from
// vit.ac.in building and hostel pages and OSM tags; anything we could not verify is kept generic on purpose.

// Façade vocabulary: see facade() in world/textures.js for the knobs (win, stripe, panel, brick, grit…). Colours are
// matched to photos of the real blocks (sources listed in the comment above each hero style).
export const STYLES = {
  academic: { wall: '#ece3cf', trim: '#b9ab8e', glass: '#4f7895', floor: 3.8, bay: 3.6 },
  academicBlue: { wall: '#e9e6df', trim: '#8fa2b3', glass: '#2f5d86', floor: 3.8, bay: 3.2 },
  glass: { wall: '#d7dde2', trim: '#f2f2ef', glass: '#244f78', floor: 3.9, bay: 2.4, curtain: true },
  // TT: white terraced floors with dark ribbon windows, broken every ~18 m by full-height grey shafts with slit windows
  tt: { wall: '#eeece6', trim: '#f6f5f1', band: '#f7f6f2', glass: '#2b3540', frame: '#46505b', floor: 3.8, bay: 4.5, win: 'ribbon', wh: 0.46, mullions: 4, stripe: { n: 4, color: '#56606c', w: 0.42, win: true } },
  // SJT: cream walls, paired grey-framed windows punched into the wall (not a glass box)
  sjt: { wall: '#ecdfc2', trim: '#e2d4b6', glass: '#39434d', frame: '#8a9198', floor: 3.9, bay: 3.6, win: 'pair', ww: 0.3, wh: 0.44, gap: 0.05, wy: 0.24 },
  // PRP: white bands and long blue-grey windows, with grey-clad bays
  prp: { wall: '#f1f0eb', trim: '#e4e3de', band: '#f6f6f2', glass: '#35587c', frame: '#d9dcdf', floor: 3.8, bay: 4.2, win: 'ribbon', wh: 0.44, mullions: 4, stripe: { n: 4, color: '#9097a0', w: 1, win: true } },
  heritage: { wall: '#f1e6cf', trim: '#a8794d', glass: '#5c4c3a', floor: 4.2, bay: 4.2 },
  // MB (Dr. M.G.R. Block): buff walls, paired dark windows between shallow pilasters
  mb: { wall: '#ead6ae', trim: '#dcc69c', glass: '#303b47', frame: '#a8946c', floor: 4.2, bay: 4.2, win: 'pair', ww: 0.26, wh: 0.5, gap: 0.08, stripe: { n: 2, color: '#e2cda3', w: 0.14 } },
  // SMV: cream, deep-set paired windows in a strict grid
  smv: { wall: '#eddcb6', trim: '#e0cda6', glass: '#2d3237', frame: '#5e5444', floor: 3.8, bay: 4.0, win: 'pair', ww: 0.24, wh: 0.5, gap: 0.04, reveal: true },
  // Periyar library: granite-grit cladding with full-width dark glass bands on every floor
  library: { wall: '#dccdb0', trim: '#ece7dc', band: '#eeeae2', glass: '#27313b', frame: '#8e9196', floor: 4.2, bay: 4.0, win: 'band', wh: 0.7, mullions: 3, grit: true, stripe: { n: 4, color: '#dccdb0', w: 0.9, win: false } },
  // Anna Auditorium: a blank cream box with pilasters (the deep roof overhang is added in landmarks.js)
  auditorium: { wall: '#ece4d2', trim: '#e2dccd', glass: '#3a3a3a', floor: 4.4, bay: 4.4, win: 'none' },
  // MGB (Gandhi Block): white concrete volumes, exposed-brick infill panels, big glazing
  mgb: { wall: '#f1f0ec', trim: '#e5e4df', band: '#f4f3ef', glass: '#3a4752', frame: '#c9ccce', floor: 4.2, bay: 4.6, win: 'ribbon', wh: 0.56, mullions: 2, brick: { n: 3, at: 1, color: '#a8513a' } },
  // the curved security building west of the Main Gate: white frame with terracotta panels
  gatehouse: { wall: '#f1efe9', trim: '#e2dfd6', glass: '#3a3a3a', floor: 4.0, bay: 2.6, win: 'none', panel: { n: 1, at: 0, color: '#c4733b', w: 0.5 } },
  // older men's hostel blocks: buff walls, taupe stair-core piers with slit windows, small punched windows under chajjas
  hostel: { wall: '#e9d9b8', trim: '#d6c4a0', glass: '#3e3934', frame: '#8b7a60', floor: 3.2, bay: 3.4, win: 'punched', ww: 0.42, wh: 0.5, chajja: true, stripe: { n: 4, color: '#b49c80', w: 0.62, win: true } },
  hostelPink: { wall: '#efd9cf', trim: '#bf8f7c', glass: '#5d4b44', floor: 3.2, bay: 3.4, balcony: true },
  hostelNew: { wall: '#e7e4dd', trim: '#9aa6ad', glass: '#3e5566', floor: 3.2, bay: 3.2, balcony: true },
  // the newest MH towers (S, T): white with tan panels around the window columns
  hostelTower: { wall: '#f2f0eb', trim: '#e4e0d8', glass: '#3a434c', frame: '#e8e5de', floor: 3.2, bay: 3.0, win: 'punched', ww: 0.34, wh: 0.48, wy: 0.24, panel: { n: 2, at: 1, color: '#d3b083', w: 0.78 } },
  shop: { wall: '#f0e2bf', trim: '#7b5b3a', glass: '#3d3328', floor: 3.4, bay: 3.0, shutter: true },
  utility: { wall: '#cfc8b8', trim: '#9c9484', glass: '#505050', floor: 3.4, bay: 4.0 },
  stadium: { wall: '#d6d0c2', trim: '#7f8c99', glass: '#3a4a58', floor: 3.0, bay: 4.0 },
  construction: { wall: '#9a958c', trim: '#6e6a62', glass: '#2f2f2f', floor: 3.6, bay: 4.0, bare: true },
  house: { wall: '#e9dcc4', trim: '#a48660', glass: '#4b4034', floor: 3.2, bay: 3.2 },
};

// category: academic | hostel-men | hostel-women | food | sports | services | landmark
// `sign: ''` means "no big façade sign" (small shops whose POI already gets a shop board from props.js).
export const PLACES = {
  // ---- Academic blocks
  r21134208: { name: 'Technology Tower', short: 'TT', cat: 'academic', levels: 8, style: 'tt', sign: '', porch: false, terrace: { step: 2.9, from: 1, inset: 0.45 }, desc: 'TT — ground plus seven floors in the middle of campus, home to SELECT, SENSE, SAS and SSL. Ambedkar Auditorium and Shakespeare Gallery on the ground floor, VOC Gallery on the 2nd, Kamaraj Auditorium on the 7th. The TT xerox shop is claustrophobic, and the queue before a CAT runs an hour.' },
  r20995799: { name: 'Silver Jubilee Tower', short: 'SJT', cat: 'academic', levels: 9, style: 'sjt', sign: 'SILVER JUBILEE TOWER', signBack: '#e6d8ba', porch: false, desc: 'SJT, opened on 29 September 2009 for VIT’s 25th year. Ground plus eight floors of SCOPE and SCORE classrooms and labs, the Homi Bhabha (4th), Sarojini Naidu (6th) and Bhagat Singh (8th) galleries, Domino’s on the ground floor, and lift queues that turn an 8 a.m. class on the 8th floor into cardio.' },
  r14938176: { name: 'Main Building', short: 'MB', alt: 'Dr. M.G.R. Block', cat: 'academic', levels: 4, style: 'mb', sign: '', porch: false, desc: 'MB, officially the Dr. M.G.R. Block after the statue unveiled here in 1998. The Chancellor’s office, admissions and finance, the Channa Reddy Auditorium on the ground floor, Rajaji Hall on the 2nd, and a garden courtyard in the middle.' },
  r20994538: { name: 'G. D. Naidu Block', short: 'GDN', cat: 'academic', levels: 3, style: 'academic', sign: 'G.D. NAIDU BLOCK', desc: 'GDN, named after the “Edison of India”. Workshops, labs and classrooms, a canteen next door, and xerox counters along its edge. The pillar marking VIT’s 40 years went up nearby in January 2025.' },
  r20827200: { name: 'Sir M. Visvesvaraya Block', short: 'SMV', alt: 'The Hexagon', cat: 'academic', levels: 3, style: 'smv', sign: '', roofSign: true, desc: 'SMV, nicknamed “the Hexagon” for its shape, opened in 1998. Mostly chemistry and biotech labs (SBST), with courtyards that trap the noon sun.' },
  w370764917: { name: 'CDMM Building', short: 'CDMM', cat: 'academic', levels: 4, style: 'academicBlue', sign: 'CDMM', desc: 'Centre for Disaster Mitigation and Management — opened in 2006. Classrooms, research labs and quiet corridors beside some of the best-kept lawns on campus.' },
  w1542862452: { name: 'Pearl Research Park', short: 'PRP', cat: 'academic', levels: 9, style: 'prp', sign: 'PEARL RESEARCH PARK', desc: 'PRP — lower ground plus G+7 floors and over ten lakh sq ft, opened by Chief Minister M. K. Stalin in February 2023. Lettered wings A to F around a courtyard (“the PRP maze” — students draw annotated maps), agriculture labs on the 5th and 6th floors, and a ten-minute walk to MB that everyone underestimates.' },
  w741165347: { name: 'Mahatma Gandhi Block', short: 'MGB', alt: 'Gandhi Block', cat: 'academic', levels: 4, style: 'mgb', sign: 'MAHATMA GANDHI BLOCK', desc: 'The Gandhi Block (2019) beyond PRP — home to the School of Architecture (V-SPARC) and the School of Design (V-SIGN), studios around courtyards, the Era Sezhiyan Auditorium and an IGBC Platinum green rating.' },
  w93175156: { name: 'Periyar E.V.R. Central Library', short: 'Library', cat: 'academic', levels: 6, style: 'library', sign: 'PERIYAR EVR CENTRAL LIBRARY', signAt: 'low', desc: 'The central library: six floors, biometric entry, open till 12:30 a.m. on weekdays. Silent floors upstairs, CAT-week crowds downstairs, and the coolest air-conditioning on campus in April.' },
  w1548342976: { name: 'Anna Auditorium', short: 'Anna Audi', cat: 'landmark', levels: 3, style: 'auditorium', sign: '', porch: false, desc: 'Anna Audi — about 1,800 seats under one vaulted roof. Convocations, club inductions, Riviera rehearsals and every guest lecture you were made to attend.' },
  w93175045: { name: 'C.S. Hall', short: 'CS Hall', cat: 'academic', levels: 2, style: 'heritage', sign: 'C.S. HALL', desc: 'A hall beside Anna Audi, used for workshops, club events and the odd placement talk.' },
  w1432256650: { name: 'TT Annexe', short: 'TT Annexe', cat: 'academic', levels: 3, style: 'academicBlue', sign: 'TT ANNEXE', desc: 'The annexe to Technology Tower, listed in TT’s own floor directory. Small, easy to miss, and somehow always where your lab is.' },
  w93127404: { name: 'Estates Office & CTS', short: 'Estates', cat: 'services', levels: 2, style: 'utility', sign: 'ESTATES OFFICE · CTS', desc: 'Estates and the Centre for Technical Support — where you go when the hostel Wi-Fi gives up.' },
  w1558831284: { name: 'Ruby Tower (under construction)', short: 'Ruby Tower', cat: 'academic', levels: 6, style: 'construction', sign: '', desc: 'A new block still rising. Cranes, scaffolding and the occasional site engineer in a white helmet.' },
  w1543934177: { name: 'Pre-Clinical Research Lab', short: 'Pre-Clinical', cat: 'academic', levels: 2, style: 'academic', desc: 'Research labs on the eastern edge of the academic zone.' },

  // ---- Services, gates and landmarks
  w370765052: { name: 'Health Centre', short: 'Health Centre', cat: 'services', levels: 2, style: 'academic', sign: 'HEALTH CENTRE', desc: 'The campus health centre: doctors on call, a 24-hour pharmacy and an ambulance on standby. Also the source of every medical-leave certificate during CAT season.' },
  r21227412: { name: 'VIT Guest House', short: 'Guest House', cat: 'services', levels: 3, style: 'heritage', sign: 'GUEST HOUSE', desc: 'Where parents stay on admission day, and visiting professors on every other day.' },
  w1555145366: { name: 'Main Gate', short: 'Main Gate', cat: 'landmark', levels: 1, style: 'gatehouse', sign: '', porch: false, desc: 'The main entrance on Katpadi Road. Face-scan turnstiles on the pedestrian side, a guard checking parcels in the sun, and delivery riders waiting outside for “the guy in 2nd year”. Show your ID. Every time.' },
  w1530184785: { name: 'Gate 3', short: 'Gate 3', alt: 'Ladies’ Hostel Entry', cat: 'landmark', levels: 1, style: 'utility', sign: '', desc: 'Gate 3, the Ladies’ Hostel entry on Katpadi Road (OSM still calls the booth “3A Gate”; the official map doesn’t). Limra, Tara Maa and Aunty’s mess are across the road, which is the whole point of walking out of it.' },
  w93175159: { name: 'Shopping Complex', short: 'Shops', alt: 'Indian Bank · Post Office · AllMart', cat: 'services', levels: 2, style: 'shop', sign: 'SHOPPING COMPLEX', desc: 'The row west of GDN by Gate 2A: the Indian Bank branch, a post office, the AllMart supermarket and a barber, with the Trendset gym in the same building. Where every fresher opens the bank account the hostel form asks for.' },
  w1544710223: { name: 'Indian Bank ATM', short: 'ATM', cat: 'services', levels: 1, style: 'utility', sign: '', desc: 'An Indian Bank ATM kiosk near SJT. The queue is longest the day after pocket money arrives.' },
  w1552515794: { name: 'Parcel Locker', short: 'Lockers', cat: 'services', levels: 1, style: 'utility', sign: '', desc: 'An Amazon parcel locker by PRP. Your order is here; your OTP is somewhere in your inbox.' },
  w149736856: { name: 'Balaji Book Stores', short: 'Balaji', alt: 'Balaji Stationery', cat: 'services', levels: 1, style: 'shop', sign: 'BALAJI BOOK STORES', desc: 'Balaji Stationery, south of the tracks by the TT subway and just west of LH C. Lab manuals, record notebooks, graph sheets, 10% off Classmate notebooks, and the calculators that are actually allowed in exams.' },
  w1549728988: { name: 'Kamdar Opticians', short: 'Optical Store', cat: 'services', levels: 1, style: 'shop', sign: '', desc: 'The “Optical Store” on the official campus map, just west of TT — for when the projector text gets blurry.' },
  w1545712000: { name: 'Saravana Medical', cat: 'services', levels: 1, style: 'shop', sign: '', desc: 'A pharmacy near the ladies’ hostels: ORS, Dolo and band-aids.' },
  w1550345545: { name: 'Saravana Pharmacy', cat: 'services', levels: 1, style: 'shop', sign: '', desc: 'The men’s-hostel pharmacy, busiest the week the weather turns.' },
  w1544026580: { name: 'Shalini Footcare And Services', cat: 'services', levels: 1, style: 'shop', sign: '', desc: 'Shoe and chappal repair near K Block. A broken strap fixed while you wait.' },
  w1548342973: { name: 'Samsung', short: 'Samsung Store', cat: 'services', levels: 1, style: 'shop', sign: '', desc: 'The Samsung store at SMV, beside Amul and the sugarcane-juice stall — chargers, cables and earphones.' },
  w1259736225: { name: 'Chota Dhobi Laundry Services', short: 'Chota Dhobi', cat: 'services', levels: 1, style: 'shop', sign: 'CHOTA DHOBI', desc: 'Chota Dhobi (CDLS) beside the MH Office and Enzo. Drop the bag, take a token, collect it folded (not ironed). 44 washes a year — about one a week — and the akka at the counter keeps the register.' },
  w1095528305: { name: 'VIT Agri Clinic', short: 'Agri Clinic', cat: 'services', levels: 1, style: 'utility', sign: 'VIT AGRI CLINIC', desc: 'The agriculture school’s clinic near the southern farms.' },
  w1540383299: { name: 'R Block Water Treatment & Fire Pump Room', short: 'R Block WTP', cat: 'services', levels: 1, style: 'utility', sign: '', desc: 'Water treatment, hydro-pneumatic and fire pumps that keep R Block’s eighteen floors in water.' },
  w1542821782: { name: 'Hydro Pneumatic System Room', short: 'Pump Room', cat: 'services', levels: 1, style: 'utility', sign: '', desc: 'The pumps that push water up the MH towers. Listen for the hum.' },

  // ---- Food
  w93175238: { name: 'Foodys', short: 'Foodys', cat: 'food', levels: 1, style: 'shop', canopy: true, sign: 'FOODYS', desc: 'Foodys — the open-air food court between SMV and the lake, on Greenos Passway. The campus’s living room: birthday celebrations, cricket-final screenings, dance-crew practice, and after 7 p.m., couples in the darker corners. (There is a second one at SJT.)' },
  w556538992: { name: 'Food Court', short: 'TT Food Court', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'The food court beside TT — one of VIT’s three main canteens. Dosa between classes, chai between dosa.' },
  w556538993: { name: 'Food Court', short: 'TT Food Court', cat: 'food', levels: 1, style: 'shop', sign: '' },
  w556538991: { name: 'Food Court', short: 'TT Food Court', cat: 'food', levels: 1, style: 'shop', sign: '' },
  w556538990: { name: 'DC Bakery', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'The bakery counter at the TT food court. Puffs, cake slices and a crowd that is always bigger than the shop.' },
  w1555145364: { name: 'GDN Canteen', short: 'GDN Canteen', cat: 'food', levels: 1, style: 'shop', sign: 'CANTEEN', desc: 'The main canteen by the AllMart gate (Gate 2A): unlimited veg meals for ₹72, hygienic, a 5–15 minute wait, and sold out by about 1:20 p.m.' },
  w1277831744: { name: 'Chillout Plaza', short: 'Chillout', cat: 'food', levels: 2, style: 'shop', sign: 'CHILLOUT PLAZA', desc: 'The food strip among the newer men’s blocks. Late-night dosa, cold coffee and arguments about the IPL.' },
  w1540521852: { name: 'Enzo', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'Enzo, by the MH Office and the shuttle stop: fried-chicken burgers, puffs, eggs and Pepsi Black, at prices that get their own Reddit threads. Amul protein products if they haven’t sold out.' },
  w1540521851: { name: 'Just Bake', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'Just Bake, opposite Enzo near D Block, opened on 31 October 2025: ₹20 chocolate tarts, ₹35 donuts and chicken puffs, chilli cheese toast, and death-by-chocolate cake at 11:59 p.m.' },
  w1550345554: { name: 'One Food World', short: 'OFW', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'One Food World — OFW — at the far west end of MH by A and H blocks. Best food on campus by consensus: pizza with real cheese, crispy wings, shawarma three ways. No delivery, so the queue is the price.' },
  w1543127073: { name: 'Quick Bites', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'Quick Bites, between R and M blocks. Snacks for the walk to the shuttle.' },
  w1543127074: { name: 'Srinivasan General Stores', cat: 'services', levels: 1, style: 'shop', sign: '', desc: 'A general store kiosk by the P/Q blocks — buckets, locks and biscuits.' },
  w1548342974: { name: 'Amul', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'The main Amul parlour at SMV, next to Greenos: ice cream, and Amul protein lassi that sells out before you get there.' },
  w1548342971: { name: 'Apples Fruit Zone', short: 'Juice Shop', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'The “Juice Shop” on the official map, between the Library and SMV — fresh juice and fruit bowls for the healthy half-hour after a gym session.' },
  w1544710221: { name: 'Nescafe', short: 'Nescafé (SJT)', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'The Nescafé kiosk on the north side of SJT. Cold coffee, then class. UPI only — they will not take your card.' },
  w1557664104: { name: 'Convenience Store', cat: 'services', levels: 1, style: 'shop', sign: '', desc: 'A small store by the ladies’-hostel gate.' },
  w1572005880: { name: 'Convenience Store', cat: 'services', levels: 1, style: 'shop', sign: '' },

  // ---- Sports
  w741164862: { name: 'Outdoor Stadium', short: 'Stadium', cat: 'sports', levels: 2, style: 'stadium', sign: 'OUTDOOR STADIUM', desc: 'The 400 m track, the football pitch and the galleries — Riviera’s pro-shows happen here, and so does every morning jog.' },
  w669208236: { name: 'Men’s Hostel Indoor Stadium', short: 'MH Indoor', cat: 'sports', levels: 3, style: 'stadium', sign: 'INDOOR STADIUM', desc: 'Badminton, table tennis and the gym. Busy from 6 p.m. to curfew.' },
  w265902945: { name: 'Women’s Indoor Sports Hall', short: 'LH Indoor', cat: 'sports', levels: 2, style: 'stadium', sign: 'WOMEN’S INDOOR SPORTS', desc: 'Indoor courts and a gym for the ladies’ hostels.' },

  // ---- Men's hostels (north of the road). Block names from VIT's Men's Hostel contact list.
  r21239227: { name: 'MH A Block', alt: 'Albert Einstein Block', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'A BLOCK', desc: 'A Block, named after Albert Einstein. One of the older men’s blocks near the courts.' },
  w1117413508: { name: 'B Block (Ladies’)', alt: 'Swami Vivekananda Block · ex-MH B', cat: 'hostel-women', levels: 8, style: 'hostel', sign: 'B BLOCK', desc: 'Swami Vivekananda Block — MH B until July 2025, when it became a ladies’ hostel. Same building, new gate rules.' },
  w741164860: { name: 'MH B Annexe', alt: 'Swami Vivekananda – B Annex', cat: 'hostel-men', levels: 6, style: 'hostel', sign: 'B ANNEXE' },
  r21239226: { name: 'MH C Block', alt: 'Rabindranath Tagore Block', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'C BLOCK', desc: 'C Block, named after Rabindranath Tagore.' },
  r21358623: { name: 'MH D Block', alt: 'Nelson Mandela Block', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'D BLOCK', desc: 'D Block, named after Nelson Mandela.' },
  w556539018: { name: 'MH D Annexe', alt: 'Nelson Mandela – D Annex', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'D ANNEXE' },
  r21358622: { name: 'MH E Block', alt: 'Sir C. V. Raman Block', cat: 'hostel-men', levels: 5, style: 'hostel', sign: 'E BLOCK', desc: 'E Block, named after Sir C. V. Raman. Enzo and Just Bake are a short walk away.' },
  w556539007: { name: 'MH F Block', alt: 'Ramanujam Block', cat: 'hostel-men', levels: 9, style: 'hostel', sign: 'F BLOCK', desc: 'F Block, named after the mathematician Srinivasa Ramanujan.' },
  r21358621: { name: 'MH G Block', alt: 'Socrates Block', cat: 'hostel-men', levels: 6, style: 'hostel', sign: 'G BLOCK', desc: 'G Block, named after Socrates. Expect philosophy at 2 a.m.' },
  w556538998: { name: 'MH H Block', alt: 'John F. Kennedy Block', cat: 'hostel-men', levels: 10, style: 'hostel', sign: 'H BLOCK', desc: 'One of the X-shaped twins (VIT lists both under John F. Kennedy). Four wings, one lift lobby, endless corridors.' },
  w556538997: { name: 'MH J Block', alt: 'John F. Kennedy Block', cat: 'hostel-men', levels: 10, style: 'hostel', sign: 'J BLOCK', desc: 'H Block’s X-shaped twin, a short walk from the indoor stadium. Food Park is downstairs.' },
  r21136438: { name: 'MH K Block', alt: 'Dr. Sarvepalli Radhakrishnan Block', cat: 'hostel-men', levels: 10, style: 'hostel', sign: 'K BLOCK', desc: 'K Block, named after Dr. Sarvepalli Radhakrishnan.' },
  r21136437: { name: 'MH K/L Mess Block', cat: 'hostel-men', levels: 4, style: 'hostel', sign: 'MESS', desc: 'The big block between K and L with dining halls, plus Food Mall, Foodcry and a Nescafe counter on the ground floor.' },
  r21136436: { name: 'MH L Block', alt: 'Netaji Subhas Chandra Bose Block', cat: 'hostel-men', levels: 10, style: 'hostel', sign: 'L BLOCK', desc: 'L Block, named after Netaji Subhas Chandra Bose.' },
  r21109571: { name: 'MH M Block', alt: 'Quaid-e-Millat Muhammed Ismail Block', cat: 'hostel-men', levels: 11, style: 'hostelNew', sign: 'M BLOCK', desc: 'M Block, named after Quaid-e-Millat Muhammed Ismail. A regular block that many first-years call home.' },
  w1540238549: { name: 'MH M Annexe', alt: 'Quaid-e-Millat – M Annex', cat: 'hostel-men', levels: 4, style: 'hostelNew', sign: 'M ANNEXE' },
  r21109570: { name: 'MH N Block', alt: 'Charles Darwin Block', cat: 'hostel-men', levels: 11, style: 'hostel', sign: 'N BLOCK', desc: 'N Block, named after Charles Darwin. Street Bites is at its foot.' },
  w1539926098: { name: 'MH P Block', alt: 'Sardar Patel Block', cat: 'hostel-men', levels: 6, style: 'hostelNew', sign: 'P BLOCK', desc: 'P Block, named after Sardar Patel. Darling, the PR Caterers messes and an Indian Bank ATM are all inside — you never have to leave.' },
  r21111598: { name: 'MH Q Block', alt: 'Atal Bihari Vajpayee Block', cat: 'hostel-men', levels: 14, style: 'hostelNew', sign: 'Q BLOCK', desc: 'Q Block, the deluxe tower named after Atal Bihari Vajpayee, opened in March 2019. AC rooms and a long view over campus.' },
  r21116787: { name: 'MH R Block', alt: 'Muthamizh Arignar Kalaignar M. Karunanidhi Block', cat: 'hostel-men', levels: 19, style: 'hostelNew', sign: 'R BLOCK', desc: 'R Block — ground plus eighteen floors and room for over 1,300 students, the tallest hostel on campus. Opened by Chief Minister M. K. Stalin in February 2023.' },
  w1432256652: { name: 'LH S Block', alt: 'Abdul Kalam Block · ex-MH S', cat: 'hostel-women', levels: 14, style: 'hostelTower', sign: 'S BLOCK', desc: 'S Block, named after Dr. A. P. J. Abdul Kalam — a men’s deluxe tower until March 2026, now LH “S block” for about 2,000 girls. It is fenced off from the MH side, and residents walk to class through the PRP tunnel.' },
  w1432256651: { name: 'MH T Block', alt: 'Jagadish Chandra Bose Block', cat: 'hostel-men', levels: 14, style: 'hostelTower', sign: 'T BLOCK', desc: 'T Block, named after Jagadish Chandra Bose, at the far north-east of MH. Its twin, S Block, went to the ladies in 2026; the shuttle from Chillout Plaza still turns round between them.' },

  // ---- Ladies' hostels. The 2017–18 LH newsletter lists Indira Gandhi, Kalpana Chawla, Mother Teresa, Jhansi Rani,
  // Ida Scudder and Suu Kyi; later blocks are G, H and J (Sarojini Naidu) plus RG Tower.
  r21161420: { name: 'LH C Block', alt: 'Mother Teresa Block', cat: 'hostel-women', levels: 8, style: 'hostelPink', sign: 'C BLOCK', desc: 'LH C (Mother Teresa Block), between TT and the tracks — close to class, with the “fun hostel life” reputation. Balaji Stationery and the medical shop are at the corner.' },
  r21161419: { name: 'LH D Block', alt: 'Jhansi Rani Block', cat: 'hostel-women', levels: 8, style: 'hostelPink', sign: 'D BLOCK', desc: 'LH D (Jhansi Rani Block), named after Rani Lakshmibai of Jhansi. Along with C, the closest walk to TT.' },
  r21145439: { name: 'LH E Block', alt: 'Ida Scudder Block', cat: 'hostel-women', levels: 8, style: 'hostelPink', sign: 'E BLOCK', desc: 'LH E (Ida Scudder Block), named after the founder of CMC Vellore.' },
  r21145438: { name: 'LH E Annex', alt: 'Ida Scudder – E Annex', cat: 'hostel-women', levels: 8, style: 'hostelPink', desc: 'The annex to E Block, between E and F.' },
  r21145440: { name: 'LH F Block', alt: 'Suu Kyi Block', cat: 'hostel-women', levels: 9, style: 'hostelPink', sign: 'F BLOCK', desc: 'LH F (Suu Kyi Block), next door to SJT, with the LH Office at its door — the shortest walk to a SCOPE lab on campus. F has its own Chota Dhobi, and wardens who dress-code you at the gate.' },
  r20992887: { name: 'LH A Block', cat: 'hostel-women', levels: 7, style: 'hostelPink', sign: 'A BLOCK', desc: 'One of the two old ladies’ blocks by Gate 3 and Foodys.' },
  w370766286: { name: 'LH B Block', cat: 'hostel-women', levels: 7, style: 'hostelPink', sign: 'B BLOCK', desc: 'Old, non-AC and affectionately called “jail”. Gate 3 and Foodys are both two minutes away, which helps.' },
  w1095528323: { name: 'LH G Block', cat: 'hostel-women', levels: 17, style: 'hostelNew', sign: 'G BLOCK', desc: 'One of the seventeen-floor ladies’ towers by Gate 3A: far from class, clean washrooms, a good gym. The G mess was once “goated”; a 2026 food-poisoning outbreak ended that.' },
  w1095528324: { name: 'LH H Block', cat: 'hostel-women', levels: 17, style: 'hostelNew', sign: 'H BLOCK', desc: 'G Block’s seventeen-floor neighbour by the southern gate.' },
  w1557664366: { name: 'LH J Block', alt: 'Sarojini Naidu Block', cat: 'hostel-women', levels: 17, style: 'hostelNew', sign: 'J BLOCK', desc: 'The Sarojini Naidu Block: seventeen floors in five clusters, 982 AC beds, plus its own gym, swimming pool and amphitheatre.' },

  // ---- Unnamed OSM footprints identified from the official Students' Welfare campus map (vit.ac.in/files/Campus-Map.jpg)
  w1544710212: { name: 'SJT Foodys', short: 'SJT Foodys', cat: 'food', levels: 1, style: 'shop', canopy: true, sign: 'SJT FOODYS', desc: 'The second Foodys, on the south-east side of SJT by Gate 11A and the bike parking. Very crowded, very messy — food everywhere, even on the floor — and always full between classes.' },
  w1544710222: { name: 'Domino’s', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'The Domino’s on the west side of SJT’s ground floor — it was Papa John’s before. Delivers to the hostels, in about an hour; the pizzas are rarely round.' },
  w1552511970: { name: 'Madras Café', cat: 'food', levels: 1, style: 'shop', sign: '', desc: 'A South-Indian café by Gate 5 and MGB, on the path from PRP. Filter coffee for the architecture students who haven’t slept.' },
  w1543934178: { name: 'PRP Annex', short: 'PRP Annex', alt: 'Office of Students’ Welfare', cat: 'services', levels: 3, style: 'academic', sign: 'PRP ANNEX', desc: 'The annex east of PRP that houses the SW (Students’ Welfare) office — clubs, chapters, event permissions, and the office that publishes the official campus map.' },
  w1095528321: { name: 'CBMR', cat: 'academic', levels: 2, style: 'academicBlue', sign: 'CBMR', desc: 'CBMR, south of the lake by LH J. Freshers keep asking where it is on the map; now you know.' },
  w93175157: { name: 'Central Store', cat: 'services', levels: 2, style: 'shop', sign: 'CENTRAL STORE', desc: 'The Central Store beside the GDN Canteen at Gate 2A — lab coats, stationery and the things the hostel shop is out of.' },
};

// Hostel blocks the player can call home on the welcome screen.
export const HOSTELS = Object.entries(PLACES)
  .filter(([, p]) => p.cat?.startsWith('hostel') && !/Mess|Annexe/.test(p.name))
  .map(([id, p]) => ({ id, name: p.name }));

// Notes for unnamed areas and point features (keyed by OSM name), used by the place card.
export const AREA_NOTES = {
  // areas
  'VIT Lake': 'The lake south of TT — fenced off and closed for years now. It is a recycled-water reservoir (high pH, and on bad days you can smell it), with aerator fountains and a service boat. A view point, nothing else: the benches face it from behind the railing.',
  'Running Track': 'The 400 m track inside the outdoor stadium. Riviera’s athletics finals happen here.',
  'MH Swimming Pool': 'The men’s hostel pool. Lanes fill up fast after 5 p.m.',
  'SJT Ground': 'SJT Ground — the “Induction Venue” on the official map. Every freshers’ induction happens here (follow the signs from Gate 11), and it is the rumoured site of the next new block.',
  'Kalpana Chawla Ground': 'KC Lawn, named after the astronaut, just inside the Main Gate under the big national flag. “The most scenic place in VIT”: the Riviera marathon finishes here, graVITas telescope nights happen here, and so do graduation photos.',
  Greenos: 'Greenos, the shaded open space between Foodys, Amul and the lake. Events, Friendship Day “at SMV Portico and Greenos”, and the lost-and-found landmark everyone gives.',
  Woodys: 'Woodys Parking — a cemented lot between Anna Auditorium and TT. It was a hangout until it shut a month after reopening post-COVID; now it holds cars, two-wheelers, 400 litres of rainwater in the monsoon, and the Riviera and graVITas food stalls.',
  'TT Fountain Garden': 'The garden in front of Technology Tower, with the fountain everyone takes their first-day photo at.',
  'TT Basketball Court': 'Floodlit hoops next to TT. Pickup games start the minute the last lab ends.',
  'TT Volleyball Court': 'The sand-and-net corner beside TT’s basketball court.',
  'MH Basketball Court': 'The men’s-hostel court, busiest after dinner.',
  'MH Tennis Courts': 'Tennis courts among the men’s hostels.',
  'MH Volleyball Court': 'Volleyball by the MH courts. The ball always ends up on the road.',
  'Anna Audi Tennis Court': 'Tennis courts beside Anna Auditorium.',
  'Anna Audi Basketball Court 1': 'One of the floodlit courts next to Anna Audi.',
  'Anna Audi Basketball Court 2': 'One of the floodlit courts next to Anna Audi.',
  'Anna Audi Volleyball Court': 'The volleyball court in the Anna Audi sports strip.',
  'Sewage Treatment Plant 4': 'One of VIT’s sewage treatment plants.',
  'Sewage Treatment Plant 5': 'One of VIT’s sewage treatment plants.',
  'Sewage Treatment Plant 6': 'One of VIT’s sewage treatment plants.',
  '3MLD Sewage Treatment Plant': 'A three-million-litres-a-day treatment plant on the south-east edge.',
  // points
  'Main Gate Fountain': 'The fountain just inside the main gate. Your parents took a photo here on admission day. You know they did.',
  'Thiruvalluvar Statue': 'Thiruvalluvar, the Tamil poet-saint who wrote the Thirukkural, seated near the men’s hostels.',
  Enzo: 'Enzo, by the MH Office and the shuttle stop: fried-chicken burgers, puffs, eggs and Pepsi Black, at prices that get their own Reddit threads.',
  'Sanjay Shop (Benzo)': 'The other MH store, a few steps from Enzo.',
  'Food Park': 'Food Park at the foot of MH J Block — chicken noodles, and open late.',
  Darling: 'A food counter inside P Block.',
  'Darling SPL Mess': 'Darling’s special mess in P Block.',
  'PR Caterers': 'A P Block mess run by PR Caterers.',
  'PR Caterers Special Mess': 'PR Caterers’ special mess in P Block.',
  'Street Bites': 'The N Block shop: chicken puffs (₹25) that are nearly as good as M Block’s. Nearly.',
  'Liv Cafeteria': 'The cafeteria inside PRP, for coffee between research meetings.',
  'Sri Sabari Caterers': 'A canteen counter in PRP.',
  'Just Bake': 'Just Bake, opposite Enzo, opened on 31 October 2025: ₹20 chocolate tarts, ₹35 donuts and chicken puffs.',
  'Apples Fruit Zone': 'The “Juice Shop” on the official map, between the Library and SMV.',
  Amul: 'The main Amul parlour at SMV: ice cream and Amul protein lassi that sells out fast.',
  Nescafe: 'One of four Nescafé kiosks: north of SJT (cold coffee, UPI only), behind the Library (the “special Maggi”, and where the footpath to MH starts), between MH K and L, and by R Mart.',
  'Food Mall': 'The food mall in the K/L mess block.',
  Foodcry: 'A fast-food counter in the K/L mess block.',
  Canteen: 'The GDN Canteen by the AllMart gate: unlimited veg meals for ₹72, sold out by about 1:20 p.m.',
  'All Maart': 'AllMart, the main supermarket at Gate 2A — the only fruit on campus, and a bill worth checking twice.',
  'RG Mart': 'R Mart on the official map — the convenience store next to MH D Annex.',
  'Indian Bank': 'Indian Bank, VIT’s campus bank: the branch is in the shopping complex west of GDN, with ATMs dotted across campus.',
  'HDFC Bank': 'An HDFC Bank ATM at GDN.',
  'Ganga Xerox': 'Xerox, printouts and spiral binding — the night before every record submission. Nothing on campus prints after about 7:30 p.m.',
  'Little Shop': 'A xerox-and-stationery counter at GDN.',
  'PS General Stores And Copier Shop': 'Stationery, xerox and snacks at H Block.',
  'Shanti Stationery Store': 'Pens, files and lab coats inside PRP.',
  'Saravana Pharmacy': 'The men’s-hostel pharmacy.',
  'Saravana Medical': 'A pharmacy near the ladies’ hostels.',
  'Kamdar Opticians': 'The Optical Store on the official map, just west of TT.',
  'Style 632': 'Style 632, the MH salon near H and J blocks: about ₹200 a cut, and reviews you should read first. 632 is Vellore’s PIN-code prefix.',
  'Eagle Hairdresser': 'A barber in the shopping complex west of GDN.',
  'The Bright Fabric Care': 'The “Paid Laundry” on the official map, next to the MH Office — for when your 44 Chota Dhobi washes run out.',
  'Chotta Dhobi': 'A Chota Dhobi counter at P Block. Drop the bag, keep the token.',
  'Karthick Driving School': 'Learner’s-licence season starts here.',
  'Shalini Footcare And Services': 'Shoe and chappal repair.',
  Samsung: 'The Samsung store at SMV, next to Amul.',
  'NSS Office': 'The National Service Scheme office in GDN — blood camps, village visits and tree planting.',
  'Automotive Research Centre': 'VIT’s automotive research centre in GDN.',
  'Hydro Pneumatic System': 'The pumps that keep water flowing up the MH towers.',
  'J Block lift': 'The lift lobby of the Sarojini Naidu (J) Block.',
};

// Display names for OSM areas whose campus name differs from the OSM tag.
export const AREA_NAMES = {
  Woodys: 'Woodys Parking',
  'Kalpana Chawla Ground': 'KC Lawn',
  'SJT Ground': 'SJT Ground (Induction Venue)',
};

// Point places that are not OSM features, positioned from the official Students' Welfare campus map
// (vit.ac.in/files/Campus-Map.jpg, aligned to our OSM frame by an affine fit on 42 matched buildings, ~6 m RMS after
// local correction) and from r/Vit. `model` tells details.js / landmarks.js what to build there:
//   kiosk  — a free-standing stall facing the nearest path · front — a shop front on the nearest façade (of `on`)
//   cart   — a juice cart · cabin — a small service hut · cycles — a cycle-rent rack · gate — a numbered gate arch
//   sign   — a standing name board · shop — a single-storey shop on the kerb (outside the walls) · none — just the place
export const EXTRA_PLACES = [
  // ---- around SJT (east side, by Gate 11A)
  { id: 'x-lassi-house', name: 'Lassi House', cat: 'food', x: 449, z: 60, desc: 'Lassi House, north-east of SJT. Sweet, salt or mango; the shop next door is now Margeritaly. Somebody once claimed they found a free blade in theirs.', model: { type: 'kiosk', sub: 'LASSI · MILKSHAKES', bg: '#fff4d6', fg: '#a4262c', awning: ['#a4262c', '#fff4d6'] } },
  { id: 'x-hs-foods', name: 'HS Foods', cat: 'food', x: 466, z: 104, desc: 'HS Foods on the east side of SJT — snacks for the gap between a lab and a lift queue.', model: { type: 'kiosk', sub: 'SNACKS · JUICES', bg: '#1f6f4a', fg: '#ffffff', awning: ['#1f6f4a', '#f4efe6'] } },
  { id: 'x-namma-chai', name: 'Namma Chai', cat: 'food', x: 461, z: 125, desc: 'Namma Chai, on the east edge of SJT by Gate 11A — tea, and the landmark every lost-and-found post gives.', model: { type: 'kiosk', sub: 'TEA · COFFEE · BUN', bg: '#f2b632', fg: '#3a1f0b', awning: ['#7a3b16', '#f2b632'] } },
  { id: 'x-sjt-biometrics', name: 'Biometrics (SJT)', short: 'Biometrics', cat: 'services', x: 458, z: 146, desc: 'The biometric booth by SJT: the face-scan machine that knows when you skipped.', model: { type: 'cabin', sub: 'FACE SCAN · ATTENDANCE', bg: '#12305e', fg: '#ffffff' } },
  // ---- SMV, Library, Anna Audi
  { id: 'x-sugarcane', name: 'Sugarcane Juice', cat: 'food', x: -218, z: 283, desc: 'The sugarcane-juice stall at SMV between Amul and the Samsung store: a crusher, a pile of cane, ginger and lime, and a cup that is gone in three sips.', model: { type: 'cart', sub: 'FRESH · GINGER · LIME', bg: '#3f8f3a', fg: '#ffffff' } },
  { id: 'x-mobile-repair', name: 'Mobile & Watch Repair', cat: 'services', x: -403, z: 193, desc: 'The mobile-and-watch repair shop next to Creation Lab, near Anna Auditorium. Cracked screens, dead batteries, and straps.', model: { type: 'kiosk', sub: 'SCREENS · BATTERIES · STRAPS', bg: '#2b2b2b', fg: '#f2c14e', awning: ['#2b2b2b', '#f2c14e'] } },
  { id: 'x-tt-xerox', name: 'TT Xerox', cat: 'services', x: -142, z: 140, desc: 'The xerox shop at TT: claustrophobic, an hour’s queue before a CAT, and queue-cutters who should know better. Seniors go elsewhere.', model: { type: 'front', on: 'Technology Tower', sub: 'PRINTOUTS · SPIRAL BINDING', bg: '#ffd23f', fg: '#1d1d1d' } },
  // ---- GDN row (Gate 2A)
  { id: 'x-gdn-general', name: 'General Store (GDN)', short: 'General Store', cat: 'services', x: -561, z: 202, desc: 'The general store on GDN’s shop row: biscuits, buckets, locks and lab coats.', model: { type: 'front', on: 'G. D. Naidu Block', board: 'GENERAL STORE', sub: 'GDN', bg: '#1f6fb2', fg: '#ffffff' } },
  { id: 'x-gdn-aavin', name: 'Aavin (GDN)', short: 'Aavin', cat: 'food', x: -563, z: 221, desc: 'The Aavin milk-products stall on GDN’s shop row: flavoured milk, curd, ice cream and the state co-op’s famous milk peda.', model: { type: 'front', on: 'G. D. Naidu Block', board: 'AAVIN', sub: 'MILK · CURD · ICE CREAM', bg: '#e9f2fb', fg: '#0b5aa6' } },
  { id: 'x-gdn-lassi', name: 'Lassi Shop (GDN)', short: 'Lassi Shop', cat: 'food', x: -556, z: 234, desc: 'The lassi shop on GDN’s row, for after the ₹72 meals at the canteen.', model: { type: 'front', on: 'G. D. Naidu Block', board: 'LASSI SHOP', bg: '#fff4d6', fg: '#a4262c' } },
  { id: 'x-city-union', name: 'City Union Bank', cat: 'services', x: -606, z: 283, desc: 'City Union Bank’s VIT branch near the Health Centre (Indian Bank is the other one, at AllMart). Campus runs on UPI; cash is “really rare”.', model: { type: 'cabin', board: 'CITY UNION BANK', sub: 'VIT BRANCH · ATM', bg: '#7a1f2b', fg: '#ffffff', w: 4.2 } },
  // ---- men's hostels
  { id: 'x-aavin-tea', name: 'Aavin Tea Stall', cat: 'food', x: 104, z: -63, desc: 'The Aavin tea stall by MH K Block and subway S2: tea in a paper cup and a bun for the walk to class.', model: { type: 'kiosk', board: 'AAVIN TEA STALL', sub: 'TEA · MILK · BUN', bg: '#e9f2fb', fg: '#0b5aa6', awning: ['#0b5aa6', '#f4efe6'] } },
  { id: 'x-m-puff', name: 'M Block Puff Counter', short: 'M Block Puffs', cat: 'food', x: 414, z: -110, desc: 'The M Block shop and its legendary ₹22 chicken puff — often sold out, always a crowd. Paneer and veg puffs for the rest of us; better than N Block’s ₹25 one, says everyone at M.', model: { type: 'front', on: 'MH M Block', board: 'M BLOCK SHOP', sub: 'CHICKEN PUFF ₹22', bg: '#c0392b', fg: '#ffffff' } },
  { id: 'x-k-shop', name: 'K Block Shop', cat: 'food', x: 112, z: -52, desc: 'The K Block shop: chicken puffs that rank with M Block’s, plus the usual hostel-shop wall of biscuits.', model: { type: 'front', on: 'MH K Block', board: 'K BLOCK SHOP', sub: 'PUFFS · SNACKS · GROCERIES', bg: '#e86a1f', fg: '#ffffff' } },
  { id: 'x-q-shawarma', name: 'Q Block Shawarma', cat: 'food', x: 405, z: -215, desc: 'The Q Block shop’s shawarma has a cult following (“hate everyone who hates Q block shawarma”). Q Block is also home to Proodle, the paid night mess.', model: { type: 'front', on: 'MH Q Block', board: 'Q BLOCK SHAWARMA', sub: 'ROLLS · PLATES · NIGHT MESS', bg: '#6d2e8c', fg: '#ffffff' } },
  { id: 'x-cycle-chillout', name: 'Cycle Rent (Chillout Plaza)', short: 'Cycle Rent', cat: 'services', x: 487, z: -144, desc: 'The cycle-rent stand by Chillout Plaza and M Annex. There is none near H, J, A or B blocks, and students keep asking for one.', model: { type: 'cycles' } },
  { id: 'x-cycle-tracks', name: 'Cycle Rent (by the tracks)', short: 'Cycle Rent', cat: 'services', x: 386, z: -9, desc: 'The cycle-rent stand on the south bank of the railway, between subways S2 and S1.', model: { type: 'cycles' } },
  { id: 'x-parcel', name: 'Parcel Pickup Point', cat: 'services', x: 501, z: -31, desc: 'The parcel pickup point south of the tracks near subway S1. Amazon, Flipkart and every other app’s boxes end up here; bring the OTP and your ID card.', model: { type: 'cabin', board: 'PARCEL PICKUP POINT', sub: 'SHOW OTP + ID CARD', bg: '#232f3e', fg: '#ff9900', w: 5 } },
  // ---- numbered gates (Main Gate is in landmarks.js)
  { id: 'x-gate-1a', name: 'Gate 1A', cat: 'landmark', x: -529.5, z: 409, desc: 'Gate 1A on Katpadi Road, west of the Main Gate by the Chief Security Office — where delivery riders wait with your order.', model: { type: 'gate', num: 'GATE 1A', dir: [-0.035, 1], half: 3.4 } },
  { id: 'x-gate-2a', name: 'Gate 2A', cat: 'landmark', x: -649.6, z: 164.3, desc: 'Gate 2A, the AllMart gate on the west road: the GDN Canteen, Central Store and AllMart are right inside.', model: { type: 'gate', num: 'GATE 2A', dir: [1, 0.02], half: 3.9 } },
  { id: 'x-gate-3', name: 'Gate 3', alt: 'Ladies’ Hostel Entry', cat: 'landmark', x: -170.5, z: 479, osm: 'w1530184785', desc: 'Gate 3, the Ladies’ Hostel entry. The freshers’ route to the LH road starts here.', model: { type: 'gate', num: 'GATE 3', sub: 'LADIES HOSTEL ENTRY', dir: [-0.23, 0.97], half: 3.3 } },
  { id: 'x-gate-3a', name: 'Gate 3A', cat: 'landmark', x: -42, z: 514, desc: 'Gate 3A, a pedestrian gate on Katpadi Road beside LH G and H. Walkers only, ID card out.', model: { type: 'gate', num: 'GATE 3A', dir: [0, 1], half: 1.8 } },
  { id: 'x-gate-5', name: 'Gate 5', cat: 'landmark', x: 871, z: -89.6, desc: 'Gate 5 by MGB and Madras Café, on the far east side of campus.', model: { type: 'gate', num: 'GATE 5', dir: [-1, 0.05], half: 3.4 } },
  { id: 'x-gate-11', name: 'Gate 11', alt: 'Men’s Hostel Entry', cat: 'landmark', x: 400, z: 606, desc: 'Gate 11, the Men’s Hostel entry on Katpadi Road. Freshers follow the road north to SJT Ground (the induction venue), then subway S1 to MH.', model: { type: 'gate', num: 'GATE 11', sub: 'MENS HOSTEL ENTRY', dir: [0.11, -0.99], half: 3.4 } },
  { id: 'x-gate-11a', name: 'Gate 11A', cat: 'landmark', x: 451.5, z: 170, desc: 'Gate 11A, where the road from Gate 11 meets SJT — Namma Chai, SJT Foodys and the bike parking are all here.', model: { type: 'gate', num: 'GATE 11A', dir: [0.34, -0.94], half: 3.4 } },
  // ---- open spaces
  { id: 'x-park-mb', name: 'Park opposite MB', cat: 'landmark', x: -360, z: 327, desc: 'The lawn across from the Main Building. Voted, unofficially, “best place to lie down”.', model: { type: 'none' } },
  { id: 'x-vit-fields', name: 'VIT Fields', cat: 'sports', x: 732, z: -157, desc: 'VIT Fields, the open green east of MH P and Q, between subway S1 and Gate 5.', model: { type: 'sign', board: 'VIT FIELDS', bg: '#2a6f3a', fg: '#ffffff' } },
  { id: 'x-hill-temple', name: 'Hill Temple', cat: 'landmark', x: 60, z: -960, outside: true, desc: 'The little hill with a white temple on top, behind the Outdoor Stadium and outside the wall — visible from the hostel balconies, and reachable (they say) through the villages and some barbed wire.', model: { type: 'none' } },
  // ---- just outside the Main Gate and Gate 3 (Katpadi Road)
  { id: 'x-bus-stand', name: 'Bus Stand', alt: 'Katpadi Road', cat: 'services', x: -412, z: 436, outside: true, desc: 'The bus stand across Katpadi Road from the Main Gate: buses to Katpadi junction and the new bus stand, and the auto drivers who would rather you didn’t take one.', model: { type: 'busstand', face: [0.264, -0.965] } },
  { id: 'x-auto-stand', name: 'Auto Stand', cat: 'services', x: -521, z: 433, outside: true, desc: 'The auto stand outside the Main Gate: yellow-black autos on TN 23 plates, ₹300+ to Katpadi, no meter, and a well-documented dislike of Rapido.', model: { type: 'sign', board: 'AUTO STAND', sub: 'TN 23 · KATPADI · NEW BUS STAND', bg: '#f2c40f', fg: '#1b1b1b' } },
  { id: 'x-mamu', name: 'Mamu Galli', cat: 'food', x: -454, z: 452, outside: true, desc: 'The little lane beside the bus stand opposite the Main Gate: a roll shop, a tea stall and “mamu”, who is tipped ₹10. Busiest after 7 p.m.', model: { type: 'mamu', lane: [-0.348, 0.937] } },
  { id: 'x-akansha', name: 'Akansha’s Green Kitchen', cat: 'food', x: -472, z: 437, outside: true, desc: 'Akansha’s Green Kitchen, right opposite the Main Gate.', model: { type: 'front', board: 'AKANSHA’S GREEN KITCHEN', sub: 'PURE VEG', bg: '#2a8f3a', fg: '#ffffff' } },
  { id: 'x-dosart', name: 'Dosart', cat: 'food', x: -190.6, z: 495.3, outside: true, desc: 'Dosart, opposite Gate 3. Dosas, as the name promises.', model: { type: 'shop', face: [0.24, -0.971], sub: 'DOSA · MEALS', bg: '#f2c14e', fg: '#3a1f0b' } },
  { id: 'x-limra', name: 'Limra', cat: 'food', x: -202.6, z: 492.3, outside: true, desc: 'Limra, near the 3rd gate: double-egg chicken rolls, club burgers and chicken pasta, with a lot of oil. Watch out for the “food donation” scam outside.', model: { type: 'shop', face: [0.24, -0.971], sub: 'ROLLS · BURGERS · PASTA', bg: '#c0392b', fg: '#ffffff' } },
  { id: 'x-tara-maa', name: 'Tara Maa', cat: 'food', x: -211.6, z: 490.1, outside: true, desc: 'Tara Maa, near the 3rd gate: North Indian, garlic naan and cream paneer. Not on the delivery apps, so you walk.', model: { type: 'shop', face: [0.24, -0.971], sub: 'NORTH INDIAN', bg: '#e86a1f', fg: '#ffffff' } },
  { id: 'x-hangout', name: 'HangOut', cat: 'food', x: -220.6, z: 487.9, outside: true, desc: 'HangOut, one of the cafés in the row opposite Gate 3.', model: { type: 'shop', face: [0.24, -0.971], sub: 'CAFE', bg: '#1f6fb2', fg: '#ffffff' } },
  { id: 'x-auntys-mess', name: 'Aunty’s Mess', cat: 'food', x: -142.9, z: 508.3, outside: true, desc: 'Aunty’s mess near the 3rd gate: parotta with chicken gravy, the cure for a bad mess week.', model: { type: 'shop', face: [0.269, -0.963], sub: 'PAROTTA · MEALS', bg: '#f4efe6', fg: '#7a1f2b' } },
];
