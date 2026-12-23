/**
 * Currently Card - Curated Local Media Assets
 * The "Currently" catalog is fixed, so poster and cover art ships locally with the site.
 * This keeps rendering deterministic across localhost, GitHub Pages, Vercel, and the custom domain.
 */

export const SHOWS_AND_MOVIES = [
  {
    title: 'Taarak Mehta Ka Ooltah Chashmah',
    type: 'Series',
    genre: 'Sitcom',
    story: 'A dispute in one Mumbai flat soon becomes the whole housing society’s business.',
    cue: 'Follow a rumour from balcony to balcony. Which neighbour changes the story the most?',
    milestone: 'The show reached 4,000 episodes in 2024.',
    source: 'The Times of India',
    sourceUrl:
      'https://timesofindia.indiatimes.com/tv/news/hindi/taarak-mehta-ka-ooltah-chashmah-4000-episodes-producer-asit-kumarr-modi-collective-achievement/articleshow/107457990.cms',
    poster: 'assets/images/currently/taarak-mehta-ka-ooltah-chashmah.jpg',
    link: 'https://www.sonyliv.com/shows/taarak-mehta-ka-ooltah-chashmah',
    platform: 'SonyLIV',
  },
  {
    title: 'CID',
    type: 'Series',
    genre: 'Crime',
    story: 'A team of Mumbai detectives pieces together a case from the evidence left behind.',
    cue: 'Pause before the lab report. Which clue would change your theory?',
    milestone: 'In 2004, the team filmed a 111-minute episode in a single continuous shot.',
    source: 'The Times of India',
    sourceUrl:
      'https://timesofindia.indiatimes.com/tv/news/telugu/cid-returns-with-new-episodes-on-a-leading-telugu-tv-channel/articleshow/62539300.cms',
    poster: 'assets/images/currently/cid.jpg',
    link: 'https://www.sonyliv.com/shows/cid',
    platform: 'SonyLIV',
  },
  {
    title: 'Mahabharat',
    type: 'Series',
    genre: 'Epic',
    story:
      'Two branches of a royal family compete for a throne while old promises pull relatives in opposite directions.',
    cue: 'Pick one vow and follow its cost across generations. Who ends up paying for it?',
    poster: 'assets/images/currently/mahabharat.jpg',
    link: 'https://www.hotstar.com/in/tv/mahabharat/435',
    platform: 'Hotstar',
  },
  {
    title: 'Scam 1992',
    type: 'Series',
    genre: 'Drama',
    story:
      'A broker learns how money moves between Indian banks and the stock market. A reporter follows the paper trail.',
    cue: 'Listen for the theme when a trade starts to look like a gamble.',
    poster: 'assets/images/currently/scam-1992.jpg',
    link: 'https://www.sonyliv.com/shows/scam-1992',
    platform: 'SonyLIV',
  },
  {
    title: 'Mirzapur',
    type: 'Series',
    genre: 'Crime',
    story: 'A wedding in Mirzapur draws two brothers into the orbit of a powerful local family.',
    cue: 'Watch who sits, who stands and who waits for permission to speak.',
    poster: 'assets/images/currently/mirzapur.jpg',
    link: 'https://www.primevideo.com/detail/Mirzapur',
    platform: 'Prime',
  },
  {
    title: 'The Family Man',
    type: 'Series',
    genre: 'Thriller',
    story: 'An intelligence officer tries to keep a secret job from taking over family life.',
    cue: 'Notice how often a phone call turns a tense operation into a domestic comedy.',
    poster: 'assets/images/currently/the-family-man.jpg',
    link: 'https://www.primevideo.com/detail/The-Family-Man',
    platform: 'Prime',
  },
  {
    title: 'Breaking Bad',
    type: 'Series',
    genre: 'Crime',
    story: 'A chemistry teacher starts making methamphetamine with a former student.',
    cue: 'Watch a scene twice, once for the dialogue and once for the colours of the clothes and rooms.',
    poster: 'assets/images/currently/breaking-bad.jpg',
    link: 'https://www.netflix.com/title/70143836',
    platform: 'Netflix',
  },
  {
    title: 'Money Heist',
    type: 'Series',
    genre: 'Thriller',
    story:
      'A crew with city names takes over Spain’s Royal Mint under the direction of the Professor.',
    cue: 'Keep two lists in mind. What did the Professor plan, and what did the crew improvise?',
    poster: 'assets/images/currently/money-heist.jpg',
    link: 'https://www.netflix.com/title/80192098',
    platform: 'Netflix',
  },
  {
    title: 'Narcos',
    type: 'Series',
    genre: 'Crime',
    story:
      'The rise of the Colombian cocaine trade unfolds through the people running it and the agents pursuing them.',
    cue: 'Watch the cuts between archival footage and staged scenes. When does the narration change your allegiance?',
    poster: 'assets/images/currently/narcos.jpg',
    link: 'https://www.netflix.com/title/80025172',
    platform: 'Netflix',
  },
  {
    title: 'Squid Game',
    type: 'Series',
    genre: 'Thriller',
    story: 'Strangers in debt enter a tournament built around familiar playground games.',
    cue: 'Look for the rules hidden in the set before anyone explains them.',
    milestone: 'The first season earned six wins from 14 nominations at the 74th Emmy Awards.',
    source: 'Netflix',
    sourceUrl: 'https://about.netflix.com/en/news/squid-game-emmy-awards-press-conference',
    poster: 'assets/images/currently/squid-game.jpg',
    link: 'https://www.netflix.com/title/81040344',
    platform: 'Netflix',
  },
  {
    title: 'Stranger Things',
    type: 'Series',
    genre: 'Sci-fi',
    story:
      'A boy vanishes in Hawkins, Indiana. His friends give the mystery a vocabulary borrowed from their tabletop game.',
    cue: 'Listen to the low synth notes before the danger appears on screen.',
    poster: 'assets/images/currently/stranger-things.jpg',
    link: 'https://www.netflix.com/title/80057281',
    platform: 'Netflix',
  },
  {
    title: 'Formula 1: Drive to Survive',
    type: 'Series',
    genre: 'Sports',
    story:
      'Formula 1 drivers and team principals fight for points, contracts and a place on next year’s grid.',
    cue: 'Follow a midfield team for a race. A single point can change the mood of an entire garage.',
    poster: 'assets/images/currently/formula-1-drive-to-survive.jpg',
    link: 'https://www.netflix.com/title/80204890',
    platform: 'Netflix',
  },
  {
    title: 'KGF Chapter 1',
    type: 'Movie',
    genre: 'Action',
    story: 'Rocky’s climb through the underworld takes him into the Kolar gold mines.',
    cue: 'Notice how long the camera spends on a crowd’s reaction before it reveals Rocky.',
    poster: 'assets/images/currently/kgf-chapter-1.jpg',
    link: 'https://www.primevideo.com/detail/KGF',
    platform: 'Prime',
  },
  {
    title: 'RRR',
    type: 'Movie',
    genre: 'Action',
    story: 'Two men become friends in colonial India, each unaware of the other’s mission.',
    cue: 'Follow the fire and water imagery from the opening introductions into the action sequences.',
    milestone: '“Naatu Naatu” won the Oscar for original song in 2023.',
    source: 'The Academy',
    sourceUrl: 'https://www.oscars.org/oscars/ceremonies/2023',
    poster: 'assets/images/currently/rrr.jpg',
    link: 'https://www.netflix.com/title/81295574',
    platform: 'Netflix',
  },
  {
    title: 'Dangal',
    type: 'Movie',
    genre: 'Sports',
    story: 'A former wrestler trains his daughters Geeta and Babita to compete.',
    cue: 'Compare the early practice bouts with the tournament matches. Which moves can you recognise?',
    poster: 'assets/images/currently/dangal.jpg',
    link: 'https://www.netflix.com/title/80166185',
    platform: 'Netflix',
  },
  {
    title: 'Bajrangi Bhaijaan',
    type: 'Movie',
    genre: 'Drama',
    story: 'A man sets out to reunite a young Pakistani girl separated from her family in India.',
    cue: 'Notice how the girl steers their journey with gestures, glances and the occasional photograph.',
    poster: 'assets/images/currently/bajrangi-bhaijaan.jpg',
    link: 'https://www.primevideo.com/detail/Bajrangi-Bhaijaan',
    platform: 'Prime',
  },
  {
    title: 'PK',
    type: 'Movie',
    genre: 'Satire',
    story:
      'A visitor from another planet tries to make sense of the rituals people take for granted.',
    cue: 'Listen for ordinary phrases that become absurd when PK takes them literally.',
    poster: 'assets/images/currently/pk.jpg',
    link: 'https://www.netflix.com/title/80057473',
    platform: 'Netflix',
  },
  {
    title: 'Vikram',
    type: 'Movie',
    genre: 'Thriller',
    story: 'An investigator follows a string of killings through a maze of undercover identities.',
    cue: 'Keep track of who has actually seen each suspect and who is repeating a story.',
    poster: 'assets/images/currently/vikram.jpg',
    link: 'https://www.primevideo.com/detail/Vikram',
    platform: 'Prime',
  },
  {
    title: 'Jailer',
    type: 'Movie',
    genre: 'Action',
    story:
      'A retired prison officer is pulled back into conflict when his police officer son disappears.',
    cue: 'Watch the shift from quiet household routines to the first confrontation. What happens to the pace?',
    poster: 'assets/images/currently/jailer.jpg',
    link: 'https://www.primevideo.com/detail/Jailer',
    platform: 'Prime',
  },
  {
    title: 'Kantara',
    type: 'Movie',
    genre: 'Drama',
    story:
      'A forest officer and a village clash over land, tradition and who has the right to set boundaries.',
    cue: 'Listen for how the forest sounds change as the story moves from everyday work to ritual.',
    poster: 'assets/images/currently/kantara.jpg',
    link: 'https://www.netflix.com/title/81663360',
    platform: 'Netflix',
  },
  {
    title: 'Baahubali 2',
    type: 'Movie',
    genre: 'Epic',
    story: 'A son learns how a struggle over the throne shaped his father’s fate in Mahishmati.',
    cue: 'Look for matching gestures between father and son, especially in the way each addresses a crowd.',
    poster: 'assets/images/currently/baahubali-2.jpg',
    link: 'https://www.netflix.com/title/80218621',
    platform: 'Netflix',
  },
  {
    title: 'Pushpa',
    type: 'Movie',
    genre: 'Action',
    story: 'A labourer in the red sandalwood trade begins to challenge the people controlling it.',
    cue: 'Watch how Pushpa’s posture changes the balance of a negotiation before he speaks.',
    poster: 'assets/images/currently/pushpa.jpg',
    link: 'https://www.primevideo.com/detail/Pushpa',
    platform: 'Prime',
  },
  {
    title: 'Avengers: Endgame',
    type: 'Movie',
    genre: 'Sci-fi',
    story: 'The surviving Avengers search for a way to undo the damage left by Thanos.',
    cue: 'Pick one returning character and look for a shot that echoes an earlier film.',
    poster: 'assets/images/currently/avengers-endgame.jpg',
    link: 'https://www.disneyplus.com/movies/avengers-endgame',
    platform: 'Disney+',
  },
  {
    title: 'The Social Network',
    type: 'Movie',
    genre: 'Drama',
    story:
      'The birth of Facebook is retold through friendships that have turned into legal disputes.',
    cue: 'Close your eyes during the rowing sequence and listen to how the score sets the speed of each cut.',
    milestone: 'Trent Reznor and Atticus Ross won the 2011 original score Oscar for this film.',
    source: 'The Academy',
    sourceUrl: 'https://www.oscars.org/oscars/ceremonies/2011',
    poster: 'assets/images/currently/the-social-network.jpg',
    link: 'https://www.netflix.com/title/70132721',
    platform: 'Netflix',
  },
  {
    title: 'The Blind Side',
    type: 'Movie',
    genre: 'Sports',
    story:
      'This dramatisation follows Michael Oher’s school years and his path into American football.',
    cue: 'Watch whose perspective frames each scene. How often does Michael get to tell his own story?',
    milestone: 'Sandra Bullock won the 2010 leading actress Oscar for this role.',
    source: 'The Academy',
    sourceUrl: 'https://www.oscars.org/oscars/ceremonies/2010',
    poster: 'assets/images/currently/the-blind-side.jpg',
    link: 'https://www.netflix.com/title/70102660',
    platform: 'Netflix',
  },
  {
    title: '777 Charlie',
    type: 'Movie',
    genre: 'Drama',
    story: 'A solitary factory worker finds his routine upended by a stray Labrador.',
    cue: 'Watch the height of the camera. How does the journey feel when you see it from Charlie’s level?',
    poster: 'assets/images/currently/777-charlie.jpg',
    link: 'https://www.primevideo.com/detail/777-Charlie',
    platform: 'Prime',
  },
  {
    title: 'Fast Five',
    type: 'Movie',
    genre: 'Action',
    story: 'A crew of street racers gathers in Rio de Janeiro to pull off a heist.',
    cue: 'Before the chase, count how many different jobs the crew needs to fill beyond driving.',
    poster: 'assets/images/currently/fast-five.jpg',
    link: 'https://www.netflix.com/title/70157102',
    platform: 'Netflix',
  },
];

export const BOOKS = [
  {
    title: 'Atomic Habits',
    author: 'James Clear',
    type: 'Self-Help',
    cover: 'assets/images/currently/atomic-habits.jpg',
    link: 'https://www.amazon.com/Atomic-Habits-Proven-Build-Break/dp/0735211299',
    theme: 'Habits',
    year: '2018',
    tone: 'sand',
    facts: [
      ['15,670', 'Shelved as self-help'],
      ['1,461,281', 'Goodreads ratings'],
      ['4.30', 'Average rating'],
    ],
    summary:
      'The book on your pillow has a better chance of being read than the one on a shelf. Clear shows how a small change in what you see can change what you do every evening.',
    lessons: [
      [
        'Choose who you’re becoming',
        'A reader can have a busy day and still read a paragraph. Each small act makes the identity more believable.',
      ],
      [
        'Give it two minutes',
        'On a hard day, let a run begin and end with lacing your shoes and walking to the corner.',
      ],
      [
        'Borrow an existing cue',
        'When the kettle clicks off, open your notebook. An old routine can remind you to start a new one.',
      ],
      [
        'Keep the invitation in sight',
        'Leave a guitar beside your favorite chair and see how often you pick it up.',
      ],
      [
        'Make distractions inconvenient',
        'Charge your phone across the room. Getting up gives you a moment to reconsider the next scroll.',
      ],
      [
        'Practice returning',
        'A skipped morning is a good reason to make tomorrow’s version smaller. Keep the next appointment.',
      ],
    ],
    tasks: [
      'Pick a habit you can start in two minutes.',
      'Choose what comes just before it.',
      'Leave one visible cue out tonight.',
    ],
    readIf: 'you make ambitious plans on Sunday and lose the rhythm by Thursday.',
  },
  {
    title: 'Steve Jobs',
    author: 'Walter Isaacson',
    type: 'Biography',
    cover: 'assets/images/currently/steve-jobs.jpg',
    link: 'https://www.amazon.com/Steve-Jobs-Walter-Isaacson/dp/1451648537',
    theme: 'Biography',
    year: '2011',
    tone: 'slate',
    facts: [
      ['Apple', 'Company'],
      ['Pixar', 'Animation'],
      ['NeXT', 'Computing'],
    ],
    summary:
      'Walter Isaacson follows a product from a sketch to a shipping deadline, then turns to the people in the room. Their accounts complicate the familiar story of a lone inventor.',
    lessons: [
      [
        'Look at the parts nobody sees',
        'Jobs cared about the arrangement of components inside a case. Craft had an audience even when the buyer never looked.',
      ],
      [
        'Give a decision a deadline',
        'A working demonstration made the Macintosh team choose which ideas were ready to ship.',
      ],
      [
        'Make room for specialists',
        'The people who knew lettering, packaging and materials gave Apple products their character.',
      ],
      [
        'Follow the whole experience',
        'The iPod became easier to use when the team considered how music got onto it in the first place.',
      ],
      [
        'Listen to the other witnesses',
        'A manager’s inspiring deadline can be an engineer’s lost weekend. Isaacson preserves both accounts.',
      ],
      [
        'Study the second act',
        'The years away from Apple gave Jobs a different education at NeXT and Pixar.',
      ],
    ],
    tasks: [
      'Try one product as a first-time user.',
      'Write down the first moment of confusion.',
      'Remove one unnecessary decision.',
    ],
    readIf: 'you want to know who did the work behind a familiar object.',
  },
  {
    title: 'The Ramayana',
    author: 'Valmiki',
    type: 'Epic',
    cover: 'assets/images/currently/the-ramayana.jpg',
    link: 'https://www.amazon.com/s?k=The+Ramayana+Valmiki',
    theme: 'Exile',
    year: '',
    tone: 'brick',
    facts: [
      ['Ayodhya', 'Home'],
      ['14 years', 'Exile'],
      ['Lanka', 'Destination'],
    ],
    summary:
      'A promise made in a palace sends Rama into the forest. Each person who follows him, stays behind or joins the search for Sita must decide what loyalty requires.',
    lessons: [
      [
        'Start with the promise',
        'Rama accepts the cost of a pledge his father made. Ask who else must bear it.',
      ],
      [
        'Watch Sita choose',
        'Her decision to leave the palace changes an exile imposed on one person into a shared journey.',
      ],
      [
        'Notice the empty throne',
        'Bharata keeps Rama’s sandals as a sign that he holds power on another’s behalf.',
      ],
      [
        'Follow the messenger',
        'Hanuman must find Sita and give her a reason to trust a stranger. A ring carries the proof.',
      ],
      [
        'Read across the battlefield',
        'Vibhishana risks his place in his family when he challenges Ravana’s judgment.',
      ],
      [
        'Compare tellings',
        'A change in whose voice tells an episode can change how a familiar choice feels.',
      ],
    ],
    tasks: [
      'Choose one forest episode.',
      'Retell it from Sita’s point of view.',
      'Compare it with another telling.',
    ],
    readIf: 'you enjoy stories where two sincere promises can pull a family apart.',
  },
  {
    title: 'Bhagavad Gita',
    author: 'Vyasa',
    type: 'Scripture',
    cover: 'assets/images/currently/bhagavad-gita.jpg',
    link: 'https://www.amazon.com/s?k=Bhagavad+Gita',
    theme: 'Duty',
    year: '',
    tone: 'saffron',
    facts: [
      ['18', 'Chapters'],
      ['Arjuna', 'Questioner'],
      ['Krishna', 'Teacher'],
    ],
    summary:
      'An archer lowers his bow when he recognizes the people across the battlefield. In the pause before the fighting begins, Arjuna and Krishna examine what it means to act well.',
    lessons: [
      [
        'Name the conflict',
        'Arjuna can describe what victory would cost him before he knows what to do. That honesty starts the conversation.',
      ],
      [
        'Ask a better question',
        'When arguments leave him stuck, Arjuna asks for instruction and makes room for a reply.',
      ],
      [
        'Separate effort from reward',
        'You can prepare a careful argument. You cannot decide in advance how another person will receive it.',
      ],
      [
        'Watch attention wander',
        'The practice of meditation includes the ordinary work of bringing a restless mind back.',
      ],
      [
        'Look beyond a single role',
        'The vision of Krishna’s universal form unsettles Arjuna’s sense of his own importance.',
      ],
      [
        'Return to the choice',
        'After hearing the teaching, Arjuna must reflect and decide how he will act.',
      ],
    ],
    tasks: [
      'Name a decision you have postponed.',
      'List what you can influence.',
      'Choose one action you can take today.',
    ],
    readIf: 'you are weighing a responsibility whose outcome you cannot control.',
  },
  {
    title: 'The Holy Bible',
    author: 'Various',
    type: 'Scripture',
    cover: 'assets/images/currently/the-holy-bible.jpg',
    link: 'https://www.amazon.com/s?k=Holy+Bible',
    theme: 'Scripture',
    year: '',
    tone: 'indigo',
    facts: [
      ['Psalms', 'Poetry'],
      ['Proverbs', 'Wisdom'],
      ['Luke', 'Gospel'],
    ],
    summary:
      'A lament, a proverb and a parable make very different demands on a reader. Following one question across these forms reveals how many voices the Bible holds.',
    lessons: [
      [
        'Find the speaker',
        'In Job, the friends offer confident explanations for suffering. The ending asks you to reconsider their certainty.',
      ],
      [
        'Listen for repetition',
        'A repeated line in a psalm can sound different after a verse of grief or praise.',
      ],
      [
        'Read proverbs together',
        'Two adjacent sayings in Proverbs 26 offer different responses to a fool. Context changes the advice.',
      ],
      [
        'Trace a question',
        'In the story of the good Samaritan, a question about who counts as a neighbor becomes one about who acted like one.',
      ],
      [
        'Picture the audience',
        'The letters address communities with particular arguments, needs and customs. Identify those before applying the advice.',
      ],
      [
        'Compare translations',
        'A familiar sentence can become surprising again when another translator chooses a different verb.',
      ],
    ],
    tasks: [
      'Read one short psalm aloud.',
      'Mark the line where the mood changes.',
      'Write a question in the margin.',
    ],
    readIf: 'you like returning to a short passage and finding a different voice each time.',
  },
  {
    title: 'Dune',
    author: 'Frank Herbert',
    type: 'Sci-Fi',
    cover: 'assets/images/currently/dune.jpg',
    link: 'https://www.amazon.com/Dune-Frank-Herbert/dp/0441172717',
    theme: 'Ecology',
    year: '1965',
    tone: 'desert',
    facts: [
      ['Arrakis', 'Planet'],
      ['Spice', 'Resource'],
      ['Fremen', 'People'],
    ],
    summary:
      'On Arrakis, a drop of water has a price and a desert plant can be a political act. Paul Atreides inherits a struggle shaped by ecology, empire and belief.',
    lessons: [
      [
        'Follow the water',
        'A stillsuit tells you how costly a breath can be. Much of Fremen etiquette makes sense once you understand that cost.',
      ],
      [
        'Map the dependency',
        'The empire needs spice for travel. A remote desert therefore has leverage over distant planets.',
      ],
      [
        'Read the epigraphs',
        'Princess Irulan writes as if Paul were already history. Compare her certainty with the frightened boy in the scene.',
      ],
      [
        'Question the prophecy',
        'Some stories about a coming savior were planted deliberately. Watch who benefits when people believe them.',
      ],
      [
        'Think in generations',
        'The Fremen plan for a greener planet requires people to work for a future they may never see.',
      ],
      [
        'Treat foresight with care',
        'Paul can imagine several futures. Knowing what might happen makes choosing a path more difficult.',
      ],
    ],
    tasks: [
      'Sketch the route spice takes.',
      'Mark who controls each step.',
      'Find one detail that explains a Fremen custom.',
    ],
    readIf: 'you want a planet to feel as important as its hero.',
  },
  {
    title: 'The Lord of the Rings',
    author: 'J.R.R. Tolkien',
    type: 'Fantasy',
    cover: 'assets/images/currently/the-lord-of-the-rings.jpg',
    link: 'https://www.amazon.com/Lord-Rings-J-R-R-Tolkien/dp/0544003411',
    theme: 'Fellowship',
    year: '1954–55',
    tone: 'forest',
    facts: [
      ['3', 'Volumes'],
      ['9', 'Companions'],
      ['Mordor', 'Destination'],
    ],
    summary:
      'The Ring offers each bearer a different reason to keep it. The road from the Shire tests whether friendship can survive exhaustion, fear and the temptation to do good by force.',
    lessons: [
      [
        'Watch the small decisions',
        'Bilbo’s earlier choice to spare Gollum changes what becomes possible long after Bilbo has left the road.',
      ],
      [
        'Read the landscape',
        'The pace of a chapter changes with the terrain. A marsh makes a very different demand from a mountain pass.',
      ],
      [
        'Study the offer',
        'The Ring speaks to what each person already values. Boromir imagines saving his city.',
      ],
      [
        'Count the ordinary work',
        'Sam cooks, packs and remembers the way home. The quest depends on these quiet acts of care.',
      ],
      [
        'Follow the divided story',
        'After the fellowship breaks, the reader knows things the characters cannot. Notice when hope has to survive without news.',
      ],
      [
        'Take the return seriously',
        'The journey changes what the hobbits can do when trouble reaches their own door.',
      ],
    ],
    tasks: [
      'Trace one day on the map.',
      'Mark a moment when someone offers mercy.',
      'Read a walking song aloud.',
    ],
    readIf: 'you want a long journey that still has something to say about coming home.',
  },
  {
    title: 'Mrityunjay',
    author: 'Shivaji Sawant',
    type: 'Marathi',
    cover: 'assets/images/currently/mrityunjay.jpg',
    link: 'https://www.amazon.com/s?k=mrityunjay+shivaji+sawant',
    theme: 'Belonging',
    year: '1967',
    tone: 'copper',
    facts: [
      ['Karna', 'Central voice'],
      ['Anga', 'Kingdom'],
      ['Marathi', 'Language'],
    ],
    summary:
      'Shivaji Sawant lets several people tell the story of Karna. Each knows a different part of his life, and none can settle what he owes to the friend who first recognized him.',
    lessons: [
      [
        'Track the changing voice',
        'A scene that feels inevitable to Karna looks different to someone who knows his birth story.',
      ],
      [
        'Notice the public insult',
        'The question of lineage at the tournament makes social rank a barrier to showing skill.',
      ],
      [
        'Look at the gift of Anga',
        'Duryodhana offers Karna a kingdom. Gratitude for that moment shapes decisions for years.',
      ],
      [
        'Hear the family’s version',
        'Vrushali’s account brings the consequences of public honor into the home.',
      ],
      [
        'Consider the cost of generosity',
        'Karna gives away protection he may need. Ask where generosity ends and pride begins.',
      ],
      [
        'Leave room for disagreement',
        'Admiring Karna’s endurance can coexist with questioning the side he chooses in war.',
      ],
    ],
    tasks: [
      'Choose an episode told by Karna.',
      'List what another speaker knows.',
      'Write one question for each of them.',
    ],
    readIf: 'you have wondered how the Mahabharata looks from Karna’s side.',
  },
  {
    title: 'Shyamchi Aai',
    author: 'Sane Guruji',
    type: 'Marathi',
    cover: 'assets/images/currently/shyamchi-aai.jpg',
    link: 'https://www.amazon.com/s?k=shyamchi+aai+sane+guruji',
    theme: 'Memory',
    year: '1935',
    tone: 'rose',
    facts: [
      ['Shyam', 'Narrator'],
      ['Konkan', 'Setting'],
      ['Marathi', 'Language'],
    ],
    summary:
      'In evening conversations, Shyam brings his mother back through chores, meals and small mistakes. The lessons stay with him because he remembers precisely how she treated people.',
    lessons: [
      [
        'Begin with a small scene',
        'A child’s wet feet and a clean patch of cloth carry a lesson that a lecture could easily lose.',
      ],
      [
        'Listen to the adult narrator',
        'Shyam remembers childhood from a distance. Notice where gratitude changes the way he tells a story.',
      ],
      [
        'Pay attention to work',
        'Meals and household tasks reveal the time and effort behind an act of care.',
      ],
      [
        'Read the silences',
        'A parent can protect a child’s dignity by choosing when and where to correct a mistake.',
      ],
      [
        'Notice what gets shared',
        'A family with little to spare still faces choices about hospitality. Small gifts acquire weight.',
      ],
      [
        'Tell the story aloud',
        'The evening frame invites listeners into the memory. Read one scene to someone who knows your family.',
      ],
    ],
    tasks: [
      'Recall an ordinary childhood meal.',
      'Write down who prepared it.',
      'Share the memory with someone close.',
    ],
    readIf: 'a familiar household object can bring a whole person back to you.',
  },
];
