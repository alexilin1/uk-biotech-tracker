// Adds the companies from the research database (research/output/companies.json)
// to data.js, and checks the result before writing it.
//
// Usage: node scripts/add-research-companies.mjs [--dry-run]
//
// - Companies already in data.js keep every field and their position. They only
//   gain a Companies House number and a region when the research matched them.
// - New companies are appended, sorted by name. Their facts come only from the
//   research files: nothing is filled in by guesswork. Unknown stays ''.
// - Running it again changes nothing: companies are matched by Companies House
//   number first, then by name.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DRY_RUN = process.argv.includes('--dry-run');
const readJson = path => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));

const { COMPANIES: existing } = await import(pathToFileURL(join(ROOT, 'data.js')).href + `?t=${Date.now()}`);
const research = readJson('research/output/companies.json');
const profiles = readJson('research/work/ch_profile.json');
const grantRecords = readJson('research/work/gtr.json');
const webFound = readFileSync(join(ROOT, 'research/work/web_found.jsonl'), 'utf8')
  .trim().split('\n').map(line => JSON.parse(line));

// Checked by hand before publishing and left off the site. They stay in the
// research files; each reason gives its evidence.
const LEAVE_OUT = {
  '15297794': 'UK Agri-Tech Centre: a not-for-profit innovation centre, not a startup',
  '11890040': 'Quell Therapeutics: past Series A ($156M Series B, 2021: https://albion.vc/spotlight/news/quell-therapeutics-raises-156m-in-an-oversubscribed-series-b-financing/)',
  '14426488': 'Beacon Therapeutics: past Series A ($170M Series B, 2024: https://forbion.com/news-insights/news/forbion-leads-170-million-series-b-funding-in-beacon-therapeutics-to-advance-development-of-ophthalmic-gene-therapies)',
  '13396815': 'Apollo Therapeutics: past Series A ($260M Series C, 2023: https://www.imperial.ac.uk/news/247454/apollo-therapeutics-raises-2265m-develop-medicines/)',
  '11532458': 'F-star Therapeutics: acquired by invoX Pharma in 2023 (https://www.businesswire.com/news/home/20230308005755/en/invoX-Pharma-Completes-Acquisition-of-F-star-Therapeutics-Inc.)',
  '13262308': 'invoX Pharma: UK subsidiary of Sino Biopharmaceutical, not a startup (same source as F-star)',
  '13279216': 'Poolbeg Pharma (UK): owned 75% or more by the listed Poolbeg Pharma plc (Companies House register of people with significant control)',
  '17589880': 'Biology Ltd: its grant records belong to a university department called "Biology"; nothing else links the company to biotech work',
  '17328471': 'Plantlife Ltd: its grant records belong to the conservation charity Plantlife; nothing else links the company to biotech work',
  '12124803': 'Biostatistical Foundation: its only UKRI project is a virtual-reality mental-health product, not biotech',
  '11415741': 'Actuation Lab: makes actuators and valves for aerospace (its UKRI projects), not biotech',
  'SC663888': 'Bioliberty: soft robotic glove for stroke rehabilitation, medtech (https://eng.ed.ac.uk/about/news/20260323/bioliberty-secures-ps77m-to-accelerate-product-development-and-international)',
  'SC681171': 'eMoodie: digital mental-health app, not biotech (https://bayes-centre.ed.ac.uk/accelerating-entrepreneurship/ai-accelerator/success-stories/emoodie)',
  'SC646795': 'Javelo Health: devices to secure IV lines, medtech (https://www.abhi.org.uk/international/abhi-middle-east-accelerator/meet-the-2026-abhi-middle-east-accelerator-cohort/javelo-health-limited/)',
  '13470690': 'BiVictriX Therapeutics: listed on AIM from 2021 to September 2024, not an early-stage startup (https://www.investegate.co.uk/announcement/rns/bivictrix-therapeutics--bvx/last-day-of-dealings/8407775)',
  // Owned by another company (Companies House register of people with significant control):
  '12984957': '4basebio Discovery: subsidiary of 4basebio plc (Companies House register of people with significant control)',
  '12828514': 'Moolec Science Ltd: UK subsidiary of Moolec Science SA (Companies House register of people with significant control)',
  '11666403': '3D Bio-Tissues: subsidiary of BSF Enterprise plc (Companies House register of people with significant control)',
  '13952962': 'SPARTA Biodiscovery: majority-owned by Sartorius AG (Companies House register of people with significant control)',
  '11444598': 'Carbometrics: majority-owned by MiniMed Group, Inc. (Companies House register of people with significant control)',
  // UK arms of companies based abroad:
  '14703913': 'ARTBIO: headquartered in Cambridge, Massachusetts, with sites in the UK, Norway and Switzerland (https://prnewswire.com/no/pressemeldinger/artbio-launches-to-develop-new-class-of-alpha-radioligand-therapies-designed-to-maximize-therapeutic-potential-301856587.html)',
  '13763654': 'Adiso Therapeutics: based in Concord, Massachusetts (https://www.biospace.com/morningside-ventures-launches-adiso-therapeutics-to-advance-novel-therapies-for-inflammatory-diseases)',
  '13192758': 'Eleven Therapeutics (UK): UK arm of a company headquartered in Tel Aviv (https://en.globes.co.il/en/article-1001420199)',
  '12818608': 'Spacepharma: UK arm of SpacePharma, headquartered in Switzerland (https://en.wikipedia.org/wiki/SpacePharma)',
};

// The research's subsector labels come from keyword rules (see research/README.md).
// Each new company's description and UKRI project titles were read by hand;
// these are the ones where the label was wrong, missing or too vague.
const FIELD_CHECKED = {
  '15427252': 'other', // Janus Biosciences: skin substitute scaffolds (medical device)
  '16134861': 'dx', // Nuclearmedix: PET tracer for neuroendocrine tumours
  '14905931': 'ther', // Crane Biosciences: targeted drug delivery for solid cancers
  '14579319': 'ind', // Sterling Bio Machines: bioreactors
  '15031113': 'ther', // Elastin Biosciences: therapeutic for Williams-Beuren syndrome
  '12419218': 'tools', // Oxford Stemtech: electrophysiology assays
  '12094202': 'micro', // Boobybiome: breast-milk microbiome products
  '15854435': 'ai', // Epiome AI: decoding the human brain
  '13826151': 'dx', // Beyond Blood Diagnostics: home blood-cell counting
  '14890974': 'dx', // CFDx: liquid biopsy for dementia
  '13011787': 'ind', // Mana Biosystems: insects turning organic waste into feed
  '14353896': 'ind', // Twig Bio: biomanufacturing
  '16021269': 'gene', // Alceus Biosciences: cell-encoded cancer therapeutics
  '14364746': 'tools', // Blue Beagle Bio: gene synthesis
  '15671036': 'gene', // Dart Biosciences: engineered cells that deliver medicines
  '16186893': 'ind', // Demeter Bio: bio-based replacement for PFAS coatings
  '14650171': 'dx', // Neurolane: sweat patch to monitor treatment response
  '12662440': 'micro', // Salient Labs: microbiome testing standards
  '12614308': 'ther', // Bactobio: new antimicrobials
  '12431004': 'other', // Biocera Medical: orthopaedic implants (medical device)
  '12687410': 'ther', // Hothouse Therapeutics: vaccine adjuvants made in plants
  '14552565': 'dx', // RapidX Bio: molecular diagnostics
  '12447525': 'other', // ScubaTx: preserving donor organs (medical device)
  '13910732': 'tools', // Cellular Origins: robotics for cell-therapy manufacturing
  '11643516': 'tools', // MicrofluidX: cell-therapy manufacturing systems
  '13576323': 'tools', // StemBond: cell-therapy manufacturing
  '14097070': 'ther', // T-Therapeutics: T-cell receptor medicines
  '11541952': 'tools', // CC Biotech: lab robotics for biodesign
  '16621130': 'ther', // Ribogenyx: proteome rejuvenation
  '12420619': 'tools', // Broken String Biosciences: gene-editing safety tools
  '11294505': 'ther', // NRG Therapeutics: mitochondrial pore inhibitors
  '16352238': 'gene', // Cambridge RNA Technologies: RNA for T-cell engineering
  '13434841': 'other', // Polymer Bionics: neuromodulation and EEG wearables (medical devices)
  '12217886': 'ther', // Immutrin: cardiovascular (BIA directory)
  '11718460': 'tools', // Virology Research Services: virology contract research
  '16429014': 'ther', // HCK Bioscience: vaccines against bacterial infections
  '12537588': 'ther', // Erebagen: new anticancer compounds
  '11798939': 'other', // Newrotex: silk nerve-repair conduits (medical device)
  '16073298': 'ind', // Woven Bio: natural-fibre composites
  '14604755': 'ther', // Rhino Therapeutics: therapy for loss of smell
  '14332533': 'ind', // Herlab: animal-free cheese proteins
  '15856282': 'ther', // Dimension Biotechnologies: glycocalyx engineering for blood vessels
  '11595354': 'ther', // Nanosyrinx: immunology platform (BIA directory)
  '14541299': 'ther', // Pathfinder Bio: complement-suppressing proteins
  '11598297': 'other', // 4D Medicine: lumpectomy device (medical device)
  '12424239': 'other', // Figura Analytics: no description found
  '11608210': 'other', // QV Bioelectronics: implant to treat brain tumours (medical device)
  '13040147': 'gene', // Bitrobius Genetics: DNA transfer for gene therapy
  '13517470': 'ai', // ExpressionEdits: software platform (BIA directory)
  '15954302': 'micro', // Gutsee Health: gut repair and phage therapies
  '16308927': 'other', // Khott Biotech: wound-care manufacturing
  '13073936': 'tools', // Unicorn Biotechnologies: stem-cell manufacturing
  '15432239': 'tools', // Sansanima: vaccine quality-control assays
  '16403916': 'other', // Mitotype Precision Labs: no description found
  '16461498': 'other', // Morf-Bio: no description found
  '11579884': 'tools', // Magnitude Biosciences: contract research on ageing
  'SC842416': 'ther', // Brigid Bio: antifungal therapies
  'SC849518': 'tools', // Navigate Precision Biology: engineered stem cells for drug discovery
  'SC614453': 'tools', // ScreenIn3D: 3D models for screening
  'SC818391': 'ther', // Katana Bioworks: phage discovery for antimicrobial therapies
  'SC768276': 'ther', // Excellio Labs: exosome therapeutics
  'SC604026': 'tools', // Carcinotech: 3D-printed cancer models for research
  'SC607832': 'ind', // Origin Peptides: peptide production
  'SC597613': 'other', // Prometheus Regeneration: graphene scaffolds for tissue repair
  'SC701542': 'dx', // Prothea Technologies: imaging during lung biopsy
  '13184878': 'other', // Corryn Biotechnologies: wound dressings
  '14684702': 'other', // Mintech-Bio: tooth-enamel varnish
  'NI709560': 'ther', // Antigenesis Biologics: antibody discovery and cancer immunotherapy
  'NI712589': 'other', // Gran Lab: skin-barrier product
  'NI735446': 'ther', // Vactimmune: Pseudomonas vaccine
  'NI664179': 'dx', // Univ8 Genomics: sequencing-based diagnosis
  'NI686323': 'tools', // Medinect Bioservices: preclinical contract research
  '16424196': 'ai', // Symbiotic.Blue: AI drug discovery
  // Subsector left as unknown by the research:
  '11399495': 'tools', // Biotech Research Park: lab space and mobile testing labs
  '14904820': 'ind', // Deep Blue Biotech: hyaluronic acid from cyanobacteria
  '16132182': 'micro', // Sysora Health: targets a gum-disease bacterium, sparing oral bacteria
  '12712930': 'tools', // Copner Biotech: inkjet bioprinter
};

// Descriptions rewritten where the research only kept a few words of notes.
// Written from the company's sources (sourceUrl and moreSources).
const DESCRIPTION_CHECKED = {
  '14930146': 'Developing treatments for brain cancer',
  'SC612928': 'Cancer therapies that work through macrophages',
  'SC853473': 'Obesity treatments designed to spare muscle',
  '14690230': 'Therapies for genetic neurological diseases',
  '14592661': 'Therapeutics company at Stevenage Bioscience Catalyst; closed a pre-seed round',
  '13508159': 'Gene-control technology for new therapies',
  '16424196': 'AI drug discovery',
  '16816175': 'Programmable drugs',
  '16080344': 'Molecular diagnostics',
  '14628427': 'Making mRNA inside cells',
  '13237941': 'Medicines that act on mitochondria, including for obesity',
  '14647177': 'Peptide medicines for colorectal cancer',
  '14545185': 'mRNA therapies for wound healing',
  '12373627': 'Treatment for a rare skin disease',
  '16621130': 'Therapies aimed at rejuvenating the proteome',
  '15713244': 'Precision oncology',
  '14097070': 'Medicines based on T-cell receptors (TCRs)',
  '13558857': 'Therapies built on dendritic cells',
  'SC701542': 'Imaging system to diagnose and treat lung disease in a single bronchoscopy',
  '15052487': 'Biologics discovery',
  '15299951': 'Targeted protein degradation',
};
const EXTRA_SOURCES = {
  'SC701542': ['https://www.ed.ac.uk/news/2024/spinout-tech-firm-to-focus-on-lung-cancer'],
};
// Already listed in data.js under a shorter name than the registered one.
const LISTED_AS = { '13634184': 'CardiaTec' };
// Team sizes published by the source (FinalDose: Y Combinator profile).
const TEAM_SIZE = { '16816175': '5' };

const FIELD_FOR_SUBSECTOR = {
  'therapeutics': 'ther',
  'cell and gene therapy': 'gene',
  'techbio / AI for drug discovery': 'ai',
  'diagnostics': 'dx',
  'agri / food biotech': 'ind',
  'climate / industrial biotech': 'ind',
  'biomanufacturing': 'ind',
  'synthetic biology': 'ind',
  'research tools': 'tools',
};

const REGION_FOR_CITY = {
  'London': 'London', 'Cambridge': 'East of England', 'Stevenage': 'East of England', 'Norwich': 'East of England',
  'Oxford': 'South East', 'Edinburgh': 'Scotland', 'Glasgow': 'Scotland', 'Dundee': 'Scotland', 'Aberdeen': 'Scotland',
  'Manchester': 'North West', 'Liverpool': 'North West', 'Birmingham': 'West Midlands', 'Coventry': 'West Midlands',
  'Nottingham': 'East Midlands', 'Leicester': 'East Midlands', 'Sheffield': 'Yorkshire and the Humber',
  'Leeds': 'Yorkshire and the Humber', 'York': 'Yorkshire and the Humber', 'Newcastle': 'North East',
  'Bristol': 'South West', 'Bath': 'South West', 'Exeter': 'South West', 'Cardiff': 'Wales', 'Swansea': 'Wales',
  'Anglesey': 'Wales', 'Bangor': 'Wales', 'Belfast': 'Northern Ireland',
};

// "Oxford and London" -> the first city's region.
const regionForCity = city => REGION_FOR_CITY[city.split(/ and | \(|,/)[0].trim()] || '';

const REGIONS = new Set([
  'London', 'East of England', 'South East', 'South West', 'East Midlands', 'West Midlands', 'North West',
  'North East', 'Yorkshire and the Humber', 'Scotland', 'Wales', 'Northern Ireland',
]);

// Plain-English names for the first SIC code of companies with no other description.
const SIC_LABELS = {
  '72110': 'biotech research and development',
  '72190': 'natural-science research and development',
  '74909': 'professional, scientific and technical services',
  '26511': 'making electronic measuring and testing equipment',
  '32500': 'making medical and dental instruments',
  '10890': 'food manufacturing',
  '21200': 'making medicines',
  '46460': 'wholesale of pharmaceutical goods',
  '63110': 'data processing and hosting',
  '62012': 'software development',
  '64209': 'a holding company',
};

// Universities and institutes written out the way data.js already names them.
const ORIGINS = {
  'Imperial': 'Imperial', 'Cambridge': 'Cambridge', "King's": "King's College London", 'UCL': 'UCL',
  'Oxford': 'Oxford', 'UEA': 'University of East Anglia', 'ICR': 'Institute of Cancer Research',
  'Oxford/ICR': 'Oxford, Institute of Cancer Research', 'Liverpool': 'Liverpool', 'Edinburgh': 'Edinburgh',
  'Cambridge (Cavendish Laboratory)': 'Cambridge (Cavendish Laboratory)', 'Francis Crick Institute': 'Francis Crick Institute',
  'Cambridge (Sanger)': 'Cambridge (Wellcome Sanger Institute)', 'MRC LMB': 'MRC Laboratory of Molecular Biology',
  'Southampton': 'University of Southampton', 'Bristol': 'Bristol', 'Bath': 'University of Bath', 'Birmingham': 'Birmingham',
  'Nottingham': 'Nottingham', 'UCL and King\'s College London': "UCL and King's College London", 'Oxford/Cambridge': 'Oxford, Cambridge',
  'Manchester': 'Manchester', 'Sheffield': 'Sheffield', 'Newcastle': 'Newcastle', 'Glasgow': 'Glasgow', 'Dundee': 'Dundee',
  'Oxford/Glasgow': 'Oxford, Glasgow', 'Bangor and Cardiff': 'Bangor and Cardiff', "Queen's Belfast": "Queen's University Belfast",
};
// Links the research could not confirm as a spinout: left blank rather than guessed.
const UNCONFIRMED_ORIGINS = new Set([
  'Oxford (via Oxford Science Enterprises portfolio; spinout status not confirmed)', 'Oxford-linked',
  'Oxford-trained co-founder', 'Backed by KQ Labs (Francis Crick Institute)', 'Edinburgh (Old College Capital portfolio)',
]);

/* ---------- Names ---------- */

const LEGAL_SUFFIX = /[\s,]+(limited|ltd\.?|plc|llp|c\.?i\.?c\.?)$/i;
const ACRONYMS = { UK: 'UK', AI: 'AI', RNA: 'RNA', DNA: 'DNA', MRNA: 'mRNA', CRISPR: 'CRISPR', 'R&D': 'R&D', NHS: 'NHS', CDMO: 'CDMO' };
const normalise = name => name.toLowerCase().replace(LEGAL_SUFFIX, '').replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');

function titleCaseWord(word) {
  const bare = word.replace(/[()]/g, '');
  const upper = bare.toUpperCase();
  if (ACRONYMS[upper]) return word.replace(bare, ACRONYMS[upper]);
  if (/^[A-Z]{2,4}$/i.test(bare) && !/[AEIOUY]/i.test(bare)) return word.toUpperCase();
  return word.toLowerCase().replace(/(^|[-(/.]|\d)(\p{L})/gu, (match, before, letter) => before + letter.toUpperCase());
}

const SMALL_WORDS = new Set(['upon', 'on', 'in', 'of', 'the', 'and']);
const titleCase = name => name.split(/\s+/)
  .map((word, index) => (index && SMALL_WORDS.has(word.toLowerCase()) ? word.toLowerCase() : titleCaseWord(word)))
  .join(' ');
const stripSuffix = name => name.replace(LEGAL_SUFFIX, '').trim();

const webNames = new Map(webFound.map(record => [normalise(record.name), stripSuffix(record.name)]));

// The company's own spelling of its name, from the UKRI record of the
// organisation (for example "MicrofluidX"), when that isn't in capitals.
function spellingFromGrants(row) {
  const target = normalise(row.name);
  const names = (grantRecords[row.companies_house_number]?.orgs || [])
    .map(org => stripSuffix(org.name.trim()))
    .filter(name => normalise(name) === target && name !== name.toUpperCase() && /[a-z]/.test(name));
  return names.find(name => /\p{Ll}\p{Lu}/u.test(name)) || names[0] || null;
}

// Or from the company's UKRI project titles, which often start with its name
// ("CCI Photonics – ...", "iBiotech: ..."), when that spelling isn't plain title case.
function spellingFromProjectTitles(row, plain) {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${plain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');
  for (const project of grantRecords[row.companies_house_number]?.projects || []) {
    const found = project.title.match(pattern)?.[0];
    if (!found || found === plain || !/^(\p{Lu}|\p{Ll}\p{Lu}|\d)/u.test(found)) continue;
    const allCapitals = found === found.toUpperCase() && found.replace(/[^\p{L}]/gu, '').length > 4;
    if (!allCapitals) return found;
  }
  return null;
}

// Spellings fixed by hand: the brand as the company writes it on its sources.
const NAME_AS_WRITTEN = {
  '14097070': 'T-Therapeutics',
  '15299951': 'Trimtech Therapeutics',
};

function displayName(row) {
  const number = row.companies_house_number;
  if (NAME_AS_WRITTEN[number]) return NAME_AS_WRITTEN[number];
  const fromWeb = webNames.get(normalise(row.name));
  if (fromWeb) return fromWeb;
  const fromGrants = spellingFromGrants(row);
  if (fromGrants) return fromGrants;
  const registered = profiles[number]?.name || row.name;
  const plain = titleCase(stripSuffix(registered));
  return spellingFromProjectTitles(row, plain) || plain;
}

const toSlug = name => name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/* ---------- Places ---------- */

const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const COUNTRY = /^(england|scotland|wales|northern ireland|united kingdom|uk|great britain)$/i;
const COUNTIES = new Set(`cambridgeshire|norfolk|suffolk|essex|kent|hampshire|hants|devon|cornwall|somerset|
dorset|wiltshire|gloucestershire|oxfordshire|berkshire|buckinghamshire|bucks|hertfordshire|herts|bedfordshire|beds|
surrey|sussex|west sussex|east sussex|middlesex|greater london|leicestershire|rutland|lincolnshire|nottinghamshire|
notts|derbyshire|northamptonshire|warwickshire|worcestershire|staffordshire|shropshire|herefordshire|west midlands|
cheshire|lancashire|merseyside|greater manchester|cumbria|west yorkshire|south yorkshire|north yorkshire|
east yorkshire|tyne and wear|county durham|northumberland|midlothian|west lothian|east lothian|fife|renfrewshire|
lanarkshire|south lanarkshire|north lanarkshire|aberdeenshire|angus|perthshire|stirlingshire|ayrshire|
county antrim|co antrim|antrim|county down|glamorgan|south glamorgan|west glamorgan|mid glamorgan|gwynedd|powys|
carmarthenshire|pembrokeshire|ceredigion|denbighshire|flintshire|monmouthshire|gwent`.split('|').map(county => county.trim()));

// The post town of a registered-office address: the last part that isn't a
// postcode, a country or a county.
function townFromAddress(address) {
  const parts = address.split(',').map(part => part.trim().replace(/\.$/, '')).filter(Boolean)
    .filter(part => !POSTCODE.test(part) && !COUNTRY.test(part));
  while (parts.length > 1 && COUNTIES.has(parts[parts.length - 1].toLowerCase().replace(/\./g, ''))) parts.pop();
  const town = parts[parts.length - 1] || '';
  const name = (town === town.toUpperCase() ? titleCase(town) : town).replace(/^(Saint|St\.) /, 'St ');
  return /^Newcastle upon Tyne$/i.test(name) ? 'Newcastle' : name;
}

// Where the research found a company on a campus's tenant list, the campus is
// where it works, whatever its registered office says.
const CAMPUS_PLACE = {
  'Alderley Park': ['Alderley Park', 'North West'],
  'Babraham Research Campus': ['Cambridge', 'East of England'],
  'Begbroke Science Park': ['Oxford', 'South East'],
  'Cambridge Science Park': ['Cambridge', 'East of England'],
  'Chesterford Research Park': ['Cambridge', 'East of England'],
  'Discovery Park (Sandwich)': ['Sandwich', 'South East'],
  'Granta Park': ['Cambridge', 'East of England'],
  'Harwell Campus': ['Harwell', 'South East'],
  'Imperial Translation & Innovation Hub (White City)': ['London', 'London'],
  'MediCity Nottingham': ['Nottingham', 'East Midlands'],
  'Milner Therapeutics Institute': ['Cambridge', 'East of England'],
  'Norwich Research Park': ['Norwich', 'East of England'],
  'Oxford BioEscalator': ['Oxford', 'South East'],
  'Oxford Science Park': ['Oxford', 'South East'],
  'Roslin Innovation Centre / Easter Bush': ['Edinburgh', 'Scotland'],
  'Scale Space / White City': ['London', 'London'],
  'Sci-Tech Daresbury': ['Daresbury', 'North West'],
  'Stevenage Bioscience Catalyst': ['Stevenage', 'East of England'],
  'Wellcome Genome Campus': ['Cambridge', 'East of England'],
  'White City': ['London', 'London'],
  'Wood Centre for Innovation': ['Oxford', 'South East'],
};
// A registered-agent address shared by unrelated companies from different cities.
const SERVICE_ADDRESS = /1 Ashley Road, Altrincham/i;

function place(row) {
  const campus = CAMPUS_PLACE[row.campus_or_incubator];
  if (campus) return { city: campus[0], region: campus[1], locationNote: `Based at ${row.campus_or_incubator}` };
  if (SERVICE_ADDRESS.test(row.registered_address)) {
    return { city: '', region: '', locationNote: 'Location not public: registered at a company-services address' };
  }
  return { ...registeredOffice(row), locationNote: 'Registered office' };
}

function registeredOffice(row) {
  const [first, second] = row.city_region.split(',').map(part => part.trim());
  const region = REGIONS.has(second) ? second : REGIONS.has(first) ? first : '';
  let city = first;
  if (city === 'Greater London') city = 'London';
  else if (city === 'Stevenage/Herts') city = 'Stevenage';
  else if (REGIONS.has(city) || city.startsWith('Cheshire')) city = townFromAddress(row.registered_address);
  // Addresses in a London borough ("Camden", "Brixton") are filed under London.
  if (region === 'London') city = 'London';
  return { city, region };
}

/* ---------- People, money, text ---------- */

// "SIDLER, Michael, Dr" -> "Dr Michael Sidler"
function personName(registered) {
  const [surname, forenames = '', title = ''] = registered.split(',').map(part => part.trim());
  const casedSurname = surname.toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (match, before, letter) => before + letter.toUpperCase())
    .replace(/\bMc(\p{L})/gu, (match, letter) => `Mc${letter.toUpperCase()}`);
  const firstName = forenames.split(/\s+/)[0] || '';
  return [title, firstName, casedSurname].filter(Boolean).join(' ');
}

function directors(number) {
  const officers = profiles[number]?.officers || [];
  return officers
    .filter(officer => !officer.resigned && /director/i.test(officer.role))
    .filter(officer => !/\b(LIMITED|LTD|LLP|PLC|NOMINEES|SERVICES|SECRETARIES)\b/.test(officer.name))
    .slice(0, 6)
    .map(officer => personName(officer.name));
}

const known = value => (value && !/^unknown/i.test(value) ? value : '');
// "$22M (not GBP; as announced)" -> "$22M". "(BBB)" names the investor, already listed.
const cleanAmount = text => known(text).replace(/\s*\(not GBP; as announced\)$/, '').replace(/\s*\(BBB\)$/, '');

// Round names written the way data.js already writes them: "seed", "pre-seed", "Series A".
function roundWord(type) {
  const yc = type.match(/^YC (.+)$/);
  if (yc) return `Y Combinator, ${yc[1]} batch`;
  if (/^Series/.test(type)) return type;
  if (/^Pre-Series A$/i.test(type)) return 'pre-Series A';
  return type.toLowerCase();
}

function latestRound(row, stage) {
  const amount = cleanAmount(row.last_round_amount_gbp);
  const type = known(row.last_round_type);
  const word = type && type !== 'Early' ? roundWord(type) : '';
  const leadingAmount = amount.match(/^[£$€][\d.,]+\s*[MmKk]?\+?/);
  if (leadingAmount) {
    // "£25M ($31M)" -> "£25M seed ($31M)"; "£2M seed (oversubscribed)" stays as it is.
    if (!word) return amount === leadingAmount[0] ? `${amount} raise` : amount;
    if (amount.toLowerCase().includes(word.toLowerCase())) return amount;
    return `${leadingAmount[0]} ${word}${amount.slice(leadingAmount[0].length)}`;
  }
  if (amount) return amount;
  if (word === 'pre-seed (raising)') return 'Raising a pre-seed round';
  if (/^Y Combinator|programme$/.test(word)) return capitalise(word);
  if (word === 'grant') return 'Grant funding (amount not stated)';
  if (word) return `${capitalise(word)}${/round$/.test(word) ? '' : ' round'} (amount not stated)`;
  if (stage === 'Grant') return 'UKRI grant funding';
  if (/shares allotted/.test(row.stage)) return 'Shares issued; round not public';
  return '';
}

function grantsText(row) {
  const value = row.grant_funded;
  let match = value.match(/^Y - (\d+) UKRI project\(s\) as company \(funders: ([^)]*)\)/);
  if (match) return `${match[1]} UKRI-funded ${Number(match[1]) === 1 ? 'project' : 'projects'} as the lead company (${match[2]})`;
  match = value.match(/^partner only - named on (\d+) UKRI academic/);
  if (match) return `Partner on ${match[1]} UKRI-funded academic ${Number(match[1]) === 1 ? 'project' : 'projects'}`;
  return '';
}

// Title of the company's own UKRI project: the one the research quoted, in full.
function projectTitle(number, shortTitle) {
  const titles = (grantRecords[number]?.projects || []).map(project => decodeEntities(project.title.trim()));
  const start = decodeEntities(shortTitle).slice(0, 40).toLowerCase();
  return titles.find(title => title.toLowerCase().startsWith(start)) || '';
}

const decodeEntities = text => text
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, '’').replace(/&nbsp;/g, ' ')
  .replace(/&ccedil;/g, 'ç').replace(/&szlig;/g, 'ß').replace(/&ndash;/g, '–');
const capitalise = text => (/^[a-z]+[A-Z]/.test(text) ? text : text.charAt(0).toUpperCase() + text.slice(1));
const sentence = text => capitalise(text.trim()).replace(/\.$/, '');
const quote = text => `“${text.replace(/\s+/g, ' ').replace(/[.?]$/, '')}”`;

function description(row) {
  const number = row.companies_house_number;
  if (DESCRIPTION_CHECKED[number]) return DESCRIPTION_CHECKED[number];
  const text = decodeEntities(row.one_line_description.trim());
  let match = text.match(/^.*? company \(SIC (\d+)\)$/i);
  if (match) {
    const activity = SIC_LABELS[match[1]];
    if (!activity) throw new Error(`No label for SIC ${match[1]} (${row.name})`);
    return `Registered for ${activity}; no public description found yet`;
  }
  match = text.match(/^.*? company; UKRI project: (.*)$/i);
  if (match) return `UKRI-funded project: ${quote(projectTitle(number, match[1]) || match[1])}`;
  match = text.match(/^(.*?) focus; BIA directory lists it as [^;]*(?:; (.*) \(UKRI project\))?$/);
  if (match) {
    const areas = match[1].split(', ').map(area => (/^[A-Z]{2,}|^IT\//.test(area) ? area : area.toLowerCase()));
    const project = match[2] ? `. UKRI-funded project: ${quote(projectTitle(number, match[2]) || match[2])}` : '';
    return `Focus: ${areas.join(', ')} (BIA directory)${project}`;
  }
  return sentence(text.replace(/;\s*(London|Oxford|Cambridge|Cardiff|Harwell)$/, ''));
}

function fieldFor(row, name, text) {
  const number = row.companies_house_number;
  if (FIELD_CHECKED[number]) return FIELD_CHECKED[number];
  if (row.subsector === 'unknown') return 'other';
  if (row.subsector === 'genomics') {
    if (/therapeutic|therap|drug|medicine|disease|pharma/i.test(`${name} ${text}`)) return 'ther';
    if (/diagnos/i.test(text)) return 'dx';
    return 'tools';
  }
  if (row.subsector === 'therapeutics' && /microbiom/i.test(text)) return 'micro';
  return FIELD_FOR_SUBSECTOR[row.subsector];
}

function stageFor(row) {
  if (['Pre-seed', 'Seed', 'Series A'].includes(row.stage)) return row.stage;
  if (/^Grant-funded/.test(row.stage)) return 'Grant';
  return 'Early';
}

function originFor(row) {
  const value = known(row.spinout_from);
  if (!value || value === 'none known' || UNCONFIRMED_ORIGINS.has(value)) return '';
  if (!ORIGINS[value]) throw new Error(`No origin mapping for "${value}" (${row.name})`);
  return ORIGINS[value];
}

const urlsIn = text => (text.match(/https?:\/\/[^\s)]+/g) || []);
const isRegisterUrl = url => /company-information\.service\.gov\.uk/.test(url);
const isGrantUrl = url => /gtr\.ukri\.org/.test(url);

function newCompany(row) {
  const number = row.companies_house_number;
  const name = displayName(row);
  const text = description(row);
  const stage = stageFor(row);
  const { city, region, locationNote } = place(row);
  const studentship = /^Y - UKRI studentship/.test(row.internship_or_placement_signal);
  const links = [...new Set([
    ...urlsIn(row.source_urls),
    ...(EXTRA_SOURCES[number] || []),
    ...(studentship ? urlsIn(row.internship_or_placement_signal) : []),
  ])];
  const primary = links.find(url => !isRegisterUrl(url) && !isGrantUrl(url))
    || links.find(url => !isRegisterUrl(url)) || links[0];
  const people = directors(number);
  return {
    name,
    slug: toSlug(name),
    description: text,
    field: fieldFor(row, name, text),
    city,
    region,
    origin: originFor(row),
    stage,
    latestRound: latestRound(row, stage),
    roundDate: known(row.last_round_date),
    investors: known(row.known_investors).split(/\s*;\s*/).filter(Boolean).join(', '),
    hiringSignal: studentship ? 'Industry partner on a UKRI-funded studentship or placement' : '',
    sourceUrl: primary,
    leaders: people.length ? `Directors (Companies House): ${people.join(', ')}` : '',
    totalRaised: '',
    founded: row.incorporation_date.slice(0, 4),
    teamSize: TEAM_SIZE[number] || '',
    companyNumber: number,
    grants: grantsText(row),
    moreSources: links.filter(url => url !== primary && !isRegisterUrl(url)),
    locationNote,
    statusNote: /dormant/i.test(row.activity_flag) ? 'Possibly dormant: its latest accounts were filed as dormant' : '',
  };
}

/* ---------- Merge ---------- */

const CORE_FIELDS = ['name', 'slug', 'description', 'field', 'city', 'origin', 'stage', 'latestRound', 'roundDate',
  'investors', 'hiringSignal', 'sourceUrl', 'leaders', 'totalRaised', 'founded', 'teamSize'];
const FIELD_ORDER = ['name', 'slug', 'description', 'field', 'city', 'region', 'origin', 'stage', 'latestRound',
  'roundDate', 'investors', 'hiringSignal', 'sourceUrl', 'leaders', 'totalRaised', 'founded', 'teamSize',
  'companyNumber', 'grants', 'moreSources', 'locationNote', 'statusNote'];

const before = existing.map(company => ({ ...company }));
const byNumber = new Map(existing.filter(company => company.companyNumber).map(company => [company.companyNumber, company]));
const byName = new Map(existing.map(company => [normalise(company.name), company]));
const merged = existing.map(company => ({ ...company }));
const mergedByName = new Map(merged.map(company => [normalise(company.name), company]));
const mergedByNumber = new Map(merged.filter(company => company.companyNumber).map(company => [company.companyNumber, company]));

let enriched = 0;
const added = [];
const leftOut = [];
for (const row of research) {
  const number = row.companies_house_number;
  if (LEAVE_OUT[number]) {
    leftOut.push(LEAVE_OUT[number]);
    continue;
  }
  const match = mergedByNumber.get(number) || mergedByName.get(normalise(row.name))
    || mergedByName.get(normalise(webNames.get(normalise(row.name)) || ''))
    || mergedByName.get(normalise(LISTED_AS[number] || ''));
  if (/existing:data\.js/.test(row.found_via) && !(match && byName.has(normalise(match.name)))) {
    throw new Error(`${row.name} is already on the site but wasn't matched; add it to LISTED_AS`);
  }
  if (match) {
    if (!byNumber.has(number) && byName.has(normalise(match.name))) {
      // Already listed: keep its facts, add what identifies it. A low-confidence
      // Companies House match isn't recorded.
      const unchanged = JSON.stringify(match);
      if (!match.companyNumber && row.confidence !== 'low') match.companyNumber = number;
      // Region follows the city already shown for it, not its registered office.
      if (!match.region) match.region = regionForCity(match.city);
      if (JSON.stringify(match) !== unchanged) enriched++;
    }
    continue;
  }
  const company = newCompany(row);
  added.push(company);
  mergedByNumber.set(number, company);
  mergedByName.set(normalise(company.name), company);
}

// Regions for listed companies the research didn't cover.
for (const company of merged) {
  if (!company.region) company.region = regionForCity(company.city);
}

added.sort((a, b) => a.name.localeCompare(b.name));
const all = [...merged, ...added];

/* ---------- Checks ---------- */

const problems = [];
const FIELDS = new Set(['ther', 'gene', 'ai', 'dx', 'micro', 'ind', 'tools', 'other']);
const STAGES = new Set(['Early', 'Pre-seed', 'Seed', 'Series A', 'Grant']);
const seenSlugs = new Set();
const seenNumbers = new Set();
before.forEach((company, index) => {
  for (const field of CORE_FIELDS) {
    if (all[index][field] !== company[field]) problems.push(`${company.name}: ${field} changed`);
  }
});
for (const company of all) {
  if (!company.name || !company.slug) problems.push(`Missing name or slug: ${JSON.stringify(company).slice(0, 80)}`);
  if (seenSlugs.has(company.slug)) problems.push(`Duplicate slug ${company.slug}`);
  seenSlugs.add(company.slug);
  if (company.companyNumber) {
    if (seenNumbers.has(company.companyNumber)) problems.push(`Duplicate company number ${company.companyNumber}`);
    seenNumbers.add(company.companyNumber);
  }
  if (!FIELDS.has(company.field)) problems.push(`${company.name}: unknown field ${company.field}`);
  if (!STAGES.has(company.stage)) problems.push(`${company.name}: unknown stage ${company.stage}`);
  if (company.roundDate && !/^\d{4}(-\d{2})?$/.test(company.roundDate)) problems.push(`${company.name}: bad date ${company.roundDate}`);
  if (!/^https?:\/\//.test(company.sourceUrl || '')) problems.push(`${company.name}: no source link`);
  if (company.region && !REGIONS.has(company.region)) problems.push(`${company.name}: unknown region ${company.region}`);
  if (!company.city && !company.locationNote) problems.push(`${company.name}: no city and no note saying why`);
  if (company.founded && !/^\d{4}$/.test(company.founded)) problems.push(`${company.name}: bad founding year`);
}
if (all.length !== existing.length + added.length) problems.push('Row count mismatch');

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`${problems.length} problem(s); data.js not written.`);
  process.exit(1);
}

/* ---------- Write ---------- */

const HEADER = `// UK Biotech Tracker: company data. app.js imports this file.
// One object per company. Keep every value a string (moreSources is a list of
// links); use '' when a fact isn't public. Never guess a value.
//
// name          Company name as it trades
// slug          Id used in the company's URL (#/company/<slug>). Don't change
//               it once published, or shared links and shortlists break.
// description   What the company does, in our own words
// field         ther | gene | ai | dx | micro | ind | tools | other (labels in model.js)
// city          Where the company is based (see locationNote)
// region        UK region: London, East of England, Scotland and so on
// origin        University or institute it spun out of ('' if none or unconfirmed)
// stage         Pre-seed | Seed | Series A | Grant (grant-funded only) | Early (stage not stated)
// latestRound   Latest round as announced, e.g. "£3.6M seed"
// roundDate     Date of the latest round: YYYY-MM, YYYY or ''
// investors     Comma-separated investors in the latest round
// hiringSignal  Public hiring, team-growth or student-placement news
// sourceUrl     Where the facts come from
// leaders       Founders and leaders, as published; or directors from Companies House
// totalRaised   Total raised to date, as published
// founded       Year founded (year of incorporation for companies added from Companies House)
// teamSize      Team size, as published
//
// Optional:
// companyNumber Companies House number
// grants        UKRI grants, from Gateway to Research
// moreSources   Further sources, after sourceUrl
// locationNote  Where city comes from when it isn't the company's own news:
//               "Registered office", "Based at <campus>", or why it's blank
// statusNote    Anything a reader should know first, e.g. possibly dormant
//
// Companies after Ternary Therapeutics were added from the research database in
// research/output (December 2026) by scripts/add-research-companies.mjs.
`;

function serialise(companies) {
  const body = companies.map(company => {
    const lines = FIELD_ORDER
      .filter(key => key in company)
      .filter(key => CORE_FIELDS.includes(key) || key === 'region' || (Array.isArray(company[key]) ? company[key].length : company[key]))
      .map(key => `    ${key}: ${JSON.stringify(company[key])},`);
    return `  {\n${lines.join('\n')}\n  },`;
  });
  return `${HEADER}\nexport const COMPANIES = [\n${body.join('\n')}\n];\n`;
}

const summary = [
  `${existing.length} companies already listed (${enriched} given a Companies House number or region from the research).`,
  `${added.length} companies added.`,
  `${leftOut.length} left out after checking:\n  ${leftOut.join('\n  ')}`,
  `${all.length} companies in total.`,
];
if (!DRY_RUN) writeFileSync(join(ROOT, 'data.js'), serialise(all));
console.log((DRY_RUN ? '[dry run] ' : '') + summary.join('\n'));
