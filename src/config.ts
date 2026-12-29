// Everything you'd want to tweak lives here: the scenes, colours and speed limits

// One row for each scene as you scroll:
// x, y = where the ice block is, rx, ry, rz = how it's tilted, z = camera distance,
// sky and low = colours at the top and bottom of the sky, phone = the same positions but for tall screens
export type Pose = { x: number; y: number; z: number }
export type SceneKey = Pose & { name: string; rx: number; ry: number; rz: number; sky: string; low: string; phone: Pose }

const TAU = Math.PI * 2

// The sky goes through one summer day: morning, noon, a storm, then dusk
export const SCENES: readonly SceneKey[] = [
  { name: 'twist', x: 0, y: -0.2, z: 7, rx: 0.2, ry: 0, rz: -0.13, sky: '#1595e6', low: '#c4f0ff', phone: { x: 0, y: 0, z: 10.4 } },
  { name: 'unwind', x: 0.12, y: -0.36, z: 8.3, rx: 0.34, ry: TAU * 0.75, rz: 0.1, sky: '#ffcb05', low: '#fff6a8', phone: { x: 0, y: 0.02, z: 11.6 } },
  { name: 'storm', x: 0, y: -0.3, z: 8, rx: 0.56, ry: TAU * 2, rz: -0.12, sky: '#08243d', low: '#23858a', phone: { x: 0, y: 0.12, z: 11.4 } },
  // In this one x and y are where the box goes, and the ice blocks follow it
  { name: 'box', x: 0, y: -0.6, z: 10.2, rx: 0.1, ry: 0.42, rz: 0, sky: '#1d1660', low: '#d8487f', phone: { x: 0, y: -0.12, z: 11.8 } },
]
export const LAST = SCENES.length - 1

// How far the ice block (or the box) reaches from its middle in each scene: up, down and
// sideways. Tall screens use it to fit everything between the heading and the text
export const REACH: readonly [number, number, number][] = [[1.92, 1.46, 1.15], [1.76, 1.46, 1.24], [1.52, 1.4, 1.2], [1.98, 0.86, 1.33]]

// 'high' gets real shadows and more of everything. 'low' is tuned for phones
export type Tier = 'high' | 'low'

// Screens that always get the light version. The build uses this too, so phones can
// start downloading the box pictures before any code has run
export const SMALL = '(max-width: 699.98px), (max-height: 699.98px), (pointer: coarse) and (max-width: 1099.98px)'

export const BUDGET = {
  // The canvas never draws more pixels than this, whatever the screen size. Going
  // past it is barely visible but costs a lot on big or very sharp screens
  pixels: { high: 3_000_000, low: 1_900_000 },
  density: { high: 2, low: 2 },
  // Resolution steps the site moves through when a device struggles or recovers
  steps: [1, 0.87, 0.74, 0.62],
  // Give up on the 3D after this long and show the still picture
  loadTimeout: 20_000,
}

// How quickly things catch up with what you're doing. Higher is snappier
export const FOLLOW = { scroll: 18, pointer: 3, spin: 7, choice: 5 }
