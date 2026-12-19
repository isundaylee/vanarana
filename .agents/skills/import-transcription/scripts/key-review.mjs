// Compare triads in concert pitch. Extensions, inversions and repeated attacks
// shouldn't make a single borrowed chord look like a modulation.
const thirds = new Map([[0, 4], [2, 3], [4, 3], [5, 4], [7, 4], [9, 3]])
const fits = ({ root, third }, key) => thirds.get((root - key + 12) % 12) === third

export function keyReviews(bars, keys) {
  const reviews = []
  for (let start = 0; start < bars.length; start++) {
    const active = keys[start]
    const distinct = new Map()
    for (let end = start; end < Math.min(start + 4, bars.length); end++) {
      if (keys[end] !== active || bars[end] === null) break
      for (const chord of bars[end]) distinct.set(chord.root * 12 + chord.third, chord)
      if (end === start || distinct.size < 3) continue
      const chords = [...distinct.values()]
      const scores = Array.from({ length: 12 }, (_, key) => chords.filter(c => fits(c, key)).length)
      const best = Math.max(...scores)
      if (best < scores[active] + 2 || best < chords.length * 0.75) continue
      const candidate = scores.indexOf(best)
      if (scores.lastIndexOf(best) !== candidate) continue
      const evidence = c => fits(c, candidate) && !fits(c, active)
      if (chords.filter(evidence).length < 3) continue
      if (!bars[start].some(evidence) || !bars[end].some(evidence)) continue
      const previous = reviews.at(-1)
      if (previous?.candidate === candidate && previous.active === active && previous.to >= start + 1) {
        previous.to = Math.max(previous.to, end + 1)
      } else {
        reviews.push({ from: start + 1, to: end + 1, active, candidate })
      }
    }
  }
  return reviews
}
