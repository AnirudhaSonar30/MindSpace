import type * as THREE from 'three'

// The agreement between the surface world (sky, sea, mountains, weather) and
// anything that lives in it, such as the paper boat and the sailboat.
//
// Space: one world unit is one metre. +x right, +y up, -z away from the shore.
// Mean sea level is y = 0. Scenes are drawn by an ordinary PerspectiveCamera.
//
// Light: materials output LINEAR, scene-referred radiance with no tone mapping
// and no colour-space conversion. One shared pass grades the final picture.
// For a matte surface of albedo a:
//   a * (sunColour * max(dot(n, sunDirection), 0.) * shade + ambient(n)) / PI
// where ambient(n) = mix(groundLight, skyLight, n.y * .5 + .5).
export type SurfaceLight = {
  // Unit vector from the surface towards the sun (or the moon at night).
  sunDirection: { value: THREE.Vector3 }
  sunColour: { value: THREE.Color }
  skyLight: { value: THREE.Color }
  groundLight: { value: THREE.Color }
  // 0 = the viewer's water is in cloud shadow, 1 = in full sun.
  shade: { value: number }
  night: { value: number }
  rain: { value: number }
}

export type SurfaceWorld = {
  camera: THREE.PerspectiveCamera
  time: { value: number }
  light: SurfaceLight
  // World-space queries. Both follow the visible swell the camera sees.
  waterHeight(x: number, z: number): number
  waterNormal(x: number, z: number, target: THREE.Vector3): THREE.Vector3
  // Start a ring on the water at a world position. Strength is about 0 to 1.
  ring(x: number, z: number, strength: number): void
}
