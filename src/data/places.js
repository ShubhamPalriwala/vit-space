// Curated knowledge layered on top of OpenStreetMap footprints: what each place is called on campus, how tall it is,
// how it looks, what the sign on it says and a line or two about it. Keys are OSM ids (w = way, r = relation).
// Heights and façades are stylised; footprints are real.

export const STYLES = {
  academic: { wall: '#ece3cf', trim: '#b9ab8e', glass: '#4f7895', floor: 3.8, bay: 3.6 },
  academicBlue: { wall: '#e9e6df', trim: '#8fa2b3', glass: '#2f5d86', floor: 3.8, bay: 3.2 },
  glass: { wall: '#d7dde2', trim: '#f2f2ef', glass: '#244f78', floor: 3.9, bay: 2.4, curtain: true },
  sjt: { wall: '#efe9dc', trim: '#ffffff', glass: '#1d4569', floor: 3.9, bay: 2.6, curtain: true },
  prp: { wall: '#e6e1d6', trim: '#c9c2b2', glass: '#3a5f7d', floor: 3.8, bay: 3.0, curtain: true },
  heritage: { wall: '#f1e6cf', trim: '#a8794d', glass: '#5c4c3a', floor: 4.2, bay: 4.2 },
  hostel: { wall: '#efe2c3', trim: '#c8a971', glass: '#6c5b46', floor: 3.2, bay: 3.4, balcony: true },
  hostelPink: { wall: '#efd9cf', trim: '#bf8f7c', glass: '#5d4b44', floor: 3.2, bay: 3.4, balcony: true },
  hostelNew: { wall: '#e7e4dd', trim: '#9aa6ad', glass: '#3e5566', floor: 3.2, bay: 3.2, balcony: true },
  shop: { wall: '#f0e2bf', trim: '#7b5b3a', glass: '#3d3328', floor: 3.4, bay: 3.0, shutter: true },
  utility: { wall: '#cfc8b8', trim: '#9c9484', glass: '#505050', floor: 3.4, bay: 4.0 },
  stadium: { wall: '#d6d0c2', trim: '#7f8c99', glass: '#3a4a58', floor: 3.0, bay: 4.0 },
  construction: { wall: '#9a958c', trim: '#6e6a62', glass: '#2f2f2f', floor: 3.6, bay: 4.0, bare: true },
  house: { wall: '#e9dcc4', trim: '#a48660', glass: '#4b4034', floor: 3.2, bay: 3.2 },
};

// category: academic | hostel-men | hostel-women | food | sports | services | landmark
export const PLACES = {
  r21134208: { name: 'Technology Tower', short: 'TT', cat: 'academic', levels: 7, style: 'academicBlue', sign: 'TECHNOLOGY TOWER', desc: 'TT — the face of VIT. Seven floors of classrooms, labs and the long corridors where every first-year gets lost at least once. The fountain garden out front is where half of campus waits for the other half.' },
  r20995799: { name: 'Silver Jubilee Tower', short: 'SJT', cat: 'academic', levels: 11, style: 'sjt', sign: 'SILVER JUBILEE TOWER', desc: 'SJT, opened for VIT’s 25th year. Blue glass, eleven floors, and lift queues that make an 8 a.m. class in SJT 8th floor a genuine cardio session.' },
  r14938176: { name: 'Main Building', short: 'MB', cat: 'academic', levels: 4, style: 'heritage', sign: 'MAIN BUILDING', desc: 'MB — the original block that started it all in 1984. Admin offices, the Chancellor’s office and the busiest notice boards on campus.' },
  r20994538: { name: 'G. D. Naidu Block', short: 'GDN', cat: 'academic', levels: 5, style: 'academic', sign: 'G.D. NAIDU BLOCK', desc: 'GDN, named after the “Edison of India”. Mechanical and civil labs, plus a stream of shops and xerox counters tucked along its western edge.' },
  r20827200: { name: 'Sir M. Visvesvaraya Block', short: 'SMV', cat: 'academic', levels: 5, style: 'academic', sign: 'SIR M. VISVESVARAYA BLOCK', desc: 'SMV — octagonal, airy and home to electrical and electronics labs. Its central courtyard is a sun trap at noon.' },
  w370764917: { name: 'CDMM Building', short: 'CDMM', cat: 'academic', levels: 4, style: 'academicBlue', sign: 'CDMM', desc: 'Centre for Disaster Mitigation and Management. Quiet corridors, research labs and some of the best-kept lawns on campus.' },
  w1542862452: { name: 'Pearl Research Park', short: 'PRP', cat: 'academic', levels: 9, style: 'prp', sign: 'PEARL RESEARCH PARK', desc: 'PRP — the newest academic giant, with interlocking hexagonal wings. Research centres, startup incubation and labs that hum all night.' },
  w741165347: { name: 'Mahatma Gandhi Block', short: 'MGB', cat: 'academic', levels: 10, style: 'glass', sign: 'MAHATMA GANDHI BLOCK', desc: 'MGB on the eastern edge. Large lecture galleries, a glass front, and the long walk from the men’s hostels that everyone underestimates.' },
  w93175156: { name: 'Periyar E.V.R. Central Library', short: 'Library', cat: 'academic', levels: 4, style: 'heritage', sign: 'PERIYAR E.V.R. CENTRAL LIBRARY', desc: 'The central library. Silent floors upstairs, CAT-week crowds downstairs, and the coolest air-conditioning on campus in April.' },
  w1548342976: { name: 'Anna Auditorium', short: 'Anna Audi', cat: 'landmark', levels: 3, style: 'heritage', sign: 'ANNA AUDITORIUM', desc: 'Anna Audi — convocations, Riviera pro-shows rehearsals, club inductions and every guest lecture you were made to attend.' },
  w93175045: { name: 'C.S. Hall', short: 'CS Hall', cat: 'academic', levels: 2, style: 'heritage', sign: 'C.S. HALL', desc: 'A seminar hall beside Anna Audi, used for workshops, club events and the odd placement talk.' },
  w93127404: { name: 'Estates Office & CTS', short: 'Estates', cat: 'services', levels: 2, style: 'utility', sign: 'ESTATES OFFICE · CTS', desc: 'Estates and the Centre for Technical Support — where you go when the hostel Wi-Fi gives up.' },
  w370765052: { name: 'Health Centre', short: 'Health Centre', cat: 'services', levels: 2, style: 'academic', sign: 'HEALTH CENTRE', desc: 'The campus health centre, open around the clock. Also the source of every medical leave certificate during CAT season.' },
  w93175238: { name: 'Foodys', short: 'Foodys', cat: 'food', levels: 1, style: 'shop', canopy: true, sign: 'FOODYS', desc: 'Foodys — the open-air food court between SMV and the library. Shawarma, juice, maggi and a seat under the trees if you are lucky.' },
  w1277831744: { name: 'Chillout Plaza', short: 'Chillout', cat: 'food', levels: 2, style: 'shop', sign: 'CHILLOUT PLAZA', desc: 'The men’s-hostel food strip. Late-night dosa, cold coffee and arguments about the IPL.' },
  w741164862: { name: 'Outdoor Stadium', short: 'Stadium', cat: 'sports', levels: 2, style: 'stadium', sign: 'OUTDOOR STADIUM', desc: 'The 400 m track, the football pitch and the galleries where Riviera’s sports events and every morning jogger end up.' },
  w669208236: { name: 'Men’s Hostel Indoor Stadium', short: 'MH Indoor', cat: 'sports', levels: 3, style: 'stadium', sign: 'INDOOR STADIUM', desc: 'Badminton, table tennis and the gym. Busy from 6 p.m. to curfew.' },
  w265902945: { name: 'Women’s Indoor Sports Hall', short: 'LH Indoor', cat: 'sports', levels: 2, style: 'stadium', sign: 'WOMEN’S INDOOR SPORTS', desc: 'Indoor courts and a gym for the ladies’ hostels.' },
  w1558831284: { name: 'Ruby Tower (under construction)', short: 'Ruby Tower', cat: 'academic', levels: 6, style: 'construction', sign: '', desc: 'A new academic block still rising. Cranes, scaffolding and the occasional site engineer in a white helmet.' },
  w1543934177: { name: 'Pre-Clinical Research Lab', short: 'Pre-Clinical', cat: 'academic', levels: 2, style: 'academic', desc: 'Research labs on the eastern edge of the academic zone.' },
  r21227412: { name: 'VIT Guest House', short: 'Guest House', cat: 'services', levels: 3, style: 'heritage', sign: 'GUEST HOUSE', desc: 'Where parents stay on admission day, and visiting professors on every other day.' },
  w1555145366: { name: 'Main Gate', short: 'Main Gate', cat: 'landmark', levels: 1, style: 'heritage', desc: 'The main entrance on Katpadi Road. Show your ID. Every time.' },
  w149736856: { name: 'Balaji Book Stores', short: 'Balaji', cat: 'services', levels: 1, style: 'shop', sign: 'BALAJI BOOK STORES', desc: 'Lab manuals, record notebooks, graph sheets and the calculators that are actually allowed in exams.' },
  w1095528305: { name: 'VIT Agri Clinic', short: 'Agri Clinic', cat: 'services', levels: 1, style: 'utility', sign: 'VIT AGRI CLINIC', desc: 'The agriculture school’s clinic near the southern farms.' },

  // ---- Men's hostels (north of the road)
  r21239227: { name: 'MH A Block', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'A BLOCK' },
  w1117413508: { name: 'MH B Block', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'B BLOCK' },
  w741164860: { name: 'MH B Annexe', cat: 'hostel-men', levels: 6, style: 'hostel', sign: 'B ANNEXE' },
  r21239226: { name: 'MH C Block', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'C BLOCK' },
  r21358623: { name: 'MH D Block', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'D BLOCK' },
  w556539018: { name: 'MH D Annexe', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'D ANNEXE' },
  r21358622: { name: 'MH E Block', cat: 'hostel-men', levels: 8, style: 'hostel', sign: 'E BLOCK' },
  w556539007: { name: 'MH F Block', alt: 'Ramanujan Block', cat: 'hostel-men', levels: 9, style: 'hostel', sign: 'F BLOCK' },
  r21358621: { name: 'MH G Block', cat: 'hostel-men', levels: 9, style: 'hostel', sign: 'G BLOCK' },
  w556538998: { name: 'MH H Block', cat: 'hostel-men', levels: 10, style: 'hostel', sign: 'H BLOCK', desc: 'One of the X-shaped twins. Four wings, one lift lobby, endless corridors.' },
  w556538997: { name: 'MH J Block', cat: 'hostel-men', levels: 10, style: 'hostel', sign: 'J BLOCK', desc: 'H Block’s X-shaped twin, a short walk from the indoor stadium.' },
  r21136438: { name: 'MH K Block', cat: 'hostel-men', levels: 10, style: 'hostel', sign: 'K BLOCK' },
  r21136437: { name: 'MH K/L Mess Block', cat: 'hostel-men', levels: 4, style: 'hostel', sign: 'MESS' },
  r21136436: { name: 'MH L Block', cat: 'hostel-men', levels: 10, style: 'hostel', sign: 'L BLOCK' },
  r21109571: { name: 'MH M Block', cat: 'hostel-men', levels: 11, style: 'hostelNew', sign: 'M BLOCK' },
  w1540238549: { name: 'MH M Annexe', cat: 'hostel-men', levels: 4, style: 'hostelNew', sign: 'M ANNEXE' },
  r21109570: { name: 'MH N Block', cat: 'hostel-men', levels: 11, style: 'hostelNew', sign: 'N BLOCK' },
  w1539926098: { name: 'MH P Block', cat: 'hostel-men', levels: 10, style: 'hostelNew', sign: 'P BLOCK' },
  r21111598: { name: 'MH Q Block', cat: 'hostel-men', levels: 14, style: 'hostelNew', sign: 'Q BLOCK', desc: 'Q Block — fourteen floors of AC rooms and a view over SJT ground.' },
  r21116787: { name: 'MH R Block', alt: 'Muthamizh Arignar Kalaignar M. Karunanidhi Block', cat: 'hostel-men', levels: 18, style: 'hostelNew', sign: 'R BLOCK', desc: 'R Block, the tallest hostel on campus at eighteen floors.' },
  w1432256652: { name: 'MH S Block', cat: 'hostel-men', levels: 14, style: 'hostelNew', sign: 'S BLOCK' },
  w1432256651: { name: 'MH T Block', cat: 'hostel-men', levels: 14, style: 'hostelNew', sign: 'T BLOCK' },

  // ---- Ladies' hostels
  r21161420: { name: 'LH Mother Teresa Block', cat: 'hostel-women', levels: 8, style: 'hostelPink', sign: 'MOTHER TERESA BLOCK' },
  r21161419: { name: 'LH Jhansi Rani Block', cat: 'hostel-women', levels: 8, style: 'hostelPink', sign: 'JHANSI RANI BLOCK' },
  r21145439: { name: 'LH Ida Scudder Block', cat: 'hostel-women', levels: 8, style: 'hostelPink', sign: 'IDA SCUDDER BLOCK' },
  r21145438: { name: 'LH Annexe Block', cat: 'hostel-women', levels: 8, style: 'hostelPink' },
  r21145440: { name: 'LH Suu Kyi Block', cat: 'hostel-women', levels: 9, style: 'hostelPink', sign: 'SUU KYI BLOCK' },
  r20992887: { name: 'LH A Block', cat: 'hostel-women', levels: 8, style: 'hostelPink', sign: 'A BLOCK' },
  w370766286: { name: 'LH B Block', cat: 'hostel-women', levels: 8, style: 'hostelPink', sign: 'B BLOCK' },
  w1095528323: { name: 'LH G Block', cat: 'hostel-women', levels: 17, style: 'hostelNew', sign: 'G BLOCK', desc: 'One of the two seventeen-floor ladies’ towers near the southern gate.' },
  w1095528324: { name: 'LH H Block', cat: 'hostel-women', levels: 17, style: 'hostelNew', sign: 'H BLOCK' },
  w1557664366: { name: 'LH J Block', cat: 'hostel-women', levels: 12, style: 'hostelNew', sign: 'J BLOCK' },
};

// Hostel blocks the player can call home on the welcome screen.
export const HOSTELS = Object.entries(PLACES)
  .filter(([, p]) => p.cat?.startsWith('hostel') && !/Mess|Annexe/.test(p.name))
  .map(([id, p]) => ({ id, name: p.name }));

// Notes for unnamed areas and point features, used by the place card.
export const AREA_NOTES = {
  'VIT Lake': 'The lake behind TT. Egrets in the morning, couples on the benches by evening, and the best sunset spot on campus.',
  'Running Track': 'The 400 m track inside the outdoor stadium. Riviera’s athletics finals happen here.',
  'MH Swimming Pool': 'The men’s hostel pool. Lanes fill up fast after 5 p.m.',
  'SJT Ground': 'The open ground between SJT and the men’s hostels — cricket in the evening, fest stalls in February.',
  'Kalpana Chawla Ground': 'The lawn inside the Main Gate. Convocation tents go up here.',
  Greenos: 'A small park by the men’s hostels, shaded and quiet.',
  'TT Fountain Garden': 'The garden in front of Technology Tower, with the fountain everyone takes their first-day photo at.',
  'Main Gate Fountain': 'The fountain just inside the main gate. Your parents took a photo here on admission day. You know they did.',
  'Tiruvallur Statue': 'Thiruvalluvar, the Tamil poet-saint, seated near the men’s hostels.',
};
