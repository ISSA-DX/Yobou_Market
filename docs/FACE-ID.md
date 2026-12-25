# Yobou Face ID — premium animated screen (2026-12-25)

Route: `/face-id` in the customer app
(`APP_shopper_and_buyer/src/pages/auth/FaceIdVerify.jsx`), linked from
`/login` as “Face ID · Prototype”.

Design (Issa-approved v4): premium deep navy + gold hairlines, serif
display type, subtle top passing-cards row, realistic 3D phone, and a
clear animated face **forming** inside the frame — 38 gold landmarks on
the real features (hairline, brows, eyes, nose, lips, jaw) wired into a
mesh, assembling top-to-bottom, then a gold scan beam + progress ring to
a quiet success seal. FR by default, EN toggle. Reduced-motion respected.

## Honest security status — read before showing anyone

- **The face scan is a visual simulation.** No camera, no recognition,
  no image sent, nothing proved. Labelled “Prototype — simulation” on
  screen in FR and EN.
- **The passkey button runs a real WebAuthn ceremony shape**
  (`navigator.credentials.get`, `userVerification: 'required'`), so a
  phone can show its system Face ID / fingerprint prompt. The challenge
  is generated locally with **no Yobou server verification**, so it does
  **not** sign anyone into a Yobou account.
- **Password fallback is typed only, never spoken** (Bambara Voice
  rule): it routes to the real `/login` screen.

## What real implementation still needs

1. Server (existing Yobou API): WebAuthn registration + authentication
   endpoints with server-issued challenges, credential storage per user,
   origin/RP-ID config for the Yobou domain (e.g. SimpleWebAuthn).
2. After password login: “enable face unlock on this device”, then
   passkey-first login with typed-password fallback always visible.
3. Keep the simulation label until server verification is live and
   tested on Issa's phone (cold load, real biometric prompt, fallback).
4. Never store face images/templates on Yobou servers; biometrics stay
   in the device secure enclave via WebAuthn/passkeys.
