/* Game learning path, local teacher edits, speaking practice and portable vocabulary.
   No accounts or shared server writes. See integration/EDITING.md. */
(function (root) {
  "use strict";
  /* Interface language: public/yalla/i18n.js, loaded before this file. Code
    fragments, MIME types, data- attributes and the export filenames are left
    as they are — only text a person reads goes through T. */
  const T = (ro, en) => (window.YallaI18n ? window.YallaI18n.t(ro, en) : ro);
  // The picker in the game's language, not the browser's (i18n.js).
  const fileField = (label, attrs) =>
    window.YallaI18n?.fileField
      ? window.YallaI18n.fileField(label, attrs)
      : `<label class="file-action">${label}<input type="file" ${attrs}></label>`;
  const gl = (g) => (g === "Vocabular" ? T("Vocabular", "Vocabulary") : g);
  const D = root.YALLA,
    E = root.YallaEngine,
    KEY = "yalla-teacher-edits-v1";
  const originals = new Map(
    D.cards.map((c) => [c.id, JSON.parse(JSON.stringify(c))]),
  );
  let edits = {};
  try {
    edits = validateEdits(JSON.parse(localStorage.getItem(KEY) || "{}"));
  } catch {}
  function validateEdits(input) {
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw Error(
        T("Fișier de corecturi invalid.", "Invalid corrections file."),
      );
    const clean = {};
    for (const [id, v] of Object.entries(input)) {
      if (!originals.has(id) || !v || typeof v !== "object")
        throw Error(
          T(
            "Card necunoscut în corecturi.",
            "Unknown card in the corrections.",
          ),
        );
      if (
        typeof v.ar !== "string" ||
        !v.ar.trim() ||
        v.ar.length > 500 ||
        typeof v.ro !== "string" ||
        !v.ro.trim() ||
        v.ro.length > 1000 ||
        !Array.isArray(v.variants) ||
        v.variants.length > 30 ||
        v.variants.some((x) => typeof x !== "string" || x.length > 500)
      )
        throw Error(
          T(
            "Verifică expresia, sensul și variantele.",
            "Check the phrase, the meaning and the variants.",
          ),
        );
      clean[id] = {
        ar: v.ar.trim(),
        ro: v.ro.trim(),
        variants: v.variants.map((x) => x.trim()).filter(Boolean),
      };
    }
    return clean;
  }
  function apply() {
    for (const c of D.cards) {
      const original = originals.get(c.id);
      c.ar = original.ar;
      c.ro = original.ro;
      c.variants = [...(original.variants || [])];
      if (edits[c.id]) Object.assign(c, edits[c.id]);
    }
  }
  apply();
  let api,
    active = "",
    track = "A1",
    selected = "",
    query = "",
    filter = "all",
    page = 0,
    speakUnit = "a1-welcome",
    speakIndex = 0,
    revealed = false;
  let recorder = null,
    stream = null,
    audioURL = "",
    audioBlob = null,
    recording = false,
    pending = false,
    recordGeneration = 0,
    recordTimer;
  const $ = (s) => document.querySelector(s),
    h = (s) => api.h(s),
    btn = (t, a = "", cl = "secondary") =>
      `<button class="btn ${cl}" ${a}>${t}</button>`;
  const unit = (id) =>
      D.units.find((u) => u.id === root.YallaCurriculum.resolve(id)),
    items = (id) => D.cards.filter((c) => c.unit === id),
    groups = () => [...new Set(D.units.map((u) => u.group))];
  function init(a) {
    api = a;
    root.YallaCurriculum.migrate(api.state);
    track = api.state.learningTrack;
  }
  function download(name, text, type = "text/plain;charset=utf-8") {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function commitEdits(next) {
    const clean = validateEdits(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(clean));
    } catch {
      throw Error(
        T(
          "Browserul nu poate salva corecturile. Eliberează spațiu și încearcă din nou.",
          "This browser cannot save the corrections. Free up some space and try again.",
        ),
      );
    }
    edits = clean;
    apply();
  }
  function leave() {
    active = "";
    recordGeneration++;
    stopRecording();
    clearAudio();
  }
  function render(v) {
    if (active !== v) leave();
    active = v;
    if (v === "journey") journey();
    else if (v === "teacher") teacher();
    else if (v === "exports") exportsView();
    else speaking();
  }
  function stats(id) {
    const cards = items(id),
      seen = cards.filter((c) => api.state.progress[c.id]?.seen).length,
      known = cards.filter((c) => api.state.progress[c.id]?.streak >= 3).length;
    return { total: cards.length, seen, known };
  }
  function levelNav() {
    return `<div class="level-path" role="group" aria-label="Nivelul cursului">${root.YallaCurriculum.levels.map((l) => `<button data-course-level="${l.id}" class="${track === l.id ? "selected" : ""}" aria-pressed="${track === l.id}"><b>${l.id}</b><span>${h(l.title)}</span><small>${h(l.status)}</small></button>`).join("")}</div>`;
  }
  function journey() {
    const level =
      root.YallaCurriculum.levels.find((l) => l.id === track) ||
      root.YallaCurriculum.levels[0];
    if (level.topics && !api.state.assignment) {
      api.shell(
        `<div class="page-heading"><div><div class="eyebrow">${T("CURSUL TĂU · A1 → C2", "YOUR COURSE · A1 → C2")}</div><h1>${level.id} · ${h(level.title)}</h1><p>${h(level.desc)}</p></div></div>${levelNav()}<section class="teacher-panel"><span class="eyebrow">${T("ÎN PREGĂTIRE", "IN PREPARATION")}</span><h2>${T("Ce vei învăța", "What you will learn")}</h2><ul>${level.topics.map((t) => `<li>${h(t)}</li>`).join("")}</ul><p>${T("Lecțiile și jocurile acestui nivel nu sunt încă disponibile.", "The lessons and games for this level are not available yet.")}</p>${btn(T("Continuă cu jocurile A2", "Continue with the A2 games"), 'data-course-level="A2"', "primary")}</section>`,
      );
      return;
    }
    const assigned = api.state.assignment,
      us = assigned
        ? assigned.units.map(unit).filter(Boolean)
        : D.units.filter((u) => u.group === track);
    const next = us.find((u) => stats(u.id).known < stats(u.id).total) || us[0];
    const dueCount = E.due(
      [...D.cards, ...D.drills],
      api.state.progress,
    ).length;
    const weak = D.cards.filter((c) => api.state.progress[c.id]?.wrong).length;
    api.shell(`<div class="page-heading"><div><div class="eyebrow">${T("ÎNVAȚĂ · JOACĂ · REIA", "LEARN · PLAY · REDO")}</div><h1>${T("Traseul meu", "My route")}</h1><p>${h(level.desc)}</p></div>${btn(T("De unde încep?", "Where do I start?"), 'data-nav="placement"')}</div>
 ${levelNav()}${root.YallaTransfer?.controls() || ""}<section class="learning-next"><div><span class="eyebrow">${assigned ? T("TEMA PROFESORULUI", "THE TEACHER'S ASSIGNMENT") : T("URMĂTORUL PAS", "NEXT STEP")}</span><h2>${h(assigned?.title || next?.title || T("Alege o lecție", "Choose a lesson"))}</h2><p>${h(assigned?.note || next?.desc || "")}</p>${next ? btn(T("Joacă o rundă", "Play a round"), `data-start="${next.id}"`, "primary") : ""} ${btn(T("Recapitularea de azi · ", "Today's review · ") + dueCount, "data-due")} ${btn(T("Reia greșelile", "Redo your mistakes") + (weak ? " · " + weak : ""), "data-review")}</div><div class="learning-rhythm"><b>${T("01 Descoperă sensul", "01 Discover the meaning")}</b><b>${T("02 Răspunde fără ajutor", "02 Answer without help")}</b><b>${T("03 Spune cu voce tare", "03 Say it out loud")}</b><small>${T("Recapitulări după 1, 3, 7, 14 și 30 de zile. Repetările în aceeași zi nu grăbesc calendarul.", "Reviews after 1, 3, 7, 14 and 30 days. Repeating on the same day does not speed the schedule up.")}</small></div></section>
 <div class="academy-toolbar"><label>${T("Traseul de lecții", "The lesson route")}<select id="learning-track">${root.YallaCurriculum.levels
   .map((l) => l.id)
   .map((g) => `<option ${track === g ? "selected" : ""}>${h(gl(g))}</option>`)
   .join(
     "",
   )}</select></label>${assigned ? btn(T("Încheie tema și revino la traseu", "Finish the assignment and go back to your route"), "data-clear-assignment") : ""}${fileField(T("Încarcă o temă", "Load an assignment"), 'id="assignment-import" accept=".json,application/json"')}</div>
 ${api.state.placementResult ? `<p class="pilot-note">${T("Ultima orientare:", "Latest placement:")} ${h(api.state.placementResult.title)}. ${btn(T("Vezi orientarea", "See the placement"), 'data-nav="placement"')}</p>` : ""}
 <div class="learning-list">${us
   .map((u, i) => {
     const s = stats(u.id);
     return `<article class="learning-row"><span class="lesson-number">${String(i + 1).padStart(2, "0")}</span><div><h2>${h(u.title)}</h2><p>${h(u.desc)}</p><progress max="${Math.max(1, s.total)}" value="${s.known}" aria-label="${T("Carduri consolidate", "Cards consolidated")}"></progress><small>${s.seen} ${T("încercate", "attempted")} · ${s.known}/${s.total} ${T("consolidate", "consolidated")}</small></div><div class="lesson-actions">${btn(T("Descoperă", "Discover"), `data-study="${u.id}"`)}${btn(T("Joacă", "Play"), `data-unit="${u.id}"`, "primary")}${btn(T("Spune", "Say"), `data-speak-unit="${u.id}"`)}</div></article>`;
   })
   .join(
     "",
   )}</div><p class="muted">${T("Poți deschide orice lecție. Progresul de practică nu stabilește nivelul CEFR. Temele se transferă prin fișier; nu sunt trimise automat.", "You can open any lesson. Practice progress does not set a CEFR level. Assignments move as a file; they are not sent automatically.")}</p>`);
  }
  function teacher() {
    const found = D.cards.filter(
      (c) =>
        (filter === "all" || c.unit === filter) &&
        E.exact(c.ar + " " + c.ro).includes(E.exact(query)),
    );
    page = Math.min(page, Math.max(0, Math.ceil(found.length / 25) - 1));
    const c = D.cards.find((c) => c.id === selected),
      o = originals.get(selected);
    api.shell(`<div class="page-heading"><div><div class="eyebrow">ATELIERUL PROFESORULUI</div><h1>${T("Corecturi și teme", "Corrections and assignments")}</h1><p>${T("Corecturile se aplică vocabularului din joc și exportului Anki.", "Corrections apply to the game vocabulary and to the Anki export.")}</p></div>${btn(T("Surse și observații", "Sources and notes"), 'data-nav="about"')}</div>
 <p class="pilot-note">${T("Atelier local de lucru: schimbările sunt salvate în acest browser. Pentru alte dispozitive, exportă și importă corecturile. Exercițiile de gramatică și banca de orientare se revizuiesc separat în cod.", "A local workshop: changes are saved in this browser. For other devices, export and import the corrections. The grammar drills and the placement bank are revised separately, in code.")}</p>
 <div class="academy-toolbar">${btn(`${T("Exportă", "Export")} ${Object.keys(edits).length} ${T("corecturi", "corrections")}`, "data-export-edits")}${fileField(T("Importă corecturi", "Import corrections"), 'id="edits-import" accept=".json,application/json"')}${btn(T("Creează o temă", "Create an assignment"), "data-assignment-form")}${btn(T("Export Anki", "Anki export"), 'data-nav="exports"')}</div>
 <div class="teacher-workbench"><section><form id="teacher-search" class="academy-toolbar"><label>${T("Caută expresie sau sens", "Search for a phrase or a meaning")}<input name="query" value="${h(query)}" maxlength="150"></label><label>${T("Lecție", "Lesson")}<select name="unit"><option value="all">${T("Toate lecțiile", "All lessons")}</option>${D.units.map((u) => `<option value="${u.id}" ${filter === u.id ? "selected" : ""}>${h(gl(u.group) + " · " + u.title)}</option>`).join("")}</select></label>${btn(T("Caută", "Search"), 'type="submit"', "primary")}</form><p>${found.length} ${T("carduri · pagina", "cards · page")} ${page + 1}/${Math.max(1, Math.ceil(found.length / 25))}</p><div class="edit-list">${
   found
     .slice(page * 25, page * 25 + 25)
     .map(
       (c) =>
         `<button data-edit-card="${c.id}" class="${selected === c.id ? "selected" : ""}"><b>${h(c.ar)}</b><span>${h(c.ro)}</span><small>${h(unit(c.unit)?.title)}${edits[c.id] ? T(" · corectat", " · corrected") : ""}</small></button>`,
     )
     .join("") ||
   `<p>${T("Niciun rezultat. Încearcă alt cuvânt.", "No results. Try another word.")}</p>`
 }</div><div class="academy-toolbar">${page ? btn(T("Înapoi", "Back"), `data-edit-page="${page - 1}"`) : ""}${(page + 1) * 25 < found.length ? btn(T("Mai multe", "More"), `data-edit-page="${page + 1}"`) : ""}</div></section><section class="teacher-editor">${c ? `<h2>${T("Editează expresia", "Edit the phrase")}</h2><p>${h(unit(c.unit)?.title)} · ${h(c.id)}</p><form id="edit-card"><label>Arabizi<input name="ar" required maxlength="500" value="${h(c.ar)}"></label><label>${T("Sens", "Meaning")} (${c.lang === "en" ? T("engleză", "English") : T("română", "Romanian")})<textarea name="ro" required maxlength="1000">${h(c.ro)}</textarea></label><label>${T("Alte răspunsuri acceptate — unul pe linie", "Other accepted answers — one per line")}<textarea name="variants" rows="5">${h((c.variants || []).join("\n"))}</textarea></label>${btn(T("Salvează corectura", "Save the correction"), 'type="submit"', "primary")} ${edits[c.id] ? btn(T("Revino la sursă", "Back to the source"), "data-restore-card") : ""}</form><details><summary>${T("Textul din sursă", "The source text")}</summary><p>${h(o.ar)} — ${h(o.ro)}</p><p>${h(D.sources.find((s) => s.id === c.source)?.title)}</p><p>${h(D.sourceUnits.find((u) => u.id === c.sourceUnit)?.title)}</p>${c.sourceGloss ? `<p>${T("Eticheta originală:", "Original label:")} ${h(c.sourceGloss)}</p><p>${h(c.translationReview)}</p>` : ""}</details><p class="muted">${T("Corectura vizează acest card. Caută expresia pentru a verifica și aparițiile din alte lecții.", "The correction applies to this card. Search the phrase to check where else it appears.")}</p>` : `<h2>${T("Alege un card", "Choose a card")}</h2><p>${T("Corectează grafia, sensul sau variantele acceptate. Identitatea cardului și progresul elevului se păstrează.", "Fix the spelling, the meaning or the accepted variants. The card identity and the student progress are kept.")}</p>`}</section></div>`);
  }
  function assignmentForm() {
    api.shell(
      `<h1>${T("O temă de joc", "A game assignment")}</h1><p>${T("Alege lecțiile, descarcă tema și trimite fișierul elevilor. Ei îl încarcă în „Traseul meu”.", "Choose the lessons, download the assignment and send the file to your students. They load it under “My route”.")}</p><form id="assignment-create" class="teacher-editor"><label>${T("Titlul temei", "Assignment title")}<input name="title" maxlength="100" required placeholder="${T("Recapitulare înainte de curs", "Revision before the lesson")}"></label><label>${T("Instrucțiuni", "Instructions")}<textarea name="note" maxlength="1500" placeholder="${T("Joacă o rundă și spune cinci expresii cu voce tare.", "Play a round and say five phrases out loud.")}"></textarea></label><fieldset><legend>${T("Lecții", "Lessons")}</legend><div class="assignment-units">${D.units.map((u) => `<label><input type="checkbox" name="units" value="${u.id}"> ${h(gl(u.group) + " · " + u.title)}</label>`).join("")}</div></fieldset>${btn(T("Descarcă tema", "Download the assignment"), 'type="submit"', "primary")} ${btn(T("Înapoi", "Back"), 'data-nav="teacher"')}</form>`,
    );
  }
  function validateAssignment(v) {
    if (
      v?.format !== "yalla-assignment-v1" ||
      typeof v.title !== "string" ||
      !v.title.trim() ||
      v.title.length > 100 ||
      typeof v.note !== "string" ||
      v.note.length > 1500 ||
      !Array.isArray(v.units) ||
      !v.units.length ||
      v.units.length > (D.sourceUnits?.length || D.units.length) ||
      v.units.some((id) => !unit(id))
    )
      throw Error(T("Fișier de temă invalid.", "Invalid assignment file."));
    return {
      format: v.format,
      title: v.title,
      note: v.note,
      units: [...new Set(v.units.map(root.YallaCurriculum.resolve))],
    };
  }
  function exportCards(scope) {
    if (scope === "all") return D.cards;
    if (scope === "wrong")
      return D.cards.filter((c) => api.state.progress[c.id]?.wrong);
    if (scope === "teacher")
      return D.cards.filter((c) =>
        [
          "s1",
          "s2",
          "s3",
          "s4",
          "s5",
          "s6",
          "s7",
          "workbook",
          "march",
          "keys",
        ].includes(c.source),
      );
    return D.cards.filter((c) => c.unit === scope);
  }
  const field = (s) => '"' + String(s ?? "").replace(/"/g, '""') + '"';
  function ankiText(cards) {
    const header =
      "#separator:Tab\n#html:true\n#notetype:Yalla Arabizi\n#tags column:5\n#columns:ID\tArabizi\tSens\tDetalii\tTags\n";
    return (
      header +
      cards
        .map((c) =>
          [
            c.id,
            h(c.ar),
            h(c.ro),
            h(unit(c.unit)?.title) +
              "<br>" +
              h(unit(c.unit)?.group) +
              "<br>" +
              h((c.variants || []).join(" · ")),
            `Yalla unit::${c.unit} source::${c.source} lang::${c.lang || "ro"}`,
          ]
            .map(field)
            .join("\t"),
        )
        .join("\n") +
      "\n"
    );
  }
  function exportsView() {
    api.shell(
      `<div class="page-heading"><div><div class="eyebrow">${T("CUVINTELE TALE, ȘI ÎN AFARA JOCULUI", "YOUR WORDS, OUTSIDE THE GAME TOO")}</div><h1>${T("Export pentru Anki", "Anki export")}</h1><p>${T("Păstrează lecțiile, sursele și variantele acceptate.", "It keeps the lessons, the sources and the accepted variants.")}</p></div></div><section class="teacher-panel"><form id="anki-export"><label>${T("Ce exportăm?", "What gets exported?")}<select name="scope"><option value="all">${T("Toate cele", "All")} ${D.cards.length} ${T("carduri de vocabular", "vocabulary cards")}</option><option value="teacher">${T("Materialele profe", "The teacher materials")}sorului</option><option value="wrong">Cuvintele de reluat</option>${D.units.map((u) => `<option value="${u.id}">${h(gl(u.group) + " · " + u.title)}</option>`).join("")}</select></label><p>${T("Se exportă vocabularul, cu corecturile din acest browser. Exercițiile de gramatică și testul de orientare rămân în joc.", "The vocabulary is exported, with this browser's corrections. The grammar drills and the placement test stay in the game.")}</p>${btn(T("Descarcă fișierul Anki (.txt)", "Download the Anki file (.txt)"), 'type="submit"', "primary")}</form><h2>${T("Prima importare în Anki pe calculator", "Your first import into Anki on a computer")}</h2><ol><li>${T("Creează un tip de notă numit", "Create a note type called")} <b>Yalla Arabizi</b> ${T("cu patru câmpuri, în această ordine:", "with four fields, in this order:")} <b>${T("ID, Arabizi, Sens, Detalii", "ID, Arabizi, Meaning, Details")}</b>.</li><li>${T("În șablonul feței pune", "On the front template put")} <code>{{Arabizi}}</code>. ${T("Pe verso pune", "On the back put")} <code>{{FrontSide}}&lt;hr id="answer"&gt;{{Sens}}&lt;br&gt;{{Detalii}}</code>.</li><li>${T("Importă fișierul. Separator: Tab; HTML activat. Mapează cele patru câmpuri și coloana Tags.", "Import the file. Separator: Tab; HTML enabled. Map the four fields and the Tags column.")}</li><li>${T("La importările următoare, alege actualizarea notelor existente. ID-ul stabil păstrează legătura cu fiecare card.", "On later imports, choose to update existing notes. The stable ID keeps each card linked.")}</li></ol><p>${T("Pentru răspuns din română în Arabizi poți adăuga un al doilea șablon, cu", "To answer from the meaning into Arabizi you can add a second template, with")} <code>{{Sens}}</code> ${T("pe față. Sensurile și instrucțiunile sunt în română.", "on the front.")}</p><p class="muted">${T("Același cuvânt poate apărea în mai multe lecții: fiecare apariție își păstrează ID-ul și contextul. Exportul actual nu conține audio.", "The same word can appear in several lessons: each occurrence keeps its own ID and context. The current export contains no audio.")}</p><a href="https://docs.ankiweb.net/importing/text-files.html" target="_blank" rel="noopener">Ghidul de import Anki ↗</a></section>`,
    );
  }
  function speakCards() {
    return items(speakUnit);
  }
  function clearAudio() {
    if (audioURL) URL.revokeObjectURL(audioURL);
    audioURL = "";
    audioBlob = null;
  }
  function stopRecording() {
    clearTimeout(recordTimer);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    recording = false;
    pending = false;
  }
  function speaking() {
    const cards = speakCards(),
      c = cards[speakIndex % Math.max(1, cards.length)];
    api.shell(
      `<div class="page-heading"><div><div class="eyebrow">${T("EXERSEAZĂ CU VOCE TARE", "PRACTISE OUT LOUD")}</div><h1>${T("Spune. Ascultă-te. Repetă.", "Say it. Listen back. Repeat.")}</h1><p>${T("Încearcă expresia înainte să vezi răspunsul.", "Try the phrase before you see the answer.")}</p></div></div><section class="speaking-card"><label>${T("Lecție", "Lesson")}<select id="speaking-unit">${D.units
        .filter((u) => items(u.id).length)
        .map(
          (u) =>
            `<option value="${u.id}" ${u.id === speakUnit ? "selected" : ""}>${h(gl(u.group) + " · " + u.title)}</option>`,
        )
        .join(
          "",
        )}</select></label>${c ? `<small>${(speakIndex % cards.length) + 1} / ${cards.length} · ${c.lang === "en" ? T("engleză → Arabizi", "English → Arabizi") : T("română → Arabizi", "Romanian → Arabizi")}</small><h2>${h(c.ro)}</h2>${revealed ? `<div class="spoken-answer">${h(c.ar)}</div><p>${h((c.variants || []).join(" · "))}</p>` : btn(T("Arată expresia", "Show the phrase"), "data-speak-reveal")}<div class="academy-toolbar">${btn(recording ? T("Oprește înregistrarea", "Stop recording") : pending ? T("Se deschide microfonul…", "Opening the microphone…") : T("Înregistrează încercarea", "Record your attempt"), `data-record ${pending ? "disabled" : ""}`, "primary")}${btn(T("Următorul cuvânt", "Next word"), "data-speak-next")}</div><div id="record-playback">${audioURL ? `<audio controls src="${audioURL}"></audio><a class="btn secondary" href="${audioURL}" download="yalla-${c.id}.${audioBlob?.type.includes("mp4") ? "m4a" : "webm"}">${T("Descarcă înregistrarea", "Download the recording")}</a>` : ""}</div>` : `<p>${T("Această lecție nu are carduri.", "This lesson has no cards.")}</p>`}<p class="muted">${T("Înregistrarea rămâne în această pagină până schimbi cuvântul sau pleci. Descarc-o dacă vrei s-o păstrezi. Oprire automată după 60 de secunde. Nu primești o notă automată la pronunție.", "The recording stays on this page until you change word or leave. Download it if you want to keep it. It stops automatically after 60 seconds. There is no automatic mark for pronunciation.")}</p><p class="muted">${T("Vocea profesorului va putea fi adăugată separat. Acum te poți înregistra pe tine; jocul nu citește expresia cu o voce sintetică.", "The teacher's voice can be added separately later. For now you can record yourself; the game does not read the phrase with a synthetic voice.")}</p><p id="record-message" role="status"></p></section>`,
    );
  }
  async function record() {
    if (recording) {
      stopRecording();
      return;
    }
    if (pending) return;
    if (!root.navigator?.mediaDevices?.getUserMedia || !root.MediaRecorder) {
      $("#record-message").textContent = T(
        "Înregistrarea nu este disponibilă aici. Deschide jocul într-un browser cu acces la microfon sau folosește aplicația de înregistrare a telefonului.",
        "Recording is not available here. Open the game in a browser with microphone access, or use your phone's recording app.",
      );
      return;
    }
    const generation = ++recordGeneration;
    clearAudio();
    pending = true;
    speaking();
    try {
      const captured = await root.navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      if (generation !== recordGeneration || active !== "speaking") {
        captured.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = captured;
      recorder = new root.MediaRecorder(stream);
      const parts = [];
      const current = recorder;
      current.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      current.onstop = () => {
        if (generation !== recordGeneration) return;
        recording = false;
        pending = false;
        stream?.getTracks().forEach((t) => t.stop());
        stream = null;
        audioBlob = new Blob(parts, { type: current.mimeType || "audio/webm" });
        audioURL = URL.createObjectURL(audioBlob);
        if (active === "speaking") speaking();
      };
      current.start();
      recording = true;
      pending = false;
      speaking();
      recordTimer = setTimeout(stopRecording, 60000);
    } catch {
      stopRecording();
      if (generation === recordGeneration && active === "speaking") {
        speaking();
        $("#record-message").textContent = T(
          "Microfonul nu a putut fi deschis. Verifică permisiunea browserului și încearcă din nou.",
          "The microphone could not be opened. Check the browser's permission and try again.",
        );
      }
    }
  }
  async function importFile(input, type) {
    const f = input.files?.[0];
    if (!f) return;
    try {
      if (f.size > 2000000)
        throw Error(T("Fișier prea mare.", "File too large."));
      const v = JSON.parse(await f.text());
      if (type === "edits") {
        if (v.format !== "yalla-edits-v1")
          throw Error(
            T("Format de corecturi necunoscut.", "Unknown corrections format."),
          );
        commitEdits({ ...edits, ...validateEdits(v.edits) });
        teacher();
        api.toast(
          T(
            "Corecturile au fost aplicate.",
            "The corrections have been applied.",
          ),
        );
      } else {
        api.state.assignment = validateAssignment(v);
        api.save();
        api.go("journey");
        api.toast(
          T("Tema este gata de joc.", "The assignment is ready to play."),
        );
      }
    } catch (e) {
      api.toast(
        e.message ||
          T(
            "Fișierul nu a putut fi importat.",
            "The file could not be imported.",
          ),
      );
    }
    input.value = "";
  }
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.courseLevel) {
      track = d.courseLevel;
      delete api.state.assignment;
      api.state.learningTrack = track;
      api.save();
      journey();
    }
    if (d.speakUnit) {
      speakUnit = d.speakUnit;
      speakIndex = 0;
      revealed = false;
      api.go("speaking");
    }
    if (d.editCard) {
      selected = d.editCard;
      teacher();
    }
    if (d.editPage !== undefined) {
      page = Number(d.editPage);
      teacher();
    }
    if (b.hasAttribute("data-restore-card")) {
      const next = { ...edits };
      delete next[selected];
      try {
        commitEdits(next);
        teacher();
        api.toast(
          T(
            "Textul sursă a fost restaurat.",
            "The source text has been restored.",
          ),
        );
      } catch (e) {
        api.toast(e.message);
      }
    }
    if (b.hasAttribute("data-export-edits"))
      download(
        "Yalla-corecturi.json",
        JSON.stringify({ format: "yalla-edits-v1", edits }, null, 2),
        "application/json",
      );
    if (b.hasAttribute("data-assignment-form")) assignmentForm();
    if (b.hasAttribute("data-clear-assignment")) {
      delete api.state.assignment;
      api.save();
      journey();
    }
    if (b.hasAttribute("data-speak-reveal")) {
      revealed = true;
      speaking();
    }
    if (b.hasAttribute("data-speak-next")) {
      leave();
      active = "speaking";
      speakIndex++;
      revealed = false;
      speaking();
    }
    if (b.hasAttribute("data-record")) record();
  });
  document.addEventListener("submit", (ev) => {
    const id = ev.target.id;
    if (
      ![
        "teacher-search",
        "edit-card",
        "assignment-create",
        "anki-export",
      ].includes(id)
    )
      return;
    ev.preventDefault();
    const f = new FormData(ev.target);
    try {
      if (id === "teacher-search") {
        query = String(f.get("query") || "");
        filter = String(f.get("unit"));
        page = 0;
        teacher();
      }
      if (id === "edit-card") {
        commitEdits({
          ...edits,
          [selected]: {
            ar: String(f.get("ar")),
            ro: String(f.get("ro")),
            variants: String(f.get("variants") || "").split("\n"),
          },
        });
        teacher();
        api.toast(
          T(
            "Corectura este salvată și activă în joc.",
            "The correction is saved and live in the game.",
          ),
        );
      }
      if (id === "assignment-create") {
        const a = validateAssignment({
          format: "yalla-assignment-v1",
          title: String(f.get("title")),
          note: String(f.get("note") || ""),
          units: f.getAll("units"),
        });
        download(
          "Yalla-tema.json",
          JSON.stringify(a, null, 2),
          "application/json",
        );
        api.toast(
          T("Tema a fost descărcată.", "The assignment has been downloaded."),
        );
      }
      if (id === "anki-export") {
        const cards = exportCards(String(f.get("scope")));
        if (!cards.length)
          throw Error(
            T(
              "Nu există carduri în această selecție.",
              "There are no cards in this selection.",
            ),
          );
        download("Yalla-Anki.txt", ankiText(cards));
        api.toast(cards.length + T(" carduri exportate.", " cards exported."));
      }
    } catch (e) {
      api.toast(
        e.message || T("Verifică datele introduse.", "Check what you entered."),
      );
    }
  });
  document.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.id === "learning-track") {
      track = t.value;
      delete api.state.assignment;
      api.state.learningTrack = track;
      api.save();
      journey();
    }
    if (t.id === "edits-import") importFile(t, "edits");
    if (t.id === "assignment-import") importFile(t, "assignment");
    if (t.id === "speaking-unit") {
      leave();
      active = "speaking";
      speakUnit = t.value;
      speakIndex = 0;
      revealed = false;
      speaking();
    }
  });
  root.addEventListener?.("pagehide", leave);
  root.YallaAcademy = {
    init,
    render,
    leave,
    validateEdits,
    validateAssignment,
    ankiText,
    exportCards,
    commitEdits,
    stats,
  };
})(window);
