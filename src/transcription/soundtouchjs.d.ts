declare module 'soundtouchjs' {
  export class Stretch {
    constructor(createBuffers: boolean)
    setParameters(rate: number, sequenceMs: number, seekMs: number, overlapMs: number): void
    tempo: number
  }
  export class SimpleFilter {
    constructor(source: { extract(samples: Float32Array, frames: number, position: number): number }, pipe: Stretch)
    extract(samples: Float32Array, frames: number): number
  }
}
