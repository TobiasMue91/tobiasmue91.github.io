#!/usr/bin/env node
// Writes data/related.json: for every catalogue entry the three pages related.js suggests under it.
//
//   node util/related.mjs            # rewrite the file
//   node util/related.mjs --check    # exit 1 if it is out of date (nothing written)
//   node util/related.mjs --show wordle family_feud    # what these pages suggest, and why
//
// Two entries belong together when they share words that few other entries use (the words search.js
// knows them by; its aliases, names only searchers use, stay out), categories or tags that few others carry, and above all when they
// stand together in one of the SUBJECTS below - "chess" and "reversi" have no word in common. Then the
// suggestions are dealt out over the whole catalogue: no page may be suggested more than MAX_IN times,
// so the same few do not appear under everything, and an entry nobody would suggest takes the last place
// under the page it fits best. PINS are the few pairs set by hand.
//
// A new entry works without any of this being touched; adding it to a line of SUBJECTS makes it better.
import {readFileSync, writeFileSync, existsSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import '../search.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'data', 'related.json');
// A third suggestion that has little to do with the page is worse than two good ones.
const PICKS = 3, MAX_IN = 8, THIRD = .36;

// Pages a visitor of one would look at next, by id. A page may stand in several.
const SUBJECTS = `
chess checkers reversi backgammon connect_four ludo
tic_tac_toe_mp connect_four rock_paper_scissors_mp checkers alibi
rock_paper_scissors rock_paper_scissors_mp living_rps
solitaire freecell blackjack crazy_eights procession yahtzee bingo
spider_solitaire solitaire freecell mahjong_solitaire
mahjong_solitaire solitaire freecell memory_match jigsaw
2048 suika tower_of_hanoi color_flood blockdrop
color_flood lights_out nonogram minesweeper sudoku
mastermind number_guess sudoku nonogram glyphgate five_rungs wordle
water_sort color_flood tower_of_hanoi emoji_match_three suika
color_flood color_guessing_game chain_reaction emoji_match_three bubble_shooter
glyphgate lumenwright selfsame everywhere five_rungs fling rubiks_cube
wordle hangman word_search dead_letter rack five_rungs
wordle wordle_helper rack
dead_letter cribwork
sudoku sudoku_solver nonogram
monkeytype typing_game alphabet word_rain fathom keyboard_tester
scribble_inn alibi two_truths_one_lie family_feud
family_feud who_wants_to_be_a_millionaire two_truths_one_lie bingo
death_by_ai mystery_ai two_truths_one_lie aye_or_nay ai_game_challenge_generator
mystery_ai alibi dead_letter time_travel_agency
flappy_bird jump icy_tower obstacle_dodge void_runner skyline stack_tower getting_up_here
jump icy_tower sprocket getting_up_here frogger
skyline stack_tower topple blockdrop
breakout pong bubble_shooter peggle escapement
pong blobby_volley kurve liquid_war
escapement peggle bubble_shooter redshift tilt_maze
asteroids asteroids_3d space_invaders missile_command void
space_invaders emoji_horde_survival emoji_horde void missile_command
snake qix scatter frogger kurve
snake scatter escape_the_maze tilt_maze
duck_hunt moorhuhn whac fishing
whac catchcircle simon_says memory_match reaction_time_trainer
simon_says memory_match mind_meter jigsaw
mind_meter reaction_time_trainer the_gap cps_test mouse_accuracy_test
brain_training mind_meter simon_says memory_match sudoku five_rungs
artillery worms liquid_war mini_tower_defense
mini_tower_defense emoji_horde artillery
blind_crest downhill_dreamer redshift void_runner
nine_holes 8-ball curling fresh_oil darts sunset_hoops ball_bouncing
darts fresh_oil 8-ball curling backgammon
pingu_throw downhill_dreamer jump interactive_buddy
webcraft timberbound deep_miner strata firefly_jar
deep_miner push_mine shopfloor bubble_break
shopfloor menagerie timberbound contents_may_vary bubble_break
gulp firefly_jar bubble_break bottom_of_the_sea contents_may_vary frogger
strata game_of_life physics_simulator interactive_buddy living_rps
mushy_peas cul_de_slash contents_may_vary timberbound bottom_of_the_sea interactive_buddy physics_simulator
firefly_jar lanternwind bicycle_ride bottom_of_the_sea fishing menagerie bubble_break
push_mine workout_rep_counter hummingbird
hummingbird pulseforge air_synth overtone
animals animal_size_comparison menagerie
doodling drawing_for_kids emoji_puzzle_mania jigsaw memory_match
animal_size_comparison animal_age_calculator planet_size_comparison interactive_periodic_table
interactive_periodic_table unit_converter calculator temperature_converter
fractal_viewer fractal_viewer_3d game_of_life virtual_art_gallery radial_spectrum_visualizer
opposite_finder synonym_finder descriptocraft word_explainer
opposite_finder synonym_finder gptranslator grammar_check verbose_o_matic
ai_text_naturalizer grammar_check verbose_o_matic synonym_finder reading_time_estimator
paste_to_download paste_to_markdown paste_to_text paste_table
paste_to_download online_notepad everything_converter file_type_identifier
word_counter letter_frequency_counter reading_time_estimator palindrome_checker
speed_reading_trainer reading_time_estimator epub_reader flashcard_creator
quotosaurus daily_quote_generator argumentator verbose_o_matic movie_script_generator
online_word_scrambler wordle_helper palindrome_checker letter_frequency_counter
1337 zalgo_text_generator morse_code_translator text_to_handwriting emoji_search
morse_code_translator binary_to_text_converter base64_encoder_decoder roman_numeral_converter
number_converter roman_numeral_converter number_to_words_converter binary_to_text_converter
invisible_character_inspector mojibake_fixer character_map_explorer html_entities_converter
text_to_speech text_to_handwriting text_sound_visualizer
online_text_case_converter code_case_converter word_counter
timer stopwatch pomodoro_timer clock metronome
pomodoro_timer todo_list online_kanban_board focus_noise
online_notepad todo_list online_kanban_board household_planner
bloomplan window_sunlight_calculator recipe_converter household_planner
household_planner recipe_converter sports_plan_generator family_tree_builder
unix_converter time_zone_converter date_calculator clock cron_expression_builder
age_calculator date_calculator animal_age_calculator sober_time_tracker
printable_calendar date_calculator household_planner todo_list age_calculator online_business_card_maker
sleep_cycle_calculator focus_noise window_sunlight_calculator bmi_calculator
bmi_calculator running_pace_calculator workout_rep_counter sports_plan_generator
percentage_calculator tip_calculator hourly_rate_calculator invoice_generator
loan_calculator percentage_calculator hourly_rate_calculator date_calculator invoice_generator
expense_splitter tip_calculator hourly_rate_calculator invoice_generator
calculator graphing_calculator percentage_calculator latex_editor
unit_converter temperature_converter recipe_converter file_size_converter
decision_wheel online_dice_roller random_number_generator name_generator
password_generator password_strength_checker hash_generator uuid_generator random_number_generator
qr_generator online_qr_code_reader online_business_card_maker barcode_generator
barcode_generator qr_generator online_qr_code_reader invoice_generator
online_signature_maker pdf_sign online_business_card_maker text_to_handwriting
handwriting_to_font text_to_handwriting online_signature_maker font_pixel_preview sorts
pdf_editor pdf_merger pdf_splitter pdf_page_rotator pdf_sign
document_scanner pdf_merger pdf_sign image_to_text_converter pdf_compressor
jpg_to_pdf pdf_merger document_scanner pdf_compressor pdf_to_image_converter
pdf_compressor pdf_password_unlocker pdf_to_image_converter pdf_merger
image_editor photo_filter_editor image_cropper image_resizer image_background_remover
image_to_svg_converter image_background_remover image_converter image_to_sketch_converter favicon_generator
image_compressor image_resizer image_converter image_cropper
passport_photo image_cropper image_resizer document_scanner
image_splitter image_cropper image_comparison_slider pixelate
image_to_ascii_converter ascii_camera image_to_sketch_converter pixelate
online_pixel_art_editor pixel_art_animator pixelate
image_to_text_converter image_to_base64_converter image_color_extractor
image_exif_data_viewer metadata_cleaner sensitive_data_redactor file_type_identifier
online_webcam_filters ascii_camera time_lapse_creator photo_filter_editor
image_noise_reducer photo_filter_editor image_editor
video_cutter video_compressor video_to_gif_converter video_thumbnail_extractor video_frame_extractor
subtitle_timing_shifter video_cutter
music_video_maker radial_spectrum_visualizer online_music_player audio_cutter
audio_cutter audio_normalizer audio_pitch_shifter online_voice_recorder
overtone chord_identifier metronome pocket audio_pitch_shifter learn_piano
learn_piano chord_identifier metronome
sleeve online_music_player audio_normalizer
sound_effect_generator text_sound_visualizer air_synth focus_noise
zip_extractor archive_tool file_renamer file_size_converter
color_picker online_color_palette_generator image_color_extractor contrast_checker color_blindness_simulator
css_gradient_generator box_shadow_generator css_border_radius_generator css_filter_playground
text_shadow_generator box_shadow_generator css_gradient_generator
css_flexbox_generator css_grid_generator css_unit_converter aspect_ratio_calculator
css_keyframe_editor easing_editor css_cursor_playground css_clip_path_generator svg_path_editor
sorts font_pixel_preview character_map_explorer
contrast_checker web_accessibility_checker color_blindness_simulator
seo_meta_tag_generator favicon_generator html_template_generator image_placeholder_generator
html_table_generator markdown_table_generator paste_table
markdown_converter paste_to_markdown markdown_table_generator html_tag_stripper
html_link_extractor html_tag_stripper html_entities_converter url_encoder
minify code_minifier php_code_minifier sql_minifier javascript_obfuscator
json_formatter csv_json_converter jwt_decoder code_diff
regex_tester regexpress code_diff
url_encoder base64_encoder_decoder html_entities_converter hash_generator
javascript_snippet_runner ai_code_explainer app_creator html_template_generator
prompt_injection_sanitizer sensitive_data_redactor app_creator
subnet_calculator unix_converter jwt_decoder
dos_player whats_my_screen keyboard_tester
webcam_test keyboard_tester whats_my_screen online_voice_recorder online_webcam_filters
keyboard_tester mouse_accuracy_test cps_test
whats_my_screen aspect_ratio_calculator css_unit_converter
cribwork grammar_check flashcard_creator
legal_finder argumentator sensitive_data_redactor
dicom_viewer epub_reader file_type_identifier
e_number_converter number_to_words_converter number_converter roman_numeral_converter
`.trim().split('\n').map(l => l.split(' '));

const PINS = {
    'tools/animal_size_comparison': ['tools/planet_size_comparison', 'tools/animal_age_calculator'],
};

const load = f => JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));
const entries = [...load('games.json'), ...load('tools.json')];
const key = x => x.url.replace(/\.html$/, '');     // the page's path, the way related.js knows itself
const ids = new Set(entries.map(x => x.id));
for (const id of SUBJECTS.flat()) if (!ids.has(id)) throw new Error('SUBJECTS names a page that is not in the catalogue: ' + id);
const byKey = new Map(entries.map(x => [key(x), x]));

// Words that say how a page is written about, not what it is.
const STOP = new Set(('a an the to for of and or with in on my your you it its is are be by from that this as at into up out not no '
    + 'free online browser web app tool tools game games play make get see how what one two three four five every each any all more than '
    + 'without then until while when who where which or keep use using used simple easy instantly quickly various new own against '
    + 'right most back down over off can will page here day today time daily turn turns way whole real old first last next '
    + 'hand line people work works just before between through them they their has have only also').split(' '));

// ---------- how alike two entries are ----------
const WEIGHT = {title: 3, id: 3, desc: 1};
const vectors = new Map(entries.map(x => {
    const v = new Map(), t = CatalogueSearch.terms(x);
    for (const f in WEIGHT) for (const w of new Set(t[f])) {
        if (w.length < 3 && !/^(3d|ai|qr)$/.test(w) || STOP.has(w) || /^\d+$/.test(w) && f === 'desc') continue;
        v.set(w, Math.max(v.get(w) || 0, WEIGHT[f]));
    }
    return [x, v];
}));
const count = lists => { const c = new Map(); for (const l of lists) for (const w of l) c.set(w, (c.get(w) || 0) + 1); return c; };
const rarity = (c, w) => Math.log(entries.length / c.get(w));
const inWords = count([...vectors.values()].map(v => v.keys()));
// Which entries are alike goes by the older, finer labels (`categories`, not shown any more), not by the one `category` of the
// homepage, whose groups are too large for that. A newer entry has those words among its tags.
const kinds = new Set(entries.flatMap(x => x.categories || []));
const labels = x => [...(x.categories || x.tags.filter(t => kinds.has(t))).map(c => 'c:' + c), ...x.tags.map(t => 't:' + t)];
const inLabels = count(entries.map(labels));
for (const v of vectors.values()) {
    for (const [w, n] of v) v.set(w, n * rarity(inWords, w));
    v.length = Math.hypot(...v.values());
}

function likeness(a, b) {
    const va = vectors.get(a), vb = vectors.get(b);
    let dot = 0;
    const shared = [];
    for (const [w, n] of va) if (vb.has(w)) { dot += n * vb.get(w); shared.push(w); }
    const la = labels(a), lb = new Set(labels(b));
    let common = 0, total = 0;
    for (const l of la) { const r = rarity(inLabels, l) * (l[0] === 'c' ? 2 : 1); total += r; if (lb.has(l)) common += r; }
    for (const l of lb) if (!la.includes(l)) total += rarity(inLabels, l) * (l[0] === 'c' ? 2 : 1);
    const words = dot / (va.length * vb.length || 1), kind = total ? common / total : 0;
    const together = SUBJECTS.filter(g => g.includes(a.id) && g.includes(b.id)).length;
    // A visitor who played wants to play; a tool may lead to a game and back only when they really share a subject.
    return {score: (words + .35 * kind) * (a.type === b.type ? 1 : .55) + (together && .5 + .15 * (together - 1)) + (b.featured ? .015 : 0), shared};
}

// ---------- dealing them out ----------
function deal() {
    const ranked = new Map(entries.map(a => [key(a), entries.filter(b => b !== a)
        .map(b => ({to: key(b), ...likeness(a, b)})).sort((x, y) => y.score - x.score || (x.to < y.to ? -1 : 1))]));
    const picks = new Map(entries.map(x => [key(x), []])), into = new Map(entries.map(x => [key(x), 0]));
    const give = (from, to) => { picks.get(from).push(to); into.set(to, into.get(to) + 1); };
    for (const from in PINS) for (const to of PINS[from]) {
        if (!byKey.has(from) || !byKey.has(to)) throw new Error('PINS names a page that is not in the catalogue: ' + from + ' -> ' + to);
        give(from, to);
    }
    // the strongest pairs of the whole catalogue are served first
    const pairs = [...ranked].flatMap(([from, l]) => l.slice(0, 60).map(r => ({from, ...r}))).sort((a, b) => b.score - a.score || (a.from + a.to < b.from + b.to ? -1 : 1));
    for (const {from, to, score} of pairs) {
        const p = picks.get(from);
        if (p.length < (score < THIRD ? 2 : PICKS) && !p.includes(to) && into.get(to) < MAX_IN) give(from, to);
    }
    // entries nobody suggests: into the last place of the page that suits them best and can spare it
    for (const to of [...into].filter(([, n]) => !n).map(([k]) => k)) {
        const best = [...ranked].filter(([from]) => from !== to && !(PINS[from] || []).length)
            .map(([from, l]) => ({from, score: l.find(r => r.to === to).score, last: picks.get(from).at(-1)}))
            .filter(b => picks.get(b.from).length < PICKS || into.get(b.last) > 1).sort((a, b) => b.score - a.score || (a.from < b.from ? -1 : 1))[0];
        const p = picks.get(best.from);
        if (p.length === PICKS) into.set(p.pop(), into.get(best.last) - 1);
        give(best.from, to);
    }
    return {picks, into, ranked};
}
const {picks, into, ranked} = deal();

// ---------- what related.js needs of each page ----------
// The catalogue's titles are written for search results; a suggestion wants the name alone.
// and a remade game under the name people know it by, as on /daily/: "Flappy Bird" says more than "Fugue".
const NAMES = {
    breakout: 'Breakout', missile_command: 'Missile Command', rock_paper_scissors: 'Rock Paper Scissors',
    rock_paper_scissors_mp: 'Rock Paper Scissors with a Friend', tic_tac_toe_mp: 'Tic-Tac-Toe', solitaire: 'Solitaire',
    frogger: 'Frogger', whac: 'Whac-a-Hedgehog', typing_game: 'Typing Race', scatter: 'Pac-Man Turned Around',
    asteroids_3d: 'Asteroids 3D', jump: 'Moon Jump', emoji_match_three: 'Match Three', mini_tower_defense: 'Tower Defense',
    webcraft: 'Voxel Craft', deep_miner: 'Mining by Candlelight', alibi: 'Alibi, a Party Game', monkeytype: 'Typing Speed Test',
    doodling: 'Doodle Drawing Game', fishing: 'Fishing Game', animals: 'Game for Cats', peggle: 'Peggle-Style Pinball',
    ball_bouncing: 'Keepy-Uppy', emoji_horde_survival: 'Emoji Survivors', time_travel_agency: 'Time Travel Agency',
    escapement: 'Pinball', selfsame: 'Time Loop Puzzle', everywhere: 'Programming Puzzle', moorhuhn: 'Moorhuhn',
    procession: 'Carnival Deck-Builder', sprocket: 'Platformer', strata: 'Falling Sand', redshift: 'Marble Racing',
    void: 'VOID', rack: 'Crossword Tile Game', fathom: 'Deep-Sea Typing', bubble_break: 'Bubble Break', fresh_oil: 'Bowling',
    code_diff: 'Text Diff', base64_encoder_decoder: 'Base64', gptranslator: 'AI Translator', sudoku_solver: 'Sudoku Solver',
    paste_to_download: 'Paste to Download', paste_table: 'Paste Table', '1337': 'Leetspeak Converter', curling: 'Curling', darts: 'Darts', color_flood: 'Color Flood',
    cribwork: 'Cipher Workbench', qix: 'Qix', word_rain: 'Word Rain', obstacle_dodge: 'Point & Line', aye_or_nay: 'Persuade the AI Pirates',
    descriptocraft: 'Describing Words', online_music_player: 'Music Player', number_to_words_converter: 'Number to Words',
    overtone: 'Pitch & Overtone Analyzer', sorts: 'Font File Inspector', pocket: 'Rhythm Timing Analyzer',
    sleeve: 'MP3 Tag Editor', image_editor: 'Photo Editor', music_video_maker: 'Music Video Maker',
    legal_finder: 'Legal Finder', bloomplan: 'Plant Care Planner', the_gap: 'Attention Test', regexpress: 'Regex from Plain English'
};
await import('../daily.js');
const name = x => NAMES[x.id] || Daily.byId[x.id]?.name || x.title.replace(/&amp;/g, '&').split(/ [—–|/] | - |: /)[0].trim();
// The first sentence, cut at a word where it runs long.
function blurb(x) {
    const s = x.description.replace(/&amp;/g, '&').split(/(?<=[.!?]) (?=[A-Z])/)[0];
    return s.length <= 90 ? s : s.slice(0, 90).replace(/[\s,;:.–—-]+\S*$/, '') + '…';
}
const shot = x => x.screenshot.replace(/^screenshots\/(screenshot_(\d+)\.webp)?/, (_, s, n) => n || '');
const lines = [...picks].sort(([a], [b]) => a < b ? -1 : 1)
    .map(([k, p]) => JSON.stringify(k) + ':' + JSON.stringify([name(byKey.get(k)), blurb(byKey.get(k)), shot(byKey.get(k)), p]));
const json = '{\n' + lines.join(',\n') + '\n}\n';

const args = process.argv.slice(2);
if (args.includes('--check')) {
    const same = existsSync(OUT) && readFileSync(OUT, 'utf8') === json;
    console.log(same ? 'data/related.json is up to date' : 'data/related.json is out of date: run node util/related.mjs');
    process.exit(same ? 0 : 1);
} else if (args.includes('--show')) {
    const want = args.filter(a => a !== '--show');
    for (const [k, p] of picks) {
        if (want.length && !want.includes(k.split('/')[1])) continue;
        console.log(`${k} <${into.get(k)}  ` + p.map(to => { const r = ranked.get(k).find(r => r.to === to); return `${name(byKey.get(to))} [${to}] ${r.score.toFixed(2)}`; }).join('  |  '));
    }
} else {
    writeFileSync(OUT, json);
    console.log(`data/related.json: ${picks.size} pages, ${(json.length / 1024).toFixed(0)} KB; suggested ${Math.min(...into.values())} to ${Math.max(...into.values())} times`);
}
