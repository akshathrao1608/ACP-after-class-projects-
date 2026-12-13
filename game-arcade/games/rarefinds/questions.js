// Rare Finds — question bank.
// Each prompt lists accepted answers in four tiers, from most common (few points) to very rare (most points).
// "a|b|c" means the answer is shown as "a" and also accepted as "b" or "c".
// Tier placement is a hand-made estimate of how often people would give each answer.
window.RARE_FINDS_QUESTIONS = [
  { q: 'Name a living reptile', tiers: [
    ['snake', 'lizard', 'turtle', 'crocodile|croc', 'alligator|gator'],
    ['iguana', 'gecko', 'chameleon', 'tortoise', 'python', 'cobra', 'rattlesnake', 'komodo dragon|komodo', 'boa constrictor|boa', 'sea turtle'],
    ['gila monster', 'anaconda', 'monitor lizard|monitor', 'gharial|gavial', 'caiman', 'bearded dragon', 'skink', 'king cobra', 'black mamba|mamba', 'viper', 'anole', 'leatherback turtle|leatherback', 'box turtle', 'snapping turtle', 'saltwater crocodile|saltie'],
    ['tuatara', 'thorny devil', 'basilisk|basilisk lizard|jesus lizard', 'amphisbaenian|worm lizard', 'slow worm|slowworm', 'frilled lizard|frill necked lizard', 'inland taipan|taipan', 'horned lizard|horned toad', 'matamata|mata mata', 'galapagos tortoise|giant tortoise', 'tegu', 'uromastyx', 'glass lizard', 'blind snake', 'sidewinder', 'boomslang', 'gaboon viper', 'marine iguana', 'chuckwalla'],
  ] },
  { q: 'Name a country in Africa', tiers: [
    ['egypt', 'nigeria', 'south africa', 'kenya', 'morocco', 'ethiopia'],
    ['ghana', 'algeria', 'tanzania', 'uganda', 'sudan', 'somalia', 'libya', 'tunisia', 'zimbabwe', 'senegal', 'madagascar', 'democratic republic of the congo|drc|congo|dr congo|republic of the congo', 'rwanda', 'cameroon', 'angola'],
    ['mali', 'niger', 'chad', 'zambia', 'namibia', 'botswana', 'mozambique', 'ivory coast|cote divoire', 'malawi', 'liberia', 'sierra leone', 'guinea', 'burkina faso', 'mauritania', 'eritrea', 'south sudan', 'gabon', 'benin', 'togo', 'burundi', 'lesotho'],
    ['eswatini|swaziland', 'djibouti', 'comoros', 'cape verde|cabo verde', 'sao tome and principe|sao tome', 'seychelles', 'mauritius', 'equatorial guinea', 'guinea bissau', 'gambia', 'central african republic', 'western sahara'],
  ] },
  { q: 'Name a planet, dwarf planet or moon in our solar system', tiers: [
    ['earth', 'mars', 'jupiter', 'saturn', 'moon|luna', 'venus', 'mercury'],
    ['neptune', 'uranus', 'pluto', 'titan', 'europa'],
    ['io', 'ganymede', 'callisto', 'ceres', 'phobos', 'deimos', 'enceladus', 'triton', 'eris'],
    ['makemake', 'haumea', 'charon', 'miranda', 'titania', 'oberon', 'rhea', 'iapetus', 'dione', 'tethys', 'mimas', 'hyperion', 'nereid', 'proteus', 'ariel', 'umbriel', 'amalthea', 'phoebe', 'sedna'],
  ] },
  { q: 'Name a chemical element', tiers: [
    ['oxygen', 'hydrogen', 'carbon', 'gold', 'iron', 'helium', 'nitrogen'],
    ['silver', 'copper', 'sodium', 'calcium', 'neon', 'uranium', 'lead', 'aluminium|aluminum', 'zinc', 'chlorine', 'potassium', 'platinum', 'mercury', 'sulfur|sulphur', 'lithium'],
    ['magnesium', 'titanium', 'tin', 'nickel', 'iodine', 'argon', 'cobalt', 'plutonium', 'silicon', 'phosphorus', 'fluorine', 'chromium', 'tungsten', 'radium', 'radon', 'boron', 'krypton', 'xenon', 'manganese', 'caesium|cesium', 'bromine'],
    ['beryllium', 'scandium', 'vanadium', 'gallium', 'germanium', 'arsenic', 'selenium', 'rubidium', 'strontium', 'yttrium', 'zirconium', 'niobium', 'molybdenum', 'technetium', 'ruthenium', 'rhodium', 'palladium', 'cadmium', 'indium', 'antimony', 'tellurium', 'barium', 'lanthanum', 'cerium', 'praseodymium', 'neodymium', 'promethium', 'samarium', 'europium', 'gadolinium', 'terbium', 'dysprosium', 'holmium', 'erbium', 'thulium', 'ytterbium', 'lutetium', 'hafnium', 'tantalum', 'rhenium', 'osmium', 'iridium', 'thallium', 'bismuth', 'polonium', 'astatine', 'francium', 'actinium', 'thorium', 'protactinium', 'neptunium', 'americium', 'curium', 'berkelium', 'californium', 'einsteinium', 'fermium', 'mendelevium', 'nobelium', 'lawrencium', 'rutherfordium', 'dubnium', 'seaborgium', 'bohrium', 'hassium', 'meitnerium', 'darmstadtium', 'roentgenium', 'copernicium', 'nihonium', 'flerovium', 'moscovium', 'livermorium', 'tennessine', 'oganesson'],
  ] },
  { q: 'Name a breed of dog', tiers: [
    ['labrador retriever|labrador|lab', 'golden retriever', 'german shepherd', 'poodle', 'bulldog', 'beagle', 'chihuahua'],
    ['siberian husky|husky', 'pug', 'rottweiler', 'dachshund|sausage dog', 'boxer', 'dobermann|doberman|doberman pinscher', 'corgi|welsh corgi', 'great dane', 'yorkshire terrier|yorkie', 'shih tzu', 'border collie', 'pit bull|pitbull|american pit bull terrier'],
    ['dalmatian', 'greyhound', 'saint bernard|st bernard', 'bloodhound', 'maltese', 'pomeranian', 'cocker spaniel', 'collie|rough collie', 'akita', 'shiba inu|shiba', 'samoyed', 'mastiff', 'australian shepherd', 'jack russell terrier|jack russell', 'french bulldog|frenchie', 'bernese mountain dog', 'whippet', 'basset hound', 'schnauzer', 'newfoundland'],
    ['basenji', 'vizsla', 'weimaraner', 'xoloitzcuintli|xolo', 'komondor', 'puli', 'borzoi', 'saluki', 'affenpinscher', 'bichon frise|bichon', 'papillon', 'keeshond', 'shar pei', 'chow chow|chow', 'leonberger', 'kuvasz', 'lagotto romagnolo', 'otterhound', 'pharaoh hound', 'rhodesian ridgeback', 'bedlington terrier', 'dogo argentino', 'cane corso', 'tibetan mastiff', 'irish wolfhound', 'afghan hound', 'havanese', 'coton de tulear'],
  ] },
  { q: 'Name a fruit', tiers: [
    ['apple', 'banana', 'orange', 'strawberry', 'grape', 'mango', 'watermelon'],
    ['pineapple', 'peach', 'pear', 'cherry', 'blueberry', 'kiwi|kiwifruit', 'lemon', 'raspberry', 'plum', 'coconut', 'lime', 'cantaloupe|melon'],
    ['pomegranate', 'papaya', 'apricot', 'fig', 'grapefruit', 'nectarine', 'blackberry', 'cranberry', 'guava', 'passion fruit', 'honeydew', 'tangerine', 'clementine', 'avocado', 'tomato', 'date', 'persimmon', 'lychee|litchi'],
    ['durian', 'rambutan', 'mangosteen', 'jackfruit', 'dragon fruit|pitaya', 'starfruit|carambola', 'kumquat', 'quince', 'gooseberry', 'elderberry', 'loquat', 'tamarind', 'soursop|guanabana', 'feijoa', 'salak|snake fruit', 'cherimoya', 'longan', 'jabuticaba', 'yuzu', 'ugli fruit', 'mulberry', 'boysenberry', 'physalis', 'medlar', 'pawpaw', 'acai'],
  ] },
  { q: 'Name a musical instrument', tiers: [
    ['piano', 'guitar', 'drums|drum', 'violin', 'flute', 'trumpet', 'saxophone|sax'],
    ['cello', 'clarinet', 'harp', 'bass guitar|bass', 'ukulele', 'trombone', 'keyboard', 'harmonica', 'tuba', 'xylophone', 'banjo', 'accordion', 'organ'],
    ['oboe', 'bassoon', 'french horn|horn', 'viola', 'double bass|contrabass|upright bass', 'mandolin', 'tambourine', 'triangle', 'bagpipes|bagpipe', 'piccolo', 'timpani', 'cymbals|cymbal', 'synthesizer|synth', 'recorder', 'sitar', 'marimba', 'glockenspiel'],
    ['theremin', 'didgeridoo', 'hurdy gurdy', 'lute', 'harpsichord', 'celesta', 'dulcimer', 'zither', 'koto', 'shamisen', 'erhu', 'bouzouki', 'balalaika', 'oud', 'kalimba|thumb piano', 'tabla', 'djembe', 'steelpan|steel drum|steel pan', 'ocarina', 'euphonium', 'sousaphone', 'cor anglais|english horn', 'contrabassoon', 'vibraphone', 'castanets', 'cajon', 'bodhran', 'mbira', 'duduk', 'kora', 'handpan|hang drum'],
  ] },
  { q: 'Name a US state', tiers: [
    ['california', 'texas', 'new york', 'florida', 'alaska', 'hawaii'],
    ['washington', 'ohio', 'georgia', 'illinois', 'michigan', 'arizona', 'colorado', 'nevada', 'pennsylvania', 'massachusetts', 'oregon', 'utah', 'virginia', 'new jersey', 'north carolina', 'tennessee'],
    ['louisiana', 'minnesota', 'wisconsin', 'missouri', 'kentucky', 'alabama', 'maryland', 'indiana', 'south carolina', 'oklahoma', 'connecticut', 'iowa', 'kansas', 'new mexico', 'mississippi', 'maine', 'montana', 'arkansas'],
    ['idaho', 'nebraska', 'wyoming', 'vermont', 'new hampshire', 'rhode island', 'delaware', 'west virginia', 'north dakota', 'south dakota'],
  ] },
  { q: 'Name a bone in the human body', tiers: [
    ['skull', 'femur|thigh bone', 'rib|ribs', 'spine'],
    ['tibia|shin bone|shinbone', 'fibula', 'humerus', 'pelvis', 'mandible|jaw|jawbone', 'clavicle|collarbone', 'patella|kneecap', 'radius', 'ulna', 'sternum|breastbone', 'vertebra|vertebrae'],
    ['scapula|shoulder blade', 'sacrum', 'coccyx|tailbone', 'cranium', 'phalanges|phalanx', 'metacarpals|metacarpal', 'metatarsals|metatarsal', 'ilium|hip bone|hipbone', 'maxilla', 'stapes|stirrup', 'hyoid', 'carpals|carpal', 'tarsals|tarsal', 'calcaneus|heel bone'],
    ['incus|anvil', 'malleus|hammer', 'ischium', 'pubis', 'sphenoid', 'ethmoid', 'vomer', 'zygomatic|cheekbone', 'lacrimal', 'palatine', 'temporal bone|temporal', 'parietal', 'occipital', 'frontal bone|frontal', 'talus', 'navicular', 'cuboid', 'cuneiform', 'scaphoid', 'lunate', 'triquetrum', 'pisiform', 'trapezium', 'trapezoid', 'capitate', 'hamate', 'atlas', 'axis', 'nasal bone', 'sesamoid'],
  ] },
  { q: 'Name a programming language', tiers: [
    ['python', 'javascript|js', 'java', 'c', 'c++|cpp', 'c#|csharp|c sharp'],
    ['ruby', 'php', 'swift', 'go|golang', 'rust', 'typescript', 'sql', 'kotlin', 'r', 'scratch'],
    ['perl', 'scala', 'haskell', 'lua', 'matlab', 'dart', 'assembly', 'fortran', 'cobol', 'visual basic|vb', 'objective c', 'julia', 'bash|shell', 'pascal', 'lisp', 'elixir'],
    ['erlang', 'clojure', 'f#|fsharp', 'ocaml', 'prolog', 'ada', 'smalltalk', 'zig', 'nim', 'crystal', 'elm', 'racket', 'scheme', 'forth', 'apl', 'groovy', 'delphi', 'haxe', 'd', 'simula', 'algol', 'basic', 'logo', 'coffeescript', 'solidity', 'vhdl', 'verilog', 'abap', 'raku'],
  ] },
  { q: 'Name a play by William Shakespeare', tiers: [
    ['romeo and juliet', 'hamlet', 'macbeth'],
    ['othello', 'king lear', 'a midsummer nights dream', 'the tempest', 'julius caesar', 'much ado about nothing', 'twelfth night', 'the merchant of venice'],
    ['the taming of the shrew', 'as you like it', 'richard iii|richard the third|richard 3', 'henry v|henry the fifth|henry 5', 'antony and cleopatra', 'the winters tale', 'coriolanus', 'titus andronicus'],
    ['cymbeline', 'pericles', 'timon of athens', 'troilus and cressida', 'measure for measure', 'alls well that ends well', 'loves labours lost|loves labors lost', 'the two gentlemen of verona', 'the comedy of errors', 'the merry wives of windsor', 'king john', 'richard ii|richard the second|richard 2', 'henry iv|henry the fourth|henry 4', 'henry vi|henry the sixth|henry 6', 'henry viii|henry the eighth|henry 8', 'the two noble kinsmen'],
  ] },
  { q: 'Name a marine mammal', tiers: [
    ['whale', 'dolphin', 'seal'],
    ['orca|killer whale', 'sea lion', 'walrus', 'blue whale', 'humpback whale|humpback', 'sea otter|otter', 'manatee|sea cow'],
    ['narwhal', 'beluga|beluga whale', 'porpoise', 'sperm whale', 'dugong', 'polar bear', 'elephant seal', 'fur seal', 'grey whale|gray whale'],
    ['vaquita', 'minke whale|minke', 'bowhead whale|bowhead', 'right whale', 'fin whale', 'sei whale', 'pilot whale', 'beaked whale', 'leopard seal', 'harp seal', 'monk seal', 'weddell seal', 'hooded seal', 'steller sea lion', 'river dolphin', 'bottlenose dolphin'],
  ] },
  { q: 'Name a capital city in Europe', tiers: [
    ['london', 'paris', 'rome', 'berlin', 'madrid'],
    ['amsterdam', 'vienna', 'athens', 'dublin', 'lisbon', 'moscow', 'brussels', 'prague', 'stockholm', 'oslo', 'copenhagen', 'warsaw'],
    ['budapest', 'helsinki', 'bern', 'edinburgh', 'cardiff', 'kyiv|kiev', 'bucharest', 'belgrade', 'zagreb', 'reykjavik', 'sofia', 'minsk'],
    ['vilnius', 'riga', 'tallinn', 'ljubljana', 'bratislava', 'sarajevo', 'skopje', 'podgorica', 'tirana', 'chisinau', 'valletta', 'luxembourg', 'monaco', 'vaduz', 'andorra la vella', 'san marino', 'vatican city', 'nicosia', 'belfast'],
  ] },
  { q: 'Name a vegetable', tiers: [
    ['carrot', 'broccoli', 'potato', 'lettuce', 'onion', 'tomato', 'corn|sweetcorn'],
    ['cucumber', 'spinach', 'peas|pea', 'cauliflower', 'celery', 'bell pepper|pepper', 'cabbage', 'green beans|green bean', 'zucchini|courgette', 'mushroom'],
    ['asparagus', 'kale', 'eggplant|aubergine', 'sweet potato', 'beetroot|beet', 'radish', 'brussels sprouts|brussels sprout', 'garlic', 'leek', 'pumpkin', 'squash', 'artichoke', 'turnip'],
    ['kohlrabi', 'parsnip', 'rutabaga|swede', 'okra', 'bok choy|pak choi', 'swiss chard|chard', 'fennel', 'jicama', 'celeriac', 'salsify', 'watercress', 'endive', 'radicchio', 'arugula|rocket', 'collard greens|collards', 'daikon', 'taro', 'cassava|yuca', 'yam', 'shallot', 'scallion|spring onion|green onion', 'edamame', 'bamboo shoots', 'lotus root', 'romanesco'],
  ] },
  { q: 'Name a god or goddess from Greek mythology', tiers: [
    ['zeus', 'poseidon', 'hades', 'athena', 'aphrodite'],
    ['apollo', 'ares', 'hermes', 'hera', 'artemis', 'dionysus'],
    ['hephaestus', 'demeter', 'persephone', 'nike', 'eros', 'hestia', 'gaia', 'kronos|cronus'],
    ['nemesis', 'hecate', 'iris', 'hypnos', 'thanatos', 'pan', 'tyche', 'morpheus', 'helios', 'selene', 'eos', 'nyx', 'uranus|ouranos', 'rhea', 'themis', 'asclepius', 'hebe', 'eris', 'ananke', 'chaos', 'tartarus', 'erebus', 'aether', 'hemera', 'pontus', 'triton', 'aeolus', 'boreas', 'zephyrus'],
  ] },
  { q: 'Name a sport played with a ball', tiers: [
    ['soccer|football', 'basketball', 'baseball', 'tennis', 'golf', 'volleyball'],
    ['american football', 'rugby', 'cricket', 'field hockey', 'table tennis|ping pong', 'bowling', 'softball', 'handball', 'water polo', 'dodgeball', 'lacrosse'],
    ['squash', 'polo', 'racquetball', 'netball', 'billiards|pool|snooker', 'kickball', 'pickleball', 'croquet', 'bocce', 'beach volleyball'],
    ['jai alai', 'sepak takraw', 'hurling', 'gaelic football', 'australian rules football|aussie rules|afl', 'korfball', 'pesapallo', 'rounders', 'petanque', 'futsal', 'goalball', 'teqball', 'padel', 'fives', 'shinty', 'canoe polo', 'tchoukball', 'bandy'],
  ] },
  { q: 'Name a type of cheese', tiers: [
    ['cheddar', 'mozzarella', 'parmesan|parmigiano reggiano', 'swiss'],
    ['brie', 'gouda', 'feta', 'blue cheese|blue', 'cream cheese', 'american', 'provolone', 'colby', 'monterey jack|jack', 'ricotta', 'cottage cheese'],
    ['camembert', 'gruyere', 'manchego', 'havarti', 'edam', 'stilton', 'gorgonzola', 'roquefort', 'mascarpone', 'halloumi', 'pecorino|pecorino romano', 'emmental|emmentaler', 'muenster|munster', 'pepper jack', 'goat cheese|chevre', 'paneer', 'burrata'],
    ['taleggio', 'comte', 'raclette', 'limburger', 'reblochon', 'epoisses', 'asiago', 'fontina', 'jarlsberg', 'wensleydale', 'red leicester', 'double gloucester', 'caerphilly', 'brunost|gjetost', 'queso fresco', 'cotija', 'oaxaca', 'port salut', 'boursin', 'leerdammer', 'mimolette', 'tomme', 'scamorza', 'kasseri', 'labneh', 'quark', 'cambozola'],
  ] },
  { q: 'Name a bird that cannot fly', tiers: [
    ['penguin', 'ostrich', 'emu'],
    ['kiwi', 'dodo', 'cassowary'],
    ['rhea', 'kakapo', 'emperor penguin', 'takahe', 'weka', 'king penguin', 'moa', 'great auk'],
    ['flightless cormorant|galapagos cormorant', 'steamer duck', 'inaccessible island rail', 'elephant bird', 'kagu', 'adelie penguin', 'gentoo penguin', 'rockhopper penguin', 'chinstrap penguin', 'little penguin|fairy penguin|little blue penguin', 'galapagos penguin', 'magellanic penguin', 'macaroni penguin', 'humboldt penguin', 'african penguin', 'lord howe woodhen', 'titicaca grebe', 'auckland teal'],
  ] },
  { q: 'Name a currency in use today', tiers: [
    ['dollar|us dollar', 'euro', 'pound|pound sterling|british pound', 'yen'],
    ['peso', 'rupee', 'yuan|renminbi', 'swiss franc|franc', 'canadian dollar', 'australian dollar', 'ruble|rouble', 'won'],
    ['real', 'rand', 'lira', 'krona', 'krone', 'dirham', 'riyal|rial', 'shekel', 'baht', 'ringgit', 'rupiah', 'zloty', 'forint', 'dinar', 'naira'],
    ['kwacha', 'kwanza', 'lempira', 'quetzal', 'colon', 'cordoba', 'guarani', 'boliviano', 'sol', 'lari', 'dram', 'manat', 'som', 'tenge', 'tugrik', 'kip', 'kyat', 'taka', 'ngultrum', 'rufiyaa', 'pula', 'loti', 'lilangeni', 'dalasi', 'leone', 'cedi', 'birr', 'nakfa', 'ariary', 'ouguiya', 'leu', 'lev', 'denar', 'hryvnia', 'convertible mark', 'dong', 'afghani', 'paanga', 'tala', 'vatu', 'kina', 'gourde'],
  ] },
  { q: 'Name a famous painter', tiers: [
    ['vincent van gogh|van gogh', 'pablo picasso|picasso', 'leonardo da vinci|da vinci|leonardo', 'claude monet|monet', 'michelangelo'],
    ['rembrandt', 'frida kahlo|kahlo', 'salvador dali|dali', 'andy warhol|warhol', 'bob ross', 'raphael', 'johannes vermeer|vermeer'],
    ['henri matisse|matisse', 'pierre auguste renoir|renoir', 'paul cezanne|cezanne', 'edvard munch|munch', 'jackson pollock|pollock', 'georgia okeeffe|okeeffe', 'gustav klimt|klimt', 'edgar degas|degas', 'sandro botticelli|botticelli', 'caravaggio', 'francisco goya|goya', 'hokusai|katsushika hokusai', 'rene magritte|magritte', 'jmw turner|turner'],
    ['el greco', 'titian', 'diego velazquez|velazquez', 'pieter bruegel|bruegel|brueghel', 'hieronymus bosch|bosch', 'jan van eyck|van eyck', 'albrecht durer|durer', 'paul gauguin|gauguin', 'georges seurat|seurat', 'henri de toulouse lautrec|toulouse lautrec', 'wassily kandinsky|kandinsky', 'piet mondrian|mondrian', 'mark rothko|rothko', 'jean michel basquiat|basquiat', 'edward hopper|hopper', 'james mcneill whistler|whistler', 'john singer sargent|sargent', 'john constable|constable', 'caspar david friedrich', 'artemisia gentileschi|gentileschi', 'berthe morisot|morisot', 'mary cassatt|cassatt', 'egon schiele|schiele', 'amedeo modigliani|modigliani', 'marc chagall|chagall', 'joan miro|miro', 'david hockney|hockney', 'roy lichtenstein|lichtenstein', 'yayoi kusama|kusama', 'diego rivera|rivera', 'andrew wyeth|wyeth', 'norman rockwell|rockwell', 'hiroshige|utagawa hiroshige'],
  ] },
];
