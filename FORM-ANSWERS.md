# Handoff — form answers, ready to paste

Submission form: https://www.sign-speak.com/hackathon (register/sign in as ins0x4nur4g@proton.me)
Deadline: Dec 31 2026, 11:59 PM ET = Jan 1 2027, 10:29 AM IST. One entry, final once submitted.

## Short description
Handoff is a two-way counter for a Deaf person and a hearing person with no interpreter: you sign, Handoff writes it down, you check the words, then it turns their spoken reply back into sign.

## What problem does it solve, and who is it for? (951 characters)
Most Deaf people can sign. Almost no software can read it, and in the places where it matters most — a pharmacy counter, a clinic reception, a bank desk — the hearing person has thirty seconds and no interpreter. So the Deaf person types, in a written language that is often their second one, while a queue waits behind them.

Machine sign recognition is finally useful, and still not right every time. In our own test IRIS 5 read a clean clip at 0.99 confidence and still turned a name into the wrong one. A translator that shows that guess as fact puts words in someone's mouth.

Handoff is built for that exchange, in both directions. The signer's words are checked by the signer before anyone else reads them. The hearing person's spoken answer is written down, checked by them, and signed back, so the Deaf person reads the reply in ASL instead of lip-reading it. Neither side is ever shown a machine guess as if it were the other person's words.

## Which parts are new? (611 characters)
All of Handoff was built during the submission period; there is no earlier project behind it. That covers the clip upload flow, the line-by-line checking screen with timecode seeking, the confirmation gate that keeps "Show it" locked until every line is confirmed, the hand-over card, the spoken-reply capture, the reply checking step, the signing-avatar playback and the conversation log.

The four sample clips are new too, generated with Sign-Speak's own signing avatar so the demo needs no footage of a real person.

No third-party code, no framework, no build step, and nothing reused from another project.

## Working prototype
https://handoff-quu.pages.dev

## Demo video
https://vimeo.com/1257199380

89 seconds, recorded from the live site: sign, check, hand over, speak the reply, check the reply, avatar signs it back. Public on Vimeo (the rules accept public or unlisted; Vimeo's free plan expires unlisted links after 7 days, which would have broken the "watchable through January 5, 2027" requirement). Logged-out check: the page returns 200 with this title and a playable player without any Vimeo login.

## How is Sign-Speak's technology integrated? (809 characters)
Handoff calls the Sign-Speak REST API straight from the browser with a publishable key, the key type Sign-Speak provides for browsers.

Recognition: POST /v1/files (purpose=input), GET /v1/files/{id} until ready, POST /v1/sign/translations with model iris.5.glance and an Idempotency-Key, GET /v1/sign/translations/{id} until completed. The returned segments drive the checking screen, and the single confidence score decides what the page says about the result.

Reply: POST /v1/files with the recorded audio, POST /v1/audio/transcriptions with asr.1, then POST /v1/sign/generations with slg.3.md and avatar v2-subject-2 on a solid background, polled until the MP4 is ready and played for the signer.

Cleanup: DELETE /v1/files/{id} removes the signing clip and the reply audio as soon as their text is back.

## Technical verification (693 characters)
The live prototype is a static site on Cloudflare Pages: free, no account, nothing to install. The source is a public GitHub repository and is also downloadable from the site itself. It is five files — index.html, styles.css, app.js, four sample clips — with no build step and no server.

Every API call is a plain fetch in app.js, so the integration can be read line by line and checked against the usage on the account. There is no hidden backend: the page talks only to api.sign-speak.com/v1.

The publishable key in app.js is public by design. Exposure is bounded by prepaid credit with no card attached, Sign-Speak's account-wide quota, and a per-browser limit of six API actions an hour.

## Links
- Live: https://handoff-quu.pages.dev
- Repo: https://github.com/ins0x4nur4g/handoff
- Source zip: https://handoff-quu.pages.dev/source.zip
- Demo video: https://vimeo.com/1257199380
- Demo file: https://handoff-quu.pages.dev/demo.mp4 (89s)

## Field-by-field map for the submission form
The form at https://www.sign-speak.com/hackathon (the section with the "Ship it" button) has these inputs, in order:

| Form field | What to put |
| --- | --- |
| Your name | Anurag S |
| Email | Ins0x4nur4g@proton.me |
| Team name | leave blank (solo) |
| Collaborators | leave blank |
| Project name | Handoff |
| Pitch / short description | the "Short description" text above |
| Description (problem and audience) | the "What problem does it solve" text above |
| What is new | the "Which parts are new" text above |
| Working prototype / try it | https://handoff-quu.pages.dev |
| Demo video | https://vimeo.com/1257199380 |
| How Sign-Speak is integrated | the "How is Sign-Speak's technology integrated" text above |
| Technical verification | the "Technical verification" text above |
| Repository | https://github.com/ins0x4nur4g/handoff |
| "How did you hear about us" | leave blank |

Then press "Ship it". That is final: one entry, no edits, no resubmit.
