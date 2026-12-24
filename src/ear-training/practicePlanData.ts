import { lessons as chromaticLessons, labels } from './chromatic.ts'
import { quizCategories } from './quizRegistry.ts'
import type { QuizResult } from './results/schema.ts'

export type TrackId = Exclude<QuizResult['quizId'], 'my-mistakes'>
type Drill = [name: string, detail: string, practice: string, milestone?: string]

// Each track follows teaching order. The primary target can move without reordering the lessons.
function track(id: TrackId, cue: string, drills: Drill[]) {
  const quiz = quizCategories.flatMap(category => category.quizzes).find(entry => entry.id === id)!
  return {
    id, title: quiz.title, cue,
    drills: drills.map(([name, detail, practice, milestone]) => ({
      name, detail, href: quiz.href + '?practice=' + practice, milestone,
    })),
  }
}

const varied = '&randomRoot=1&vary=1'
const minor = '&context=tonic&quality=minor' + varied
const mixed = '&context=tonic&quality=both' + varied
const identify = '&approach=dominant&predict=0'
const predict = '&approach=dominant&predict=1'
const changingKeys = '&key=random&vary=1'
const six = 'I,ii,iii,IV,V,vi'

export const practiceTracks = [
  track('dominant-colors', 'Listen for Me or Mi during the dominant. If neither is there, choose plain 7.', [
    ['Plain 7 vs 9', 'Isolated chords · random roots', '7,9' + varied],
    ['Plain 7, ♭9 and 9', 'Isolated chords · random roots', '7,b9,9' + varied],
    ['Plain 7 and all ninths', 'Isolated chords · ♭9, 9 or ♯9', '7,b9,9,s9' + varied],
    ['Plain 7 and all ninths', 'Minor cadences · ♭9, 9 or ♯9', '7,b9,9,s9' + minor],
    ['Plain 7 and all ninths', 'Major and minor cadences · ♭9, 9 or ♯9', '7,b9,9,s9' + mixed, 'ninths'],
    ['♭13 vs 13', 'Minor cadences · Me or Mi', 'b13,13' + minor],
    ['Plain 7 vs ♭13', 'Minor cadences · listen for Me', '7,b13' + minor],
    ['Plain 7 vs 13', 'Minor cadences · listen for Mi', '7,13' + minor],
    ['Plain 7, ♭13 and 13', 'Minor cadences · random roots · varied voicings', '7,b13,13' + minor],
    ['♭13 vs 13', 'Major and minor cadences', 'b13,13' + mixed],
    ['Plain 7, ♭13 and 13', 'Major and minor cadences', '7,b13,13' + mixed, 'thirteenths'],
    ['Mixed ninths and thirteenths', 'One color at a time · major and minor', '7,b9,9,s9,b13,13' + mixed, 'mixed-families'],
    ['Ninth and thirteenth combinations', 'One or two colors · major and minor', '7,b9,9,s9,b13,13&combine=1' + mixed, 'combinations'],
    ['Plain 7 vs ♯11', 'Major and minor cadences', '7,s11' + mixed],
    ['Extended combinations', 'Add ♯11 · major and minor', '7,b9,9,s9,s11,b13,13&combine=1' + mixed, 'extended'],
  ]),
  track('chord-quality', 'Hear the shared diminished triad, then sing the seventh. On C, compare B♭ with A.', [
    ['Triads', 'Major, minor, diminished and augmented · random roots', 'major,minor,dim,aug&randomRoot=1'],
    ['Major vs minor sevenths', 'maj7 and m7 · random roots · varied spacing', 'maj7,m7' + varied],
    ['Common sevenths', 'maj7, 7 and m7 · root position · varied spacing', 'maj7,7,m7' + varied],
    ['Common sevenths', 'maj7, 7 and m7 · inversions · fixed spacing', 'maj7,7,m7&randomRoot=1&inversions=1'],
    ['Common sevenths', 'maj7, 7 and m7 · inversions · varied spacing', 'maj7,7,m7' + varied + '&inversions=1'],
    ['Half vs fully diminished', 'C root · fixed spacing', 'm7b5,dim7'],
    ['Half vs fully diminished', 'C root · varied spacing', 'm7b5,dim7&vary=1'],
    ['Half vs fully diminished', 'Random roots · fixed spacing', 'm7b5,dim7&randomRoot=1'],
    ['Half vs fully diminished', 'Random roots · varied spacing', 'm7b5,dim7' + varied],
    ['Minor and diminished sevenths', 'm7, m7♭5 and dim7 · random roots · fixed spacing', 'm7,m7b5,dim7&randomRoot=1'],
    ['Minor and diminished sevenths', 'm7, m7♭5 and dim7 · random roots · varied spacing', 'm7,m7b5,dim7' + varied, 'varied-minor'],
    ['Five seventh qualities', 'Major, dominant, minor and both diminished sevenths', 'maj7,7,m7,m7b5,dim7' + varied, 'five-sevenths'],
    ['Inverted sevenths', 'Five qualities · varied spacing and inversions', 'maj7,7,m7,m7b5,dim7&inversions=1' + varied, 'inverted-sevenths'],
  ]),
  track('bass-inversions', 'Hum the lowest pitch before naming its role. After a miss, use Bass only to check the pitch you picked.', [
    ['Bass alone', 'C major · name one note after the tonic', 'degree&stage=solo'],
    ['Bass with one upper note', 'C major · sing the lower note', 'degree&stage=pair'],
    ['Bass an octave lower', 'C major · hear the bass below two upper notes', 'degree&stage=octave'],
    ['Bass in triads', 'C major · name the bass scale degree', 'degree'],
    ['Moving bass lines', 'C major · follow four chords and name the last bass degree', 'degree&stage=line'],
    ['Bass in triads', 'Random keys · name the bass scale degree', 'degree&randomKey=1'],
    ['Triad inversions', 'C major · root, third or fifth in the bass', 'inversion'],
    ['Triad inversions in changing keys', 'Random keys · varied spacing', 'inversion&vary=1&randomKey=1', 'varied-triads'],
    ['Bass in seventh chords', 'C major · name the bass scale degree', 'degree&sevenths=1'],
    ['Seventh chord inversions', 'C major · root, third, fifth or seventh in the bass', 'inversion&sevenths=1'],
    ['Seventh inversions in changing keys', 'Random keys · varied spacing', 'inversion&sevenths=1&vary=1&randomKey=1', 'varied-sevenths'],
  ]),
  track('voice-separation', 'Compare three pitches in the same chord. Use 1, 2 and 3 to hear each one, then check the order from low to high.', [
    ['Thirds and fourths', 'C major · name the requested voice', 'wide'],
    ['Major seconds', 'C major · lower or upper note', 'major'],
    ['Major seconds', 'Random keys · lower or upper note', 'major&randomKey=1'],
    ['Minor seconds', 'C major · Mi–Fa or Ti–Do', 'minor'],
    ['Minor seconds', 'Random keys · Mi–Fa or Ti–Do', 'minor&randomKey=1'],
    ['Explore pitch order', 'C major · switch notes on one triad at equal levels', 'order&mode=explore'],
    ['Pitch order in a triad', 'C major · lowest, middle or highest', 'order'],
    ['Pitch order in a triad', 'Random keys · lowest, middle or highest', 'order&randomKey=1', 'random-order'],
    ['Explore four voices', 'C major · chord, isolated note, same chord', 'embedded&mode=explore'],
    ['Seconds inside chords', 'C major · four voices at equal levels', 'embedded'],
    ['Seconds inside chords', 'Random keys · four voices at equal levels', 'embedded&randomKey=1', 'embedded'],
    ['Which voice moved?', 'C major · follow one change across two chords', 'change'],
    ['Which voice moved?', 'Random keys · follow one change across two chords', 'change&randomKey=1', 'moving-voice'],
  ]),
  track('chord-progressions', 'Keep the original Do in mind. Sing the root you expect before choosing where V7 leads.', [
    ['Identify ii vs vi', 'From the tonic · random keys · varied spacing', 'ii,vi&approach=direct&key=random&vary=1'],
    ['Identify all six from the tonic', 'Random keys · varied spacing', six + '&approach=direct&key=random&vary=1'],
    ['Identify iii vs vi', 'C major · hear the resolution after V7', 'iii,vi' + identify],
    ['Identify ii, iii or vi', 'C major · hear the resolution after V7', 'ii,iii,vi' + identify],
    ['Identify all six after V7', 'C major · hear the resolution', six + identify],
    ['Predict ii vs vi', 'C major · fixed spacing after V7', 'ii,vi' + predict],
    ['Predict ii vs vi', 'C major · varied spacing after V7', 'ii,vi' + predict + '&vary=1'],
    ['Predict ii vs vi', 'After V7 · random keys · varied spacing', 'ii,vi' + predict + changingKeys, 'ii-vi'],
    ['Predict ii vs iii', 'C major · A7 to Dm7 or B7 to Em7', 'ii,iii' + predict],
    ['Predict ii, iii or vi', 'C major · minor destinations after V7', 'ii,iii,vi' + predict],
    ['Predict ii, iii or vi', 'After V7 · random keys · varied spacing', 'ii,iii,vi' + predict + changingKeys, 'minor-targets'],
    ['Predict I, ii, iii or vi', 'C major · four destinations after V7', 'I,ii,iii,vi' + predict],
    ['Predict I, ii, iii, V or vi', 'C major · five destinations after V7', 'I,ii,iii,V,vi' + predict],
    ['Predict all six after V7', 'C major · I, ii, iii, IV, V and vi', six + predict],
    ['Predict all six after V7', 'Random keys · varied spacing', six + predict + changingKeys, 'all-six'],
    ['Identify all six after ii–V', 'C major · hear the resolution', six + '&approach=pair&predict=0'],
    ['Predict all six after ii–V', 'C major · sing the missing root', six + '&approach=pair&predict=1'],
    ['Predict all six after ii–V', 'Random keys · varied spacing', six + '&approach=pair&predict=1' + changingKeys, 'pairs'],
    ['Predict all six in changing keys', 'ii–V or V only · varied spacing', six + '&approach=mixed&key=random&predict=1&vary=1', 'mixed-keys'],
  ]),
  track('chromatic-solfege', 'Sing along with the scale, then keep Do in mind as you name each target.', [
    ['Explore the chromatic scale', 'Sing up with sharps and down with flats', 'b2,2&mode=explore'],
    ...chromaticLessons.map(({ name, pool }): Drill => [
      name, pool.length <= 4 ? pool.map(d => labels[d]).join(' / ') : 'C major · ' + pool.length + ' pitches',
      pool.join(','),
    ]),
    ['Find Do', 'Do, Mi or Sol · random keys', '1,3,5&randomKey=1'],
    ['Ra vs Me in C', 'One tonic chord before each note', 'b2,b3'],
    ['Ra vs Me · four per key', 'Two keys · IV–V7–I before each note', 'b2,b3&randomKey=1&grouped=1&cadence=1'],
    ['Ra vs Me · four per key', 'Two keys · one tonic chord', 'b2,b3&randomKey=1&grouped=1'],
    ['Ra vs Me after a cadence', 'Random keys · IV–V7–I', 'b2,b3&randomKey=1&cadence=1'],
    ['Ra vs Me in changing keys', '♭2 or ♭3 · find Do after each tonic chord', 'b2,b3&randomKey=1', 'ra-me'],
    ['Ra vs Re in changing keys', 'Find Do again after each tonic chord', 'b2,2&randomKey=1'],
    ['Seconds and thirds in changing keys', 'Ra, Re, Me and Mi', 'b2,2,b3,3&randomKey=1', 'seconds-thirds'],
    ['Five chromatic tones in changing keys', 'Ra, Me, Fi, Le and Te', 'b2,b3,s4,b6,b7&randomKey=1', 'chromatic-five'],
    ['All twelve in changing keys', 'Mixed spellings · random keys', '1,b2,2,b3,3,4,s4,5,b6,6,b7,7&randomKey=1', 'all-twelve'],
  ]),
  track('dictation', 'Follow one line at a time. Enter what you heard, then compare each position.', [
    ['Bass motion', 'Up, down or same · random keys and varied spacing', 'motion&randomKey=1&vary=1', 'bass-motion'],
    ['Bass line', 'Two chords in C', 'bass&length=2'],
    ['Bass line', 'Four chords · random keys and varied spacing', 'bass&randomKey=1&vary=1', 'bass-line'],
    ['Top line', 'Four chords · random keys and varied spacing', 'top&randomKey=1&vary=1', 'top-line'],
    ['Both outer voices', 'Two chords in C', 'outer&length=2'],
    ['Both outer voices', 'Four chords · random keys and varied spacing', 'outer&randomKey=1&vary=1', 'outer-lines'],
    ['Melodic contour', 'Up, down or same · random keys', 'contour&randomKey=1', 'contour'],
    ['Melody degrees', 'Two notes in C', 'melody&length=2'],
    ['Melody degrees', 'Four notes · random keys', 'melody&randomKey=1', 'melody'],
    ['Onbeat and offbeat attacks', 'Two beats', 'attacks&length=2'],
    ['Onbeat and offbeat attacks', 'Four beats · mark attacks and rests', 'attacks', 'attacks'],
    ['Beat subdivisions', 'Two beats', 'rhythm&length=2'],
    ['Beat subdivisions', 'Four beats with rests', 'rhythm', 'rhythm'],
  ]),
]
