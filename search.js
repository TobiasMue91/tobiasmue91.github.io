// Catalogue search, shared by the home page (arcade.js) and 404.html.
//
// CatalogueSearch.find(entries, query) -> {list, fuzzy}: entries that contain every word of
// the query, best match first. A word counts most in the title, then in the file name, the
// kind and tags, then the description, so "pdf" lists the PDF tools before a page that only
// mentions one. A word may be answered by another that means the same (SAME: photo, picture, image),
// for a little less, and a query that is one of a page's ALIASES puts that page first.
// If nothing contains all the words, these are tried in turn and `fuzzy` is true: words written
// apart or together ("stop watch"), words one or two typos away, and last the entries that have
// the weightier words of the query. A single word nothing knows still finds nothing.
// CatalogueSearch.learn(words) adds data/search_words.json: per page the everyday words for what it does ("flash cards",
// "turn video sideways"). They count less than a name, and pages load them once somebody starts to search.
// CatalogueSearch.place(query) -> a page beside the catalogue the query asks for ("offline games"), or undefined.
// Test: node test/catalogue_search.mjs (test/catalogue_queries.tsv holds what people type)
(function (root) {
    // Words people add to a query that say nothing about which page they want.
    const FILLER = new Set(('a an the to for of and or with in on at by from into it is be my me your i you we us do does can how what '
        + 'that this some any want need please free online browser web app website best good make making made get use using '
        + 'something someone without take show am are really '
        + 'play put out look like looks have has been kind should would when which if so there all give want wants several many much').split(' '));
    const TYPE_WORDS = {game: 'game', games: 'game', tool: 'tool', tools: 'tool'};
    // Words that ask for the same thing. Only true equals belong here: a word that merely lies near ("cut" and
    // "crop") sends people to the wrong page. What only one page is called goes into ALIASES.
    const SAME = new Map();
    for (const line of ['image picture photo pic photograph', 'merge combine join', 'maker generator creator builder',
        'compress shrink smaller reduce compressor', 'resize rescale', 'cut trim', 'cutter trimmer', 'remove delete remover', 'background bg',
        'convert converter conversion', 'translate translator translation', 'color colour', 'gray grey', 'edit editor', 'compare comparison',
        'extract extractor', 'rotate rotator', 'split splitter', 'count counter', 'calculate calculator calc', 'viewer reader opener',
        'read reader', 'solve solver', 'check checker', 'record recorder', 'pick picker', 'test tester', 'mp4 video', 'mp3 audio', 'jpg jpeg',
        'math maths', 'soccer football', 'draw drawing', 'race racing', 'shoot shooter shooting', 'film movie',
        'unlock unlocker', 'two 2', 'three 3', 'four 4', 'five 5', 'eight 8']) {
        const group = line.split(' ');
        for (const w of group) SAME.set(w, [...(SAME.get(w) || []), ...group.filter(o => o !== w)]);
    }
    // Names a page is looked for under but does not carry in its own title or description; commas part the phrases.
    const ALIASES = {
        // games
        '8-ball': 'pool, billiards', alibi: 'couple game, party game', animals: 'cat game, game for cats', artillery: 'tank game, tanks',
        asteroids_3d: 'space shooter', aye_or_nay: 'convince the ai, pirate game', bingo: 'housie', blackjack: '21, twenty one',
        bicycle_ride: 'bike game, cycling game, bike ride, bike riding game, year round, photography game, calendar maker game, four seasons', blind_crest: 'blind crest, car game, racing game, driving game, car racing, time trial, trackmania, polytrack, racing track builder, race track editor, stunt cars', blobby_volley: 'volleyball', blockdrop: 'tetris, falling blocks',
        bottom_of_the_sea: 'ocean game, idle game', brain_training: 'brain age, dr kawashima, gehirnjogging, mental maths, handwriting game', breakout: 'arkanoid, brick breaker', bubble_break: 'pop it, bubble wrap', catchcircle: 'catch circle',
        chain_reaction: 'chain reaction', checkers: 'draughts', color_guessing_game: 'guess the color',
        connect_four: 'connect 4, 4 in a row, four in a row, 4 wins', contents_may_vary: 'idle game, clicker game, cookie clicker, incremental',
        crazy_eights: 'uno, mau mau', darts: 'dartboard, dart board, 501, 301, pub game', dead_letter: 'cryptogram, cryptoquote', deep_miner: 'motherload, digging game', doodling: 'doodle',
        downhill_dreamer: 'tiny wings', duck_hunt: 'shooting, duck hunt', emoji_horde_survival: 'vampire survivors',
        emoji_match_three: 'match 3, match three, candy crush, bejeweled', emoji_puzzle_mania: 'hidden object, find the odd one out',
        escape_the_maze: 'maze, labyrinth', escapement: 'pinball', scribble_inn: 'fake artist, impostor artist, imposter artist, drawing party game, draw and guess, pictionary, montagsmaler, skribbl, telephone pictionary, gartic phone, stille post, telestrations, exquisite corpse, cadavre exquis, heads bodies and legs, drawful, zeichenspiele', family_feud: 'family feud', fathom: 'typing practice',
        firefly_jar: 'cozy game, relaxing game', flappy_bird: 'flappy', fling: 'angry birds', frogger: 'cross the road, crossy road',
        getting_up_here: 'getting over it', gulp: 'frog game, incremental game, clicker game, upgrade game', hangman: 'galgenmännchen', hummingbird: 'singing game, voice control', icy_tower: 'icy tower, tower jump, tower climbing game',
        interactive_buddy: 'kick the buddy, ragdoll', jump: 'doodle jump', kurve: 'zatacka, curve fever, tron curve game', lanternwind: 'flying game',
        lights_out: 'lights out', liquid_war: 'army game', living_rps: 'rock paper scissors simulation', lumenwright: 'laser puzzle, mirrors',
        mastermind: 'bulls and cows', memory_match: 'memory, memory game, matching pairs, pairs, concentration', menagerie: 'natural selection, evolution game',
        mind_meter: 'human benchmark, brain training, brain test', mini_tower_defense: 'td game', monkeytype: 'wpm typing speed, typing test', moorhuhn: 'crazy chicken, moorhuhn',
        cul_de_slash: 'sword fighting game, sword game, action rpg, role playing game, first person rpg, knight game, parry game, boss fights, skill tree, don quixote, imagination, first person melee',
        mushy_peas: 'demolition simulator, destruction game, destroy city, smash game, wrecking game, teardown, rage room, theme park, first person', mystery_ai: 'detective game, murder mystery, crime game', nine_holes: 'crazy golf, putt putt', nonogram: 'picross, griddler, hanjie, printable nonogram',
        number_guess: 'guess the number, higher or lower', obstacle_dodge: 'dodge game', one_evening: 'detective game, whodunit', peggle: 'pachinko, peg shooter, peg game',
        pingu_throw: 'yeti sports, penguin game', procession: 'slay the spire', pulseforge: 'guitar hero, music game, rhythm game, osu',
        push_mine: 'pushups, fitness game', qix: 'xonix', rack: 'scrabble', reversi: 'othello', rock_paper_scissors_mp: 'roshambo, stone paper scissors',
        rubiks_cube: 'rubix cube, magic cube', scatter: 'pacman, pac man', selfsame: 'time loop', shopfloor: 'factorio, factory game, automation game, conveyor belt game, assembly line',
        simon_says: 'simon, repeat the pattern', solitaire: 'klondike patience', space_invaders: 'galaga, alien shooter', spider_solitaire: 'spider, spider cards, spider patience',
        sql_minifier: 'sql beautifier, pretty print sql, sql formatter', sprocket: 'jump and run, super mario', stack_tower: 'stack', strata: 'falling sand, powder game, sandbox', suika: 'watermelon game, fruit merge',
        sudoku: 'soduko, sodoku, printable sudoku', sunset_hoops: 'basketball shooting', tic_tac_toe_mp: 'tik tak toe, noughts and crosses, xo', tilt_maze: 'ball maze, marble labyrinth',
        timberbound: 'lumberjack, tree cutting', topple: 'party game', two_truths_one_lie: 'icebreaker', typing_game: 'typing race, learn to type, typing game, typing test',
        void: 'hole io', void_runner: 'endless runner', webcraft: 'minecraft', water_sort: 'color sort, ball sort, sort puzzle, liquid sort, bottle sort, tube sort, sortpuz, fish sort, bird sort, sorting game',
        whac: 'whack a mole',
        who_wants_to_be_a_millionaire: 'quiz, quiz game, trivia, general knowledge', word_rain: 'falling words', word_search: 'wordsearch, find words, printable word search',
        worms: 'worms armageddon', yahtzee: 'kniffel, dice game, yatzy',
        // tools
        '1337': 'hacker text, l33t speak', age_calculator: 'how old am i, birthday calculator',
        ai_text_naturalizer: 'humanize ai text, chatgpt text sound human, rewrite text',
        animal_age_calculator: 'cat age in human years, dog age in human years, how old is my cat dog',
        animal_size_comparison: 'how big is a blue whale, dinosaur size, size of dinosaurs, megalodon size, t rex size, tyrannosaurus rex, velociraptor size', app_creator: 'vibe coding',
        archive_tool: 'zip rar 7z tar unzip', audio_cutter: 'trim mp3, ringtone maker, cut a piece out of a song, cut song, shorten song', audio_normalizer: 'make mp3 louder, volume booster, increase volume',
        audio_pitch_shifter: 'change key of song, nightcore, transpose', binary_to_text_converter: 'binary code translator, 01, binary decoder, ascii to binary, my name in binary', bloomplan: 'plant watering, how often to water plants, watering calendar, houseplant care, watering reminder, plants toxic to cats, plants safe for dogs, monstera, orchid, succulent',
        bmi_calculator: 'body mass index, am i overweight', calculator: 'calc, fraction calculator, sin cos tan, math, maths',
        character_map_explorer: 'special characters, symbols, copy paste symbols, unicode', chord_identifier: 'guitar chord finder, chord finder, what chord am i playing',
        clock: 'alarm clock, world time, what time is it', code_case_converter: 'camel case, snake case',
        code_diff: 'compare two texts, text compare, compare, diff, diff checker, compare files, compare word documents, compare contracts', code_minifier: 'javascript minifier, css minifier',
        color_blindness_simulator: 'colorblind', color_picker: 'what colour is this, color code, html color',
        html_table_generator: 'html table maker, html table builder, excel to html table, csv to html table, html table editor, table code generator, css table generator',
        markdown_table_generator: 'excel to markdown, csv to markdown, markdown table editor, markdown table formatter, github table, readme table', css_keyframe_editor: 'css animation, css animations, css animation generator, keyframe generator, css keyframes, fade in animation, animate css', cps_test: 'click speed test, clicks per second, how fast can i click, click test, spacebar test, spacebar counter, right click test, jitter click, butterfly click, tap speed', cron_expression_builder: 'crontab, cron job, crontab generator, cron parser, quartz cron, cron schedule',
        daily_quote_generator: 'inspirational quotes, quote of the day, motivational quotes, famous quotes',
        date_calculator: 'day counter, days until, how many days',
        printable_calendar: 'calendar maker, calendar generator, calendar 2027, calendar 2028, year planner, wall calendar, monthly calendar, blank calendar',
        decision_wheel: 'wheel of names, spin the wheel, random name picker, wheel of fortune, raffle',
        descriptocraft: 'adjectives, adjectives to describe a person', dos_player: 'dosbox, old dos games',
        loan_calculator: 'mortgage calculator, mortgage repayment calculator, home loan, car loan, car payment calculator, auto loan, emi calculator, monthly payment, amortization schedule, how much can i borrow, pay off mortgage early, overpayment calculator, interest calculator, credit, refinance, student loan',
        jpg_to_pdf: 'images to pdf, image to pdf, pictures to pdf, photos to pdf, png to pdf, jpeg to pdf, heic to pdf, screenshot to pdf, screenshots to pdf, combine photos into one pdf, img2pdf, webp to pdf',
        document_scanner: 'adobe scan, camscanner, microsoft lens, office lens, genius scan, photo to pdf, picture to pdf, scan to pdf, receipt scanner, scan paper, make photo look scanned',
        drawing_for_kids: 'coloring pages, colouring pages, coloring book, colouring book, coloring sheets, printable coloring pages, paint, painting', emoji_search: 'emoji copy and paste, emojis, smiley, emoji keyboard, emoji list',
        epub_reader: 'ebook reader, open epub',
        everything_converter: 'file converter, word to pdf, docx to pdf, doc to pdf, powerpoint to pdf, pptx to pdf, ppt to pdf, excel to pdf, xlsx to pdf, epub to pdf, odt to pdf, rtf to pdf, excel to json, heic mp3 mp4 mov docx jpg png webp, heic to jpg, mp4 to mp3, video to mp3, extract audio from video',
        expense_splitter: 'splitwise tricount settle up debts bill whom roommates travel shared costs, split expenses',
        family_tree_builder: 'ancestry, genealogy, gedcom viewer, ged file, family tree maker, pedigree chart', favicon_generator: 'ico converter, png to ico', file_renamer: 'bulk rename, batch rename',
        file_size_converter: 'mb to gb, gb to mb, bytes', file_type_identifier: 'unknown file, what kind of file is this',
        flashcard_creator: 'anki, quizlet, vocabulary trainer, index cards, study cards, learn vocabulary, printable flashcards', focus_noise: 'white noise, brown noise',
        gptranslator: 'google translate, translate, translator, english to german, english to spanish', grammar_check: 'spell check, grammarly, proofread',
        graphing_calculator: 'desmos, function plotter, plot a function', handwriting_to_font: 'make my own font, font maker, custom font',
        hash_generator: 'sha256, sha1, checksum', hourly_rate_calculator: 'how much do i earn, wage calculator, salary pay timesheet, what should i charge per hour',
        household_planner: 'chore chart, cleaning schedule', html_link_extractor: 'get all links, extract urls',
        image_background_remover: 'transparent cutout, remove background', image_color_extractor: 'color from image, eyedropper',
        image_comparison_slider: 'before and after photo', image_compressor: 'shrink reduce, photo file size, photo smaller than 200 kb',
        image_converter: 'jpg jpeg png webp gif, png to jpg, jpg to png, webp to png, webp to jpg, heic to jpg, iphone photo to jpg', image_cropper: 'crop, cut picture',
        passport_photo: 'passport picture, passport photo maker, id photo, id picture, biometric photo, visa photo, visa picture, passport size photo, 2x2 photo, 35x45 photo, green card photo, dv lottery photo, passbild, passfoto',
        image_editor: 'photoshop, photo editor', image_exif_data_viewer: 'photo metadata, where was photo taken, when was photo taken, heic metadata',
        image_noise_reducer: 'denoise, grainy photo fix, grain', image_placeholder_generator: 'dummy image', image_resizer: 'shrink scale, enlarge image',
        image_splitter: 'photo grid, instagram grid, carousel', image_to_ascii_converter: 'text art, picture to text art',
        image_to_sketch_converter: 'photo to drawing, pencil drawing, make a photo look like a drawing', image_to_svg_converter: 'jpg to svg, png to vector, vectorize image, vectorise, vectorizer, image tracer, image trace, trace a picture, raster to vector, bitmap to vector, logo to vector, vector logo, convert to svg, cricut svg, svg for cricut, png to dxf, jpg to dxf, png to eps, jpg to eps, vinyl cutter, laser cutting file, potrace, signature to svg',
        image_to_text_converter: 'ocr, text from picture, copy text from image',
        interactive_periodic_table: 'chemistry, chemical elements, periodic table of elements, element lookup, molar mass calculator, molecular weight calculator, formula weight, atomic mass, atomic weight, grams to moles, electron configuration, electronegativity chart, ionization energy, melting point of elements, 3d atom, ptable', invoice_generator: 'bill maker',
        json_formatter: 'json beautifier, pretty print json, json viewer, json validator', jwt_decoder: 'token decoder, json web token, jwt debugger, jwt verifier, verify jwt signature, bearer token, decode access token, id token', keyboard_tester: 'keyboard test, check if my keyboard keys work, broken key',
        latex_editor: 'overleaf, latex to pdf, tex editor, tex viewer, open tex file, latex preview, bibtex, beamer', learn_piano: 'piano lessons, piano course, piano tutorial, learn keyboard, keyboard lessons, play piano, piano for beginners, virtual piano, online piano, piano app, synthesia, simply piano, flowkey, skoove, sight reading, note reading, read sheet music, sheet music, learn notes, piano songs, music lessons', letter_frequency_counter: 'letter counter', lorem_ipsum: 'dummy text, filler text, blindtext',
        metadata_cleaner: 'remove location from photo, remove exif, strip metadata', minify: 'compress',
        mojibake_fixer: 'strange symbols instead of letters, encoding repair, utf 8 broken text, fix weird characters in my text', mouse_accuracy_test: 'aim trainer',
        movie_script_generator: 'screenplay', music_video_maker: 'music visualizer', name_generator: 'baby names, girl names, boy names',
        number_converter: 'binary to decimal, decimal to binary, hex to decimal, binary converter',
        e_number_converter: 'scientific notation converter, scientific notation calculator, standard form, big number converter, exponential notation, engineering notation, number suffixes, what comes after trillion',
        number_to_words_converter: 'numwords, write a cheque in words, check amount', online_business_card_maker: 'visiting card',
        online_color_palette_generator: 'colour scheme, color combinations, matching colors, colour wheel, color pallete', online_dice_roller: 'roll a die, dice, d20, dnd dice',
        online_kanban_board: 'trello', online_music_player: 'mp3 player, play mp3, play flac, music library, local music, audio player, winamp', online_notepad: 'notes, text editor', online_pixel_art_editor: 'piskel, aseprite',
        online_qr_code_reader: 'scan qr code, qr scanner, barcode scanner', online_signature_maker: 'draw signature, handwritten signature',
        online_text_case_converter: 'uppercase, lowercase, capitalize text, all caps, change caps to lowercase, title case, capital letters',
        online_video_editor: 'video maker movie maker merge videos capcut clipchamp imovie, add text to video, add music to video, make a video, edit a video',
        online_voice_recorder: 'record my voice, dictaphone, microphone recorder', online_webcam_filters: 'camera filters, photo booth, webcam effects',
        online_word_scrambler: 'unscramble worksheet', opposite_finder: 'antonyms',
        overtone: 'guitar tuner, tuner, pitch detector, vocal pitch monitor, singing pitch, tune my guitar',
        password_generator: 'random password, strong password, passphrase',
        password_strength_checker: 'is my password safe secure, how strong is my password, test password',
        paste_to_download: 'save clipboard to file, clipboard to png jpg, paste screenshot, save screenshot, save text as file, excel to csv', paste_table: 'copy table from website, table to excel', pdf_compressor: 'shrink pdf, reduce pdf size, make pdf smaller, compress pdf to 200kb, compress pdf to 100kb, compress pdf to 1mb, pdf too big for email, pdf too large', pdf_editor: 'write on pdf, fill pdf, edit text in pdf, change text in pdf, edit words in pdf, replace text in pdf, change date on pdf, whiteout pdf, white out text, erase text from pdf, typewriter pdf, correct a typo in a pdf', pdf_merger: 'combine join, one pdf',
        pdf_merger: 'merge pdf, merge pdfs, combine pdf, join pdf, join pdfs, join two pdfs, put several pdfs into one',
        pdf_page_rotator: 'turn pdf upside down, sideways pdf', pdf_password_unlocker: 'unlock pdf, remove pdf password',
        pdf_sign: 'e signature, sign document', pdf_splitter: 'extract pdf pages, take one page out of a pdf, separate pdf pages',
        percentage_calculator: 'percent off, discount calculator, percentage increase', photo_filter_editor: 'instagram filters, black and white photo',
        physics_simulator: 'gravity simulator, physics sandbox', pixel_art_animator: 'sprite animation, animated gif maker',
        pixelate: 'blur face, censor image, blur picture', planet_size_comparison: 'solar system, solar system model, planets, moon, how big is jupiter compared to earth, how many earths fit in the sun',
        pomodoro_timer: 'study timer, focus timer',
        prompt_injection_sanitizer: 'scanner checker jailbreak invisible zero width characters ascii smuggling',
        barcode_generator: 'barcode maker, create barcode, ean, ean-13, upc, isbn barcode, code 128, code 39, gs1, itf-14, label maker, strichcode',
        qr_generator: 'qr code maker, create qr code, qr code, qr, wifi qr code, vcard qr code, contact qr code', radial_spectrum_visualizer: 'audio visualizer, music visualizer',
        random_number_generator: 'lottery numbers, rng', reaction_time_trainer: 'reaction time test, reflex test, human benchmark',
        reading_time_estimator: 'how long does my speech take, speech length', recipe_converter: 'cooking converter, cups to grams', regex_tester: 'regexp, regex explainer, regex checker, python regex, find and replace with regex, match pattern',
        regexpress: 'regex generator, text to regex', running_pace_calculator: 'marathon time',
        sensitive_data_redactor: 'black out text in pdf, censor document, anonymize', seo_meta_tag_generator: 'open graph, serp preview',
        sleep_cycle_calculator: 'bedtime calculator, when should i go to bed', pdf_to_image_converter: 'save pdf pages as pictures', sleeve: 'mp3 tag editor, id3',
        sober_time_tracker: 'days sober, quit drinking, how many days have i been sober', sound_effect_generator: '8 bit sounds, sfxr, explosion noise', speed_reading_trainer: 'read faster',
        sports_plan_generator: 'workout plan, training plan', subtitle_timing_shifter: 'srt sync, subtitle sync, subtitles out of sync, srt to vtt, vtt to srt, ass to srt, garbled subtitles',
        sudoku_solver: 'solve my sudoku', synonym_finder: 'thesaurus, another word for',
        temperature_converter: 'celsius to fahrenheit, fahrenheit to celsius, kelvin',
        text_to_speech: 'read text out loud', text_to_handwriting: 'fake handwriting, handwriting generator, handwritten homework, text to handwriting pdf, cursive generator, handwritten letter', the_gap: 'focus test, concentration test, vigilance test, pvt, reflex test',
        time_zone_converter: 'world clock, time difference, time in other cities, meeting planner, est to cet, pst',
        timer: 'egg timer, countdown timer, kitchen timer, set a timer', tip_calculator: 'restaurant bill',
        todo_list: 'task list, checklist, to do list, to do, todo',
        unit_converter: 'cm to inches, inches to cm, kg to lbs, lbs to kg, miles to km, km to miles, feet to meters, metric imperial, ounces grams, kg to pounds, pounds to kg, measurement converter, length weight, liters gallons',
        unix_converter: 'epoch time, epoch converter', url_encoder: 'percent encoding, urldecode', verbose_o_matic: 'make sentence longer, fancy words',
        video_compressor: 'make video smaller, reduce video size, video to 10mb, 8mb video, video under 25mb, video size limit, video too big, shrink video for email, compress video for discord, compress video for whatsapp, avi to mp4, mov to mp4, wmv to mp4, video to mp4', video_cutter: 'trim shorten',
        video_frame_extractor: 'screenshot from video, still from video, video to jpg, video to images', video_to_gif_converter: 'gif maker, make a gif',
        webcam_test: 'camera test, mic test, microphone test, speaker test, headphone test, sound test, test my camera, test my webcam, check microphone, mic check, is my mic working, camera not working, left right audio test, video call test, zoom test, teams test',
        whats_my_screen: 'screen size, screen resolution, my resolution, monitor resolution, display size, screen size in inches, ppi calculator, dpi, viewport size, hz test, refresh rate test', word_counter: 'how many words, character limit, essay length',
        word_explainer: 'dictionary, define word', wordle_helper: 'wordle cheat, wordle solver, wordle hints', workout_rep_counter: 'push up counter',
        zalgo_text_generator: 'glitch text, cursed text, creepy text'
    };
    // What the tags of the catalogue are called by the people who look for one.
    const TAG_WORDS = {multiplayer: '2 two player players friend friends versus coop'};

    const norm = s => String(s || '').replace(/&amp;/g, '&').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const words = s => norm(s).match(/[\p{L}\p{N}]+/gu) || [];
    const stem = w => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
    // A phrase as it is compared as a whole: "how old am I" and "how old am i?" are one. `bare` leaves the filler
    // out as well, so "make a qr code" is the alias "qr code"; an alias keeps its own ("what time is it" is not "time").
    const phrase = (s, bare) => words(s).filter(w => !TYPE_WORDS[w] && !(bare && FILLER.has(w))).map(stem).join(' ');

    let indexed = new WeakMap(), learnt = {};
    function learn(words) {
        learnt = words || {};
        indexed = new WeakMap();
    }

    function index(x) {
        let i = indexed.get(x);
        if (!i) {
            const own = words(String(x.id || '').replace(/_/g, ' '));
            const tags = [...(x.categories || []), ...(x.tags || [])];
            i = {
                title: words(x.title),
                id: [...own, ...words(ALIASES[x.id]).filter(w => !FILLER.has(w))],
                tags: words(tags.map(t => t + ' ' + (TAG_WORDS[t] || '')).join(' ')),
                desc: words(x.description),
                said: words(learnt[x.id]).filter(w => !FILLER.has(w)),
                asks: new Set((learnt[x.id] || '').split(',').map(s => phrase(s, true)).filter(Boolean)),
                names: new Set((ALIASES[x.id] || '').split(',').map(s => phrase(s)).filter(Boolean))
            };
            // Neighbours written as one word, for "wordsearch" and "minegolf"; ids for "8ball".
            const pairs = list => list.slice(1).map((w, n) => list[n] + w);
            i.joined = new Set([...pairs(i.title), ...pairs(own)]);
            indexed.set(x, i);
        }
        return i;
    }

    // Best score of one query word in one list of words: whole word, start of a word, inside one.
    // Up to four letters only count at the start, or "art" would find every "start" and "word" every "password".
    function fieldScore(list, w, whole, start, inside) {
        let best = 0;
        for (const c of list) {
            if (c.startsWith(w)) {
                if (c.length === w.length || c.length === w.length + 1 && stem(c) === w) return whole;
                best = Math.max(best, start);
            } else if (w.length > 4 && c.includes(w)) best = Math.max(best, inside);
        }
        return best;
    }

    // The same few thousand words are held against each query word in every pass, so the answers are kept.
    const nearby = new Map();
    function near(a, b) {
        let known = nearby.get(a);
        if (!known) {
            if (nearby.size > 200) nearby.clear();
            nearby.set(a, known = new Map());
        }
        if (!known.has(b)) known.set(b, isNear(a, b));
        return known.get(b);
    }

    function isNear(a, b) {
        const max = a.length > 7 ? 2 : a.length > 3 ? 1 : 0;
        if (!max || Math.abs(a.length - b.length) > max || a[0] !== b[0]) return false;
        // Edit distance in which two swapped letters are one typo.
        let before = null, prev = Array.from({length: b.length + 1}, (_, j) => j);
        for (let i = 1; i <= a.length; i++) {
            const row = [i];
            for (let j = 1; j <= b.length; j++) {
                row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
            }
            before = prev;
            prev = row;
        }
        return prev[b.length] <= max;
    }

    function wordScore(i, w, fuzzy) {
        let s = Math.max(
            fieldScore(i.title, w, 100, 60, 30),
            fieldScore(i.id, w, 70, 45, 25),
            fieldScore(i.tags, w, 25, 20, 0),
            fieldScore(i.desc, w, 12, w.length > 3 ? 8 : 0, 3),
            i.joined.has(w) ? 90 : 0);
        // A word of the same meaning counts only whole, and never beats the word itself.
        for (const o of SAME.get(w) || []) s = Math.max(s,
            fieldScore(i.title, o, 80, 0, 0), fieldScore(i.id, o, 56, 0, 0), fieldScore(i.desc, o, 9, 0, 0));
        if (s || !fuzzy) return s;
        if ([...i.title, ...i.id].some(c => near(w, c) || near(w, stem(c)))) return 20;
        return 0;
    }

    // "pdf to jpg" is not "jpg to pdf": +1 for a title that turns the one into the other as asked, -1 for one that
    // makes something else of either. Only titles with a "to" of their own have a direction.
    const PICTURE = new Set('image picture photo jpg jpeg png webp heic gif bmp avif'.split(' '));
    const alike = (a, b) => a === b || (SAME.get(a) || []).includes(b) || PICTURE.has(a) && PICTURE.has(b);
    function direction({title, desc}, from, to) {
        const at = title.indexOf('to');
        if (at < 1) return 0;
        if (desc.some((w, n) => w === 'to' && stem(desc[n - 1]) === from && stem(desc[n + 1]) === to)) return 1;   // "or JSON to CSV"
        const has = (list, w) => list.some(c => alike(stem(c), w)), before = title.slice(Math.max(0, at - 2), at), after = title.slice(at + 1, at + 3);
        return has(after, to) ? +has(before, from) : -(has(before, to) || has(before, from) && !desc.some(w => stem(w) === to));
    }

    // The same for the words of data/search_words.json: at most 20.
    const saidScore = (i, w) => Math.max(fieldScore(i.said, w, 20, w.length > 3 ? 12 : 0, 0), ...(SAME.get(w) || []).map(o => fieldScore(i.said, o, 16, 0, 0)));

    function find(entries, query) {
        const all = [...new Set(words(query))];
        let type = null;
        let terms = all.filter(w => !FILLER.has(w));
        // "turn a photo into a drawing" does not turn the photo round.
        if (/\bturn\b.*\b(in)?to\b/.test(norm(query))) terms = terms.filter(w => w !== 'turn');
        const named = terms.filter(w => !TYPE_WORDS[w]);
        if (named.length && named.length < terms.length) type = TYPE_WORDS[terms.find(w => TYPE_WORDS[w])];
        // "games" on its own is a wish for the games, not for the word.
        if (terms.length && !named.length) return {list: entries.filter(x => x.type === TYPE_WORDS[terms[0]]), fuzzy: false};
        if (named.length) terms = named;
        if (!terms.length) terms = all;
        terms = terms.map(stem);
        if (!terms.length) return {list: [...entries], fuzzy: false};
        const whole = phrase(query), bare = phrase(query, true);
        const turn = norm(query).match(/([\p{L}\p{N}]+)s? (?:in)?to (?:an? )?([\p{L}\p{N}]+)/u);

        const kept = new Map();   // the passes below ask for the same words again
        const column = (w, fuzzy, wide) => {
            const key = w + (fuzzy ? '~' : '') + (wide ? '+' : '');
            if (!kept.has(key)) kept.set(key, wide ? column(w, fuzzy).map((s, n) => s < 20 ? Math.max(s, saidScore(index(entries[n]), w)) : s)
                : entries.map(x => wordScore(index(x), w, fuzzy)));
            return kept.get(key);
        };
        const run = (terms, fuzzy, wide) => {
            const columns = terms.map(w => column(w, fuzzy, wide)), scores = entries.map((x, n) => columns.map(c => c[n]));
            return entries.map((x, n) => {
                const i = index(x), called = i.names.has(whole) ? 130 : i.names.has(bare) ? 100 : 0, asked = wide && i.asks.has(bare), s = scores[n];
                if (!called && !asked && s.includes(0)) return null;
                let score = s.reduce((a, b) => a + b, 0);
                if (asked) score = Math.max(score, 60 * terms.length);   // as good as a name, never better than a title
                // The more of the title the query covers, the likelier it is the page itself: "timer"
                // is Timer before Pomodoro Timer.
                const said = c => terms.includes(stem(c)) || (fuzzy && terms.some(w => near(w, c)));
                score += 30 * i.title.filter(said).length / (i.title.length || 1);
                if (norm(x.id).split('_').every(said)) score += terms.join('_') === stem(norm(x.id)) ? 80 : 20;   // "solitaire" is Solitaire before Mahjong Solitaire
                score += called * terms.length;   // as typed before without its filler
                if (turn) score += 130 * direction(i, stem(turn[1]), stem(turn[2]));
                // "card game" leans towards games without hiding the tools.
                if (type && x.type === type) score += 90;
                return {x, n, score, asked, named: Math.max(...s) >= 45};
            }).filter(Boolean).sort((a, b) => b.score - a.score
                || String(b.x.date).localeCompare(String(a.x.date)) || a.n - b.n);
        };

        // The entries that answer most of a longer query, each word weighing the more the fewer entries know it, and
        // half as much when only the description has it. One word there proves nothing; two together do.
        const closest = () => {
            const columns = terms.map(w => column(w, false, true));
            const weight = columns.map(c => Math.log(1 + entries.length / Math.max(1, c.filter(Boolean).length)));
            const total = weight.reduce((a, b) => a + b, 0);
            return entries.map((x, n) => {
                let named = 0, told = 0, hits = 0;
                weight.forEach((w, t) => {
                    const s = columns[t][n];
                    if (s >= 50) named += w;
                    else if (s >= 8) told += w / 2;
                    if (s >= 8) hits++;
                });
                return {x, n, score: (named + told) * (type && x.type === type ? 1.5 : 1), fits: named >= .45 * total || hits > 1 && named + told >= .3 * total};
            }).filter(r => r.fits).sort((a, b) => b.score - a.score || a.n - b.n).slice(0, 8).map(r => r.x);
        };

        // The everyday words join in: as a whole phrase, or to go with a word of the page's name ("weather" is no wish for
        // the page that has "weather abroad" among its phrases), and not far behind the best of the list.
        const only = rows => rows.map(r => r.x);
        const exact = new Set(only(run(terms, false))), wide = run(terms, false, true).filter(r => exact.has(r.x) || r.asked || r.named);
        let list = exact.size || wide.some(r => r.asked)
            ? only(wide.filter(r => exact.has(r.x) || r.asked || r.score >= .25 * wide[0].score)) : [];
        // A number no page knows is part of the job, not of the name: "12 minute timer".
        const plain = terms.filter(w => !/^\d+$/.test(w));
        if (!list.length && plain.length && plain.length < terms.length) list = only(run(plain, false));
        if (list.length) return {list, fuzzy: false};
        for (let n = 1; n < terms.length && !list.length; n++) list = only(run([...terms.slice(0, n - 1), terms[n - 1] + terms[n], ...terms.slice(n + 1)], false));
        if (!list.length) list = only(run(terms, true));
        if (!list.length) list = [...new Set([...(terms.length > 1 ? closest() : []), ...only(wide)])].slice(0, 8);
        return {list, fuzzy: list.length > 0};
    }

    // What an entry is about, for util/related.mjs: its words by field. ALIASES stay out of it, so that a new name
    // for one page does not deal out the suggestions of a hundred others anew.
    const terms = x => ({
        title: words(x.title).map(stem), id: words(String(x.id || '').replace(/_/g, ' ')).map(stem), desc: words(x.description).map(stem)
    });

    // Pages of the site that are no game or tool and so stand in no catalogue, by what people ask for them.
    const PLACES = [{url: 'offline/', title: 'Play offline', line: 'Save the games to this device and play without Wi-Fi',
        asks: /\boff ?line\b|\b(no|without|with no) (a |any )?(wi ?fi|internet|connection|network|data)\b|\b(air|aero)?plane mode\b|\bon (a|the) (air|aero)?plane\b|^(air|aero)?plane$/},
        {url: 'saves/', title: 'Take your saves with you', line: 'Scores, streaks and half-played games, to a new phone or another browser',
        asks: /^(?!.*\bfiles?\b).*?(?:^(my )?(saves|save ?games?|progress|transfer|back ?up|sync|restore)$|\b(my|game|games) (saves?|progress)\b|\bmy (high ?)?(scores?|streaks?)\b|\b(new|another|other|different|second) (phone|iphone|ipad|tablet|device|browser|computer|laptop|pc)\b(?! (games?|tools?)\b)|\b(transfer|export|import|back ?up|restore|sync|move|lost|copy) (my |the |all |all my )?(saves?|save ?games?|progress|(high ?)?scores?|streaks?)\b|\b(transfer|back ?up|restore|sync) (my |the |all |all my )?games?\b)/}];
    const place = query => PLACES.find(p => p.asks.test(String(query).toLowerCase().replace(/[-\u2010-\u2015\s]+/g, ' ')));

    root.CatalogueSearch = {find, terms, place, learn};
})(typeof globalThis !== 'undefined' ? globalThis : window);
