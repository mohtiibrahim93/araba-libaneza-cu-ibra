/* Interface language for the game frame.
   The site decides it: YallaGame passes ?lang= on the iframe's src, so the
   game follows whichever language the visitor is reading the site in.

   t(ro, en) keeps the Romanian text in place as the key instead of inventing
   a key registry for ~486 strings. A call site reads as its own translation,
   a string nobody has converted yet simply stays Romanian rather than
   rendering blank, and each conversion is a one-line diff on a game that has
   no test suite around it.

   Card meanings are NOT switched here. 2,748 of the 3,470 cards have no
   English text at all, so the deck stays Romanian until the drafted English
   glosses have been through teacher review. This file is the interface only. */
(function (root) {
  "use strict";
  var lang = "ro";
  try {
    var q = new URLSearchParams(root.location.search).get("lang");
    if (q === "en") lang = "en";
  } catch (e) {
    /* no URL access: stay Romanian */
  }

  function t(ro, en) {
    return lang === "en" && en ? en : ro;
  }

  /* A file picker in the game's language. The browser draws its own
     "Choose File / No file chosen" in the browser's language, whatever the
     game's (QA, 28 Nov 2026), and it cannot be translated. The real input is
     kept, for the click, the keyboard and screen readers, but hidden from
     sight (styles.css, .file-action); a button and the file's name, both
     ours, show instead. `attrs` is the input's own id and accept. */
  function fileField(label, attrs) {
    return (
      '<label class="file-action"><span class="file-action-title">' +
      label +
      '</span><span class="file-action-row"><span class="btn secondary file-pick" aria-hidden="true">' +
      t("Alege fișierul", "Choose a file") +
      '</span><span class="file-name" aria-hidden="true">' +
      t("Niciun fișier ales", "No file chosen") +
      '</span></span><input type="file" ' +
      attrs +
      "></label>"
    );
  }
  try {
    document.addEventListener(
      "change",
      function (ev) {
        var input = ev.target;
        if (!input || input.type !== "file" || !input.closest) return;
        var name = input.closest(".file-action")
          ? input.closest(".file-action").querySelector(".file-name")
          : null;
        if (!name) return;
        var file = input.files && input.files[0];
        name.textContent = file
          ? file.name
          : t("Niciun fișier ales", "No file chosen");
      },
      true,
    );
  } catch (e) {
    /* not in a document */
  }

  root.YallaI18n = {
    lang: lang,
    /** t('Pașaportul meu', 'My passport') */
    t: t,
    fileField: fileField,
  };

  try {
    document.documentElement.lang = lang;
  } catch (e) {
    /* not in a document */
  }

  /* ?focus=1 — the level test page's "test only" choice: the frame shows the
     test alone, without the game's menu, XP or teacher link. styles.css hides
     them under html.focus; the game itself runs unchanged. */
  try {
    if (new URLSearchParams(root.location.search).get("focus") === "1") {
      document.documentElement.classList.add("focus");
    }
  } catch (e) {
    /* no URL access: full game */
  }
})(window);
