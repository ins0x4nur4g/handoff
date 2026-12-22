# Handoff

Signed. Checked. Then handed over. And back.

Handoff is a two-way counter for a Deaf person and a hearing person who have no interpreter: you sign, Handoff writes it down, you check the words, then it turns their spoken reply back into sign.

Built for the Sign-Speak IRIS 5 Hackathon, December 2026.

## Why

Most Deaf people can sign. Almost no software can read it, and in the places where it matters most — a pharmacy counter, a clinic reception, a bank desk — the hearing person has thirty seconds and no interpreter. So the Deaf person types, in a written language that is often their second one, while a queue waits.

Machine sign recognition is finally useful, and still not right every time. In our own test IRIS 5 read a clean clip at 0.99 confidence and still turned a name into the wrong one. A translator that shows that guess as fact puts words in someone's mouth. Handoff makes each person the last word on their own side of the conversation.

## What it does

1. Drop a signed clip, or use one of the samples.
2. The clip goes to Sign-Speak: `POST /v1/files`, then `POST /v1/sign/translations` with `iris.5.glance`, then poll `GET /v1/sign/translations/{id}`.
3. The transcript comes back as timed segments plus one confidence score for the clip.
4. Each line is anchored to its timecode; tap the time to watch that moment.
5. The signer confirms or rewrites every line. "Show it" stays disabled until they have.
6. The hand-over card shows only confirmed words, in type large enough to read across a counter.
7. The hearing person taps **Their reply**, says their answer out loud, and Handoff writes it down with `POST /v1/audio/transcriptions` (`asr.1`). They check the words, fix anything the machine got wrong, and press **Sign it back**.
8. `POST /v1/sign/generations` (`slg.3.md`, avatar `v2-subject-2`) returns a video of the answer being signed, which plays for the Deaf person. The exchange builds up in a conversation log.
9. The signing clip and the reply audio are deleted from the Sign-Speak account as soon as their text is back. Sign-Speak keeps the uploaded bytes for up to 14 days for abuse checks and job results for 30 days; that is their retention, not something Handoff can shorten.

## What it does not do

- ASL only, because that is what IRIS 5 reads.
- Clips, not a live camera. Live capture is the next step; the API already supports it over WebRTC.
- Not an interpreter. Not for anything where a wrong word causes harm.

## Files

- `index.html`, `styles.css`, `app.js`: the whole app. No build step, no framework, no server.
- `samples/`: four clips generated with Sign-Speak's own signing avatar (`slg.3.md`), so no real person's footage is used.
- `WRITEUP.md`: the submission copy.

## The API key

`app.js` holds a publishable key (`s8k_pk_...`), which is the key type Sign-Speak provides for browsers. It is public by design. Exposure is bounded three ways: the account runs on prepaid credit with no card attached, Sign-Speak enforces an account-wide quota, and the page stops a browser after six API actions an hour. There is no secret key in this repository or on the site.

## Accessibility

Semantic headings and lists, real buttons, visible focus rings, `aria-live` status, keyboard-only operation of the whole flow, a focus trap with Escape in the hand-over card, large tap targets, colour never used as the only signal, and `prefers-reduced-motion` and `prefers-contrast` support.
