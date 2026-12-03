## În lucru
- [x] Finish the explicitly scoped public UI colour cleanup, preserving every shade and leaving admin, SVGs and email templates untouched (2,056 tests; desktop/mobile computed colours and feedback states verified).
- [x] Verify existing visitor slot selection against live availability and inspect an existing Google Calendar event; do not duplicate the scheduler.
- [x] Add Zoom to the location and description of new free-trial Google Calendar invitations; deployed `booking-create`, validated online/physical payloads and live function startup (2,056 tests). No real booking or invitation email was created during verification.
- [x] Report the remaining agreed roadmap separately from optional improvement ideas.
- [x] Aplică cele trei titluri și descrieri Google aprobate pentru alfabet, Lebanese vs Syrian și Lebanese vs Egyptian; păstrează conținutul articolelor.
- [x] Replace the four homepage phrase recordings with the approved existing AI samples; verify playback without changing appearance or words.
- [x] Revise v5 and both v6 promotional videos to explicitly say “Curs online · 7 noiembrie”; preserve audio and previous files.
- [x] Corectează textul contradictoriu despre cardul pentru proba gratuită
- [x] Valul 5: paginile Rezervările mele RO/EN, link privat prin email, listă, anulare și reprogramare
- [x] Păstrează ultima limbă aleasă, mărește titlul benzii cu următorul curs și elimină posterul vechi din cele două locuri
- [x] Produce three new promo montages from the 10 classroom clips: 15s short, student-result cut, lesson-method cut; keep minimal style, "Curs online · 7 noiembrie", no music.

## Lista din 8 noiembrie 2026
- [x] 1. Noua politică de rambursare în Termeni, FAQ și articole (text)
- [x] 1b. Butonul „Rambursează” și anularea abonamentului calculează după noua politică (comision Stripe real, credit după lecția 2)
- [x] 2. Titluri Google alfabet/dialecte (deja aplicate pe 4 nov)
- [x] 3. Vârste copii 6–11 / tineri 12–17 / 16+ la adulți, copii „încă nedeschis” (deja uniform)
- [x] 4. Mascare emailuri în jurnale
- [x] 5. Buton WhatsApp în admin pentru proba gratuită
- [x] 6. (exista deja) Ecran „Azi” + export CSV în admin
- [x] 7. Pagina „Contul meu”
- [x] 8. (exista deja) Un singur test de nivel și un singur joc
- [x] 9. Pagina germană ștearsă, adresa veche duce la /cursuri-limba-araba
- [x] 10. (exista deja, canonical) Redirecționare pagini de curs duplicate
- [ ] 11. Videoclipuri TikTok cu vocea lui Ibra (mai târziu)

## Remaining agreed work
- [ ] Confirm Google Ads/GA4 conversion priorities and secondary waitlist/quiz imports (account settings not verified this turn).
- [ ] Apply the owner's vocabulary corrections across game/books/guide/articles after the corrected workbook is returned.
- [ ] Finish Arabizi episode 5 “hamze” and episode 6 “yalla wsolet” audio patches; needs recordings or available voice-generation credits.

## Optional improvements from the audit (not implementation commitments)
- [ ] Website: homepage soundboard placement, short instructor video, before/after student audio, interactive Arabizi decoder and verified Google reviews.
- [ ] Website: refine English visitor journey and existing course matcher, capacity display and trial/course pathways; these already have implementations and must not be rebuilt as missing features.
- [ ] Admin (requires freeze lifted): daily action priorities, WhatsApp lesson/homework shortcuts, batch attendance and request badges.
- [ ] Admin (requires freeze lifted): renewal prompts, unified student journey, teaching tags/notes and package progress.
- [ ] Admin (requires freeze lifted): cohort health/capacity, graduation/archive flow and improvements to existing calendar resync controls.
- [ ] Admin (requires freeze lifted): payment recovery, faster manual payment recording and paid-but-unused lesson totals.
- [ ] Admin (requires freeze lifted): mobile classroom view and improvements to existing global search.
- [ ] Technical: recheck hrefLang warning and on-demand loading of heavy email/PDF dependencies before deciding fixes.
