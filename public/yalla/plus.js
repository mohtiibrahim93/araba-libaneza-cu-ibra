/* Story practice and a transparent, teacher-review placement pilot. */
(function (root) {
  "use strict";
  /* Interface language: public/yalla/i18n.js, loaded before this file.
    NOT translated here, deliberately: every Arabizi line, because it is the
    material being taught; the typed answers and their variants, because the
    game checks what the learner wrote against them; and the '[Nu știu]'
    sentinel, which is compared in code rather than read. */
  const T = (ro, en) => (window.YallaI18n ? window.YallaI18n.t(ro, en) : ro);
  const E = root.YallaEngine;
  const stories = [
    {
      id: "cafe",
      title: T("O cafea pe malul mării", "A coffee by the sea"),
      place: T("Cafeneaua · Beirut", "The café · Beirut"),
      icon: "cup",
      desc: T(
        "Alege ce bei, comandă și rezolvă o mică încurcătură.",
        "Choose what to drink, order, and sort out a small mix-up.",
      ),
      start: "hello",
      nodes: {
        hello: {
          speaker: T("Chelnerul", "The waiter"),
          line: "Mar7aba! Ahla w sahla.",
          task: T(
            "Salută și cere o masă pentru o persoană.",
            "Greet them and ask for a table for one.",
          ),
          choices: [
            [
              "Mar7aba! 3andkon tawle la sha5es wa7ad?",
              true,
              T(
                "Bine ai venit! Am o masă pentru tine.",
                "Welcome! I have a table for you.",
              ),
            ],
            [
              "Ma fiina nefta7 l beeb.",
              false,
              T(
                "Chelnerul a înțeles că nu putem deschide ușa. Încearcă o cerere de masă.",
                "The waiter understood that we can't open the door. Try asking for a table.",
              ),
            ],
            [
              "Bshufkon bukra.",
              false,
              T(
                "Ai spus că ne vedem mâine. Tu vrei o masă acum.",
                "You said we would see each other tomorrow. You want a table now.",
              ),
            ],
          ],
          next: "choose",
        },
        choose: {
          speaker: T("Tu alegi", "Your choice"),
          line: T(
            "Masa este liberă. Ce ai vrea să bei?",
            "The table is free. What would you like to drink?",
          ),
          task: T(
            "Alegerea ta schimbă următoarea comandă.",
            "Your choice changes the next order.",
          ),
          branch: true,
          choices: [
            [T("O cafea fără zahăr", "A coffee without sugar"), "coffee"],
            [T("Un suc natural", "A fresh juice"), "juice"],
          ],
        },
        coffee: {
          speaker: T("Chelnerul", "The waiter"),
          line: "Shu baddak teshrab?",
          task: T("Comandă cafea fără zahăr.", "Order a coffee without sugar."),
          choices: [
            [
              "Badde ahwe bala sekkar.",
              true,
              T(
                "O cafea fără zahăr. Imediat!",
                "A coffee without sugar. Right away!",
              ),
            ],
            [
              "Badde ahwe ma3 sekkar.",
              false,
              T(
                "Această comandă include zahăr. Bala înseamnă „fără”.",
                "That order includes sugar. Bala means „without”.",
              ),
            ],
            [
              "Badde samak.",
              false,
              T(
                "Ai comandat pește. Alege băutura dorită.",
                "You ordered fish. Choose the drink you want.",
              ),
            ],
          ],
          next: "water",
          item: T("☕ Cafea fără zahăr", "☕ Coffee without sugar"),
        },
        juice: {
          speaker: T("Chelnerul", "The waiter"),
          line: "Shu baddak teshrab?",
          task: T("Comandă un suc natural.", "Order a fresh juice."),
          choices: [
            [
              "Badde 3asiir.",
              true,
              T("Un suc natural. Imediat!", "A fresh juice. Right away!"),
            ],
            [
              "Badde mayy.",
              false,
              T(
                "Ai cerut apă. Pentru suc natural folosește 3asiir.",
                "You asked for water. For a fresh juice use 3asiir.",
              ),
            ],
            [
              "Badde ahwe.",
              false,
              T(
                "Ai cerut cafea. Mai încearcă.",
                "You asked for coffee. Try again.",
              ),
            ],
          ],
          next: "water",
          item: T("🍹 Suc natural", "🍹 Fresh juice"),
        },
        water: {
          speaker: T("Chelnerul", "The waiter"),
          line: "Shu kamen?",
          task: T("Ce te întreabă?", "What is he asking you?"),
          choices: [
            [
              T("Ce altceva?", "What else?"),
              true,
              T(
                "Poți adăuga ceva la comandă.",
                "You can add something to the order.",
              ),
            ],
            [
              T("De unde ești?", "Where are you from?"),
              false,
              T(
                "Shu kamen? înseamnă „Ce altceva?”.",
                "Shu kamen? means „What else?”.",
              ),
            ],
            [
              T("Cât e ceasul?", "What time is it?"),
              false,
              T(
                "Pentru oră ai întreba Adde is-se3a?",
                "For the time you would ask Adde is-se3a?",
              ),
            ],
          ],
          next: "request",
        },
        request: {
          speaker: "Tu",
          line: T(
            "Vrei și apă. Chelnerul așteaptă comanda.",
            "You want water too. The waiter is waiting for the order.",
          ),
          task: T(
            "Scrie în Arabizi: „Vreau apă.” Folosește badde.",
            "Write in Arabizi: „I want water.” Use badde.",
          ),
          answer: "Badde mayy",
          variants: ["badde may"],
          next: "thanks",
          item: T("💧 Apă", "💧 Water"),
        },
        thanks: {
          speaker: T("Chelnerul", "The waiter"),
          line: T(
            "Tfaddal! Comanda ta este pe masă.",
            "Tfaddal! Your order is on the table.",
          ),
          task: T("Mulțumește.", "Say thank you."),
          choices: [
            [
              "Shukran!",
              true,
              T("3afwan! Savurează băutura.", "3afwan! Enjoy your drink."),
            ],
            [
              "Lesh?",
              false,
              T(
                "Ai întrebat „De ce?”. Aici vrei să mulțumești.",
                "You asked „Why?”. Here you want to say thank you.",
              ),
            ],
            [
              "Ma ba3ref.",
              false,
              T(
                "Ai spus „Nu știu”. Mai încearcă.",
                "You said „I don't know”. Try again.",
              ),
            ],
          ],
          next: "end",
        },
      },
    },
    {
      id: "market",
      title: T("Coșul de la piață", "The basket at the market"),
      place: T("Piața · 20 de jetoane", "The market · 20 tokens"),
      icon: "bag",
      desc: T(
        "Alege cantitatea, folosește dualul și urmărește-ți bugetul.",
        "Choose the quantity, use the dual, and keep an eye on your budget.",
      ),
      start: "choose",
      nodes: {
        choose: {
          speaker: T("Vânzătorul", "The seller"),
          line: T(
            "Mere: 6 jetoane fiecare. Ai 20 de jetoane.",
            "Apples: 6 tokens each. You have 20 tokens.",
          ),
          task: T(
            "Ce pui în coș? Prețurile sunt fictive, pentru joc.",
            "What do you put in the basket? The prices are made up, for the game.",
          ),
          branch: true,
          choices: [
            [T("Două mere · 12 jetoane", "Two apples · 12 tokens"), "two"],
            [T("Trei mere · 18 jetoane", "Three apples · 18 tokens"), "three"],
          ],
        },
        two: {
          speaker: T("Vânzătorul", "The seller"),
          line: "Kam teffe7a baddak?",
          task: T("Cere exact două mere.", "Ask for exactly two apples."),
          choices: [
            [
              "Badde teffe7ten.",
              true,
              T(
                "Două mere sunt în coș. Au rămas 8 jetoane.",
                "Two apples are in the basket. 8 tokens left.",
              ),
            ],
            [
              "Badde teffe7a.",
              false,
              T(
                "Ai cerut un singur măr. Dualul este teffe7ten.",
                "You asked for a single apple. The dual is teffe7ten.",
              ),
            ],
            [
              "Badde tlet teffe7eet.",
              false,
              T(
                "Ai cerut trei mere. Tu ai ales două.",
                "You asked for three apples. You chose two.",
              ),
            ],
          ],
          next: "cost",
          item: T(
            "🍎 2 mere · 8 jetoane rămase",
            "🍎 2 apples · 8 tokens left",
          ),
        },
        three: {
          speaker: T("Vânzătorul", "The seller"),
          line: "Kam teffe7a baddak?",
          task: T("Cere exact trei mere.", "Ask for exactly three apples."),
          choices: [
            [
              "Badde tlet teffe7eet.",
              true,
              T(
                "Trei mere sunt în coș. Au rămas 2 jetoane.",
                "Three apples are in the basket. 2 tokens left.",
              ),
            ],
            [
              "Badde teffe7ten.",
              false,
              T(
                "Ai cerut două mere. Folosește tlet pentru trei.",
                "You asked for two apples. Use tlet for three.",
              ),
            ],
            [
              "Badde teffe7a.",
              false,
              T(
                "Ai cerut un măr. Mai încearcă.",
                "You asked for one apple. Try again.",
              ),
            ],
          ],
          next: "cost",
          item: T(
            "🍎 3 mere · 2 jetoane rămase",
            "🍎 3 apples · 2 tokens left",
          ),
        },
        cost: {
          speaker: "Tu",
          line: T(
            "Observi un produs fără preț.",
            "You notice an item with no price.",
          ),
          task: T("Întreabă cât costă.", "Ask how much it costs."),
          choices: [
            [
              "Addesh 7a22o?",
              true,
              T(
                "Vânzătorul îți spune prețul.",
                "The seller tells you the price.",
              ),
            ],
            [
              "Addesh 3omrak?",
              false,
              T(
                "Ai întrebat vârsta vânzătorului. Pentru preț: Addesh 7a22o?",
                "You asked the seller's age. For the price: Addesh 7a22o?",
              ),
            ],
            [
              "Wen enta?",
              false,
              T(
                "Ai întrebat unde este. Tu ai nevoie de preț.",
                "You asked where it is. You need the price.",
              ),
            ],
          ],
          next: "cheap",
        },
        cheap: {
          speaker: T("Vânzătorul", "The seller"),
          line: "Hayda 8aale.",
          task: T(
            "Ce spune despre produs?",
            "What does he say about the item?",
          ),
          choices: [
            [
              T("Este scump.", "It's expensive."),
              true,
              T(
                "Poți cere o variantă mai ieftină.",
                "You can ask for a cheaper one.",
              ),
            ],
            [
              T("Este verde.", "It's green."),
              false,
              T("8aale înseamnă scump.", "8aale means expensive."),
            ],
            [
              T("Este departe.", "It's far."),
              false,
              T("Pentru departe: b3iid.", "For far: b3iid."),
            ],
          ],
          next: "ask",
        },
        ask: {
          speaker: "Tu",
          line: T(
            "Cauți ceva mai ieftin.",
            "You are looking for something cheaper.",
          ),
          task: T(
            "Scrie expresia: „Există ceva mai ieftin?” Folosește fi ar5as.",
            "Write the phrase: „Is there anything cheaper?” Use fi ar5as.",
          ),
          answer: "Fi ar5as?",
          next: "bye",
        },
        bye: {
          speaker: T("Vânzătorul", "The seller"),
          line: T(
            "Ai cumpărăturile și restul pregătite.",
            "Your shopping and your change are ready.",
          ),
          task: T("Spune la revedere.", "Say goodbye."),
          choices: [
            [
              "Ma3 es-saleeme!",
              true,
              T(
                "Ai terminat cumpărăturile.",
                "You have finished your shopping.",
              ),
            ],
            [
              "Sabaa7 L-5er!",
              false,
              T(
                "Acesta este un salut de dimineață. Acum pleci.",
                "That is a morning greeting. You are leaving now.",
              ),
            ],
            [
              "Shu esmak?",
              false,
              T(
                "Ai întrebat numele. Acum îți iei rămas-bun.",
                "You asked their name. Now you are saying goodbye.",
              ),
            ],
          ],
          next: "end",
        },
      },
    },
    {
      id: "meet",
      title: T("Ne vedem mâine?", "See you tomorrow?"),
      place: T("O conversație cu un prieten", "A conversation with a friend"),
      icon: "chat",
      desc: T(
        "Propune o zi, înțelege un refuz și găsește o alternativă.",
        "Suggest a day, understand a refusal, and find an alternative.",
      ),
      start: "choose",
      nodes: {
        choose: {
          speaker: T("Tu alegi", "Your choice"),
          line: T(
            "Vrei să inviți un prieten la cafea.",
            "You want to invite a friend for coffee.",
          ),
          task: T(
            "Alege ziua pe care o propui.",
            "Choose the day you suggest.",
          ),
          branch: true,
          choices: [
            [T("Luni", "Monday"), "monday"],
            [T("Marți", "Tuesday"), "tuesday"],
          ],
        },
        monday: {
          speaker: "Tu",
          line: T("Propune să vă vedeți luni.", "Suggest meeting on Monday."),
          task: T("Alege replica potrivită.", "Choose the right line."),
          choices: [
            [
              "Bshufak it-taneen?",
              true,
              T(
                "Prietenul: Ma fiyye it-taneen.",
                "The friend: Ma fiyye it-taneen.",
              ),
            ],
            [
              "Bshufak it-taleta?",
              false,
              T(
                "Ai propus marți, nu luni.",
                "You suggested Tuesday, not Monday.",
              ),
            ],
            [
              "Bshufak L-5amiis?",
              false,
              T("Ai propus joi.", "You suggested Thursday."),
            ],
          ],
          next: "refusal",
        },
        refusal: {
          speaker: T("Prietenul", "The friend"),
          line: "Ma fiyye it-taneen.",
          task: T(
            "Ce trebuie să faci în continuare?",
            "What do you need to do next?",
          ),
          choices: [
            [
              T(
                "Propun altă zi: nu poate luni.",
                "Suggest another day: he can't on Monday.",
              ),
              true,
              T("Îi propui marți.", "You suggest Tuesday to him."),
            ],
            [
              T("Confirm luni: a acceptat.", "Confirm Monday: he accepted."),
              false,
              T("Ma fiyye înseamnă „Nu pot”.", "Ma fiyye means „I can't”."),
            ],
            [
              T(
                "Îl întreb ce vrea să mănânce.",
                "Ask him what he wants to eat.",
              ),
              false,
              T(
                "Mai întâi găsiți o zi în care puteți amândoi.",
                "First find a day that works for both of you.",
              ),
            ],
          ],
          next: "tuesday",
        },
        tuesday: {
          speaker: "Tu",
          line: T("Propune marți seara.", "Suggest Tuesday evening."),
          task: T(
            "Alege întrebarea potrivită către un bărbat.",
            "Choose the right question to ask a man.",
          ),
          choices: [
            [
              "Fik it-taleta l-masa?",
              true,
              T(
                "Prietenul: Akiid! Adde is-se3a?",
                "The friend: Akiid! Adde is-se3a?",
              ),
            ],
            [
              "Fike it-taleta l-masa?",
              false,
              T(
                "Fike se adresează unei femei. Aici vorbești unui bărbat.",
                "Fike addresses a woman. Here you are speaking to a man.",
              ),
            ],
            [
              "Fiina it-taleta l-masa?",
              false,
              T(
                "Fiina înseamnă „noi putem”. Aici întrebi „tu poți?”.",
                "Fiina means „we can”. Here you are asking „can you?”.",
              ),
            ],
          ],
          next: "hour",
        },
        hour: {
          speaker: T("Prietenul", "The friend"),
          line: "Adde is-se3a?",
          task: T("Stabilește ora 19:30.", "Set the time at 19:30."),
          choices: [
            [
              "Sab3a w noss l-masa.",
              true,
              T("Ora a fost stabilită: 19:30.", "The time is set: 19:30."),
            ],
            [
              "Sab3a illa rebe3 l-masa.",
              false,
              T(
                "Aceasta este 18:45. W noss înseamnă „și jumătate”.",
                "That is 18:45. W noss means „half past”.",
              ),
            ],
            [
              "Sab3a w noss is-sobo7.",
              false,
              T(
                "Aceasta este dimineața. Pentru seară folosește l-masa.",
                "That is the morning. For the evening use l-masa.",
              ),
            ],
          ],
          next: "place",
          item: T("🗓 Marți · 19:30", "🗓 Tuesday · 19:30"),
        },
        place: {
          speaker: T("Prietenul", "The friend"),
          line: "Wen?",
          task: T(
            "Alege locul „lângă pod”.",
            "Choose the place „by the bridge”.",
          ),
          choices: [
            [
              "7add ij-jeser.",
              true,
              T(
                "Ați stabilit locul: lângă pod.",
                "The place is set: by the bridge.",
              ),
            ],
            [
              "Ta7et it-tawle.",
              false,
              T("Asta înseamnă „sub masă”.", "That means „under the table”."),
            ],
            [
              "Juwwa l-matba5.",
              false,
              T(
                "Asta înseamnă „în bucătărie”.",
                "That means „in the kitchen”.",
              ),
            ],
          ],
          next: "confirm",
          item: T("📍 Lângă pod", "📍 By the bridge"),
        },
        confirm: {
          speaker: "Tu",
          line: T("Planul este stabilit.", "The plan is set."),
          task: T(
            "Scrie „Sigur!” în Arabizi. Folosește akiid.",
            "Write „Sure!” in Arabizi. Use akiid.",
          ),
          answer: "Akiid!",
          variants: ["akid"],
          next: "end",
        },
      },
    },
  ];
  const bank = [];
  function q(stage, skill, prompt, answer, wrong, source, variants) {
    bank.push({
      id: "p" + (bank.length + 1),
      stage,
      skill,
      prompt,
      answer,
      wrong,
      source,
      variants,
    });
  }
  q(
    0,
    T("Saluturi", "Greetings"),
    T("Ce înseamnă „Shu esmak?”", "What does „Shu esmak?” mean?"),
    T("Cum te cheamă?", "What is your name?"),
    [
      T("Unde locuiești?", "Where do you live?"),
      T("Cât e ceasul?", "What time is it?"),
    ],
    "s1",
  );
  q(
    0,
    T("Persoană", "Person"),
    T("Completează: Ne7na ___ mayy.", "Complete: Ne7na ___ mayy."),
    "baddna",
    ["baddkon", "baddon"],
    "s1",
  );
  q(
    0,
    T("Sens", "Meaning"),
    T("„Ma3e masare halla2” înseamnă:", "„Ma3e masare halla2” means:"),
    T("Am bani la mine acum.", "I have money on me now."),
    [
      T("Ai bani la tine acum.", "You have money on you now."),
      T("Nu am bani acum.", "I do not have money now."),
    ],
    "s2",
  );
  q(
    0,
    T("Întrebări", "Questions"),
    T(
      "Întrebi câți câini are cineva: ___ kaleb 3andik?",
      "You ask how many dogs someone has: ___ kaleb 3andik?",
    ),
    "Kam",
    ["Miin", "Wen"],
    "keys",
  );
  q(
    0,
    T("Producție", "Production"),
    T(
      "Scrie „Vreau apă”, folosind badde.",
      "Write „I want water”, using badde.",
    ),
    "Badde mayy",
    null,
    "keys",
    ["badde may"],
  );
  q(
    0,
    T("Acord", "Agreement"),
    T("Completează: Hiyye ___.", "Complete: Hiyye ___."),
    "mabsuuta",
    ["mabsuut", "mabsuutiin"],
    "keys",
  );
  q(
    0,
    "Dual",
    T("Cum ceri exact două mere?", "How do you ask for exactly two apples?"),
    "Badde teffe7ten.",
    ["Badde teffe7a.", "Badde tlet teffe7eet."],
    "march",
  );
  q(
    0,
    T("Producție", "Production"),
    T(
      "Scrie întrebarea „Unde?” în Arabizi.",
      "Write the question „Where?” in Arabizi.",
    ),
    "Wen?",
    null,
    "s1",
    ["wayn"],
  );
  q(
    1,
    T("Trecut", "Past"),
    T(
      "Completează: Mbere7 ___ badde eshrab mayy.",
      "Complete: Mbere7 ___ badde eshrab mayy.",
    ),
    "ken",
    ["7a ykun", "bukra"],
    "keys",
  );
  q(
    1,
    T("Înțelegere", "Comprehension"),
    T(
      "„Ma fiyye it-taneen; fik it-taleta l-masa?” — ce propune vorbitorul?",
      "„Ma fiyye it-taneen; fik it-taleta l-masa?” — what is the speaker suggesting?",
    ),
    T(
      "Marți seara, fiindcă nu poate luni.",
      "Tuesday evening, because he cannot on Monday.",
    ),
    [
      T("Luni dimineața.", "Monday morning."),
      T(
        "Marți dimineața, fiindcă luni este ocupat.",
        "Tuesday morning, because Monday is busy.",
      ),
    ],
    "march",
  );
  q(
    1,
    T("Posesiv", "Possessive"),
    T("„Tanjareton” este:", "„Tanjareton” is:"),
    T("Oala lor.", "Their pot."),
    [T("Oala noastră.", "Our pot."), T("Oala ei.", "Her pot.")],
    "keys",
  );
  q(
    1,
    T("Timp", "Time"),
    T(
      "„Sab3a illa rebe3 l-masa” indică:",
      "„Sab3a illa rebe3 l-masa” indicates:",
    ),
    "18:45",
    ["19:15", "19:45"],
    "march",
  );
  q(
    1,
    T("Producție", "Production"),
    T(
      "DRS: scrie „noi am învățat”, cu pronumele ne7na.",
      "DRS: write „we learned”, with the pronoun ne7na.",
    ),
    "Ne7na darasna",
    null,
    "workbook",
  );
  q(
    1,
    T("Negație", "Negation"),
    T("Alege „Nu putem deschide ușa”.", "Choose „We cannot open the door”."),
    "Ma fiina nefta7 l beeb.",
    ["Fiina nefta7 l beeb.", "Ma fik tefta7 l beeb."],
    "keys",
  );
  q(
    1,
    T("Cauză", "Cause"),
    T(
      "În „za3len la2inno fi talej barra”, la2inno introduce:",
      "In „za3len la2inno fi talej barra”, la2inno introduces:",
    ),
    T("Motivul stării.", "The reason for the mood."),
    [
      T("O întrebare despre loc.", "A question about place."),
      T("O alternativă.", "An alternative."),
    ],
    "march",
  );
  q(
    1,
    T("Producție", "Production"),
    T("Scrie „mâine” în Arabizi.", "Write „tomorrow” in Arabizi."),
    "Bukra",
    null,
    "march",
    ["bokra"],
  );
  q(
    2,
    T("Condiție", "Condition"),
    T(
      "Ce cuvânt introduce de obicei o condiție posibilă?",
      "Which word usually introduces a possible condition?",
    ),
    "Eza",
    ["Abel", "Wara"],
    "s7",
  );
  q(
    2,
    T("Ipoteză", "Hypothesis"),
    T(
      "Într-o situație ipotetică / ireală, alegi:",
      "In a hypothetical or unreal situation, you choose:",
    ),
    "Law",
    ["Wen", "Miin"],
    "s7",
  );
  q(
    2,
    T("Înțelegere", "Comprehension"),
    T(
      "„Ra7 e23od b l-bayt latta erte7” — de ce rămâne acasă?",
      "„Ra7 e23od b l-bayt latta erte7” — why is he staying at home?",
    ),
    T("Ca să se odihnească.", "To rest."),
    [
      T("Ca să învețe.", "To study."),
      T("Fiindcă este deja odihnit.", "Because he is already rested."),
    ],
    "march",
  );
  q(
    2,
    T("Sens", "Meaning"),
    T(
      "„Jeyye 3a bele ekol samak” exprimă:",
      "„Jeyye 3a bele ekol samak” expresses:",
    ),
    T("Pofta de a mânca pește.", "Fancying some fish."),
    [
      T("Faptul că a mâncat deja pește.", "Having already eaten fish."),
      T("Interdicția de a mânca pește.", "A ban on eating fish."),
    ],
    "march",
  );
  q(
    2,
    T("Producție", "Production"),
    T("Scrie „niciodată” în Arabizi.", "Write „never” in Arabizi."),
    "Abadan",
    null,
    "march",
  );
  q(
    2,
    T("Obligație", "Obligation"),
    T("Ce exprimă lezem?", "What does lezem express?"),
    T("Necesitate / obligație.", "Necessity / obligation."),
    [
      T("O simplă alternativă.", "A simple alternative."),
      T("Un loc îndepărtat.", "A distant place."),
    ],
    "guide",
  );
  q(
    2,
    T("Frecvență", "Frequency"),
    T("Alege sensul lui „3adatan”.", "Choose the meaning of „3adatan”."),
    T("De obicei.", "Usually."),
    [T("Imediat.", "Right away."), T("Niciodată.", "Never.")],
    "march",
  );
  q(
    2,
    T("Producție", "Production"),
    T(
      "KTB: scrie „bibliotecă / librărie” în Arabizi.",
      "KTB: write „library / bookshop” in Arabizi.",
    ),
    "Maktabe",
    null,
    "workbook",
  );
  const stageNames = [
    T("Bază", "Basics"),
    T("Consolidare", "Consolidation"),
    T("Extindere", "Extension"),
  ];
  /* Orientative CEFR tags shown next to the stage names on the result screen.
   Labels stay "orientativ" — the pilot validates neither thresholds nor CEFR. */
  const stageLevels = ["A1", "A2", "B1"];
  function outcome(scores) {
    if (scores[0] < 4)
      return {
        title: T(
          "Punct de pornire: început A1",
          "Starting point: beginning of A1",
        ),
        unit: "l1",
        level: "A1",
      };
    if (scores[0] < 6 || scores[1] < 6)
      return {
        title: T(
          "Punct de pornire: consolidare A1",
          "Starting point: consolidating A1",
        ),
        unit: "m13",
        level: "A1",
      };
    if (scores[2] < 6)
      return {
        title: T(
          "Discuție de plasare pentru A2",
          "A placement conversation for A2",
        ),
        unit: "mrev2",
        level: "A2",
      };
    return {
      title: T(
        "Discuție de plasare pentru A2 / B1",
        "A placement conversation for A2 / B1",
      ),
      unit: "guide-13",
      level: "A2",
    };
  }
  let api,
    run = null,
    exam = null,
    activeView = "";
  function init(a) {
    api = a;
  }
  const esc = (s) => api.h(s);
  function button(t, attr, cls = "primary") {
    return `<button class="btn ${cls}" ${attr}>${t}</button>`;
  }
  function render(view) {
    activeView = view;
    if (view === "adventure") adventure();
    else placement();
  }
  function adventure() {
    if (!run) {
      api.shell(
        `<div class="page-heading"><div><div class="eyebrow">${T("O ZI ÎN LIBAN", "A DAY IN LEBANON")}</div><h1>${T("Tu alegi. Povestea continuă.", "You choose. The story goes on.")}</h1><p>${T("Vorbește cu personajele, schimbă planul și du misiunea la capăt.", "Talk to the characters, change the plan, and see the mission through.")}</p></div></div><div class="story-grid">${stories.map((s) => `<article class="story-cover ${s.id}"><span class="story-emblem">${api.icon(s.icon)}</span><small>${esc(s.place)}</small><h2>${esc(s.title)}</h2><p>${esc(s.desc)}</p><p class="story-stars">${api.state.stories?.[s.id] ? "★".repeat(api.state.stories[s.id].stars) + T(" · misiune parcursă", " · mission completed") : T("5–7 pași · fără cronometru", "5–7 steps · no timer")}</p>${button(T("Intră în poveste →", "Enter the story →"), `data-story="${s.id}"`)}</article>`).join("")}</div><div class="coach-note"><p>${T("O greșeală schimbă reacția personajului. Primești un indiciu și poți repara replica. Fiecare poveste oferă 30 XP la prima finalizare.", "A mistake changes how the character reacts. You get a hint and can fix your line. Each story gives 30 XP the first time you finish it.")}</p></div>`,
      );
      return;
    }
    const story = stories.find((s) => s.id === run.id);
    if (run.node === "end") {
      const stars = run.errors === 0 ? 3 : run.errors <= 2 ? 2 : 1;
      api.state.stories = api.state.stories || {};
      const old = api.state.stories[story.id];
      const earned = old ? 0 : 30;
      if (!run.awarded) {
        api.state.xp += earned;
        api.state.stories[story.id] = {
          stars: Math.max(old?.stars || 0, stars),
        };
        api.save();
        run.awarded = true;
        run.reward = earned;
      }
      api.shell(
        `<section class="result-screen"><div class="eyebrow">${T("POVESTEA TA", "YOUR STORY")}</div><h1>${esc(story.title)}: ${T("reușită!", "done!")}</h1><div class="story-stars big-stars">${"★".repeat(stars)}${"☆".repeat(3 - stars)}</div><p>${run.errors} ${T("pași cu ajutor", "steps with help")} · +${run.reward} XP</p><div class="story-pocket">${run.items.map(esc).join(" · ")}</div><p>${T("Acum povestește cu voce tare ce s-a întâmplat, în trei propoziții.", "Now tell out loud what happened, in three sentences.")}</p>${button(T("O altă aventură", "Another adventure"), "data-story-home")}${button(T("Rejoacă și schimbă alegerea", "Play again and change your choice"), `data-story="${story.id}"`, "secondary")}</section>`,
      );
      return;
    }
    const n = story.nodes[run.node];
    run.order = run.order || {};
    if (!run.order[run.node] && n.choices)
      run.order[run.node] = n.branch
        ? n.choices.map((_, i) => i)
        : E.shuffle(n.choices.map((_, i) => i));
    api.shell(
      `<section class="story-stage"><div class="story-top">${button(T("← Poveștile mele", "← My stories"), "data-story-home", "secondary")}<span>${esc(story.place)} · ${run.steps} ${T("pași parcurși", "steps taken")}</span></div><div class="story-pocket" aria-label="${T("Ce ai obținut", "What you have collected")}">${run.items.length ? run.items.map(esc).join(" · ") : T("Povestea ta începe aici.", "Your story starts here.")}</div><div class="story-dialogue"><span class="speaker-avatar">${api.icon(story.icon)}</span><div><span class="eyebrow">${esc(n.speaker)}</span><p>${esc(n.line)}</p></div></div><h1>${esc(n.task)}</h1>${run.feedback ? `<div class="story-feedback ${run.ok ? "good" : "retry"}" role="status">${esc(run.feedback)}</div>` : ""}${run.ok ? button(T("Continuă povestea →", "Continue the story →"), "data-story-next") : n.answer ? `<form id="story-answer"><label class="input-label" for="story-input">${T("Replica ta în Arabizi", "Your line in Arabizi")}</label><input id="story-input" class="typed-answer" autocomplete="off" spellcheck="false" required maxlength="200">${button(T("Spune replica", "Say the line"), 'type="submit"')}</form>` : `<div class="story-options">${run.order[run.node].map((i) => button(esc(n.choices[i][0]), `data-story-choice="${i}"`, "secondary")).join("")}</div>`}<details class="story-help"><summary>${T("Ajutor pentru această replică", "Help with this line")}</summary><p>${n.branch ? T("Nu există alegere greșită aici. Alege ce preferi.", "There is no wrong choice here. Pick whichever you prefer.") : esc(n.answer || n.choices.find((c) => c[1] === true)[0])}</p></details></section>`,
    );
    const help = document.querySelector(".story-help");
    if (help)
      help.addEventListener(
        "toggle",
        () => {
          if (help.open && !n.branch && !run.ok) {
            if (!run.failed.has(run.node)) {
              run.failed.add(run.node);
              run.errors++;
            }
          }
        },
        { once: true },
      );
  }
  function storyChoice(i) {
    const n = stories.find((s) => s.id === run.id).nodes[run.node],
      c = n.choices[i];
    if (!c || run.ok) return;
    if (n.branch) {
      run.node = c[1];
      run.steps++;
      adventure();
      return;
    }
    storyAnswer(c[1], c[2]);
  }
  function storyAnswer(ok, text) {
    if (run.ok) return;
    run.ok = ok;
    run.feedback =
      text ||
      (ok
        ? T(
            "Ai fost înțeles. Povestea poate continua.",
            "You were understood. The story can go on.",
          )
        : T(
            "Mai încearcă. Poți deschide ajutorul pentru replica din curs.",
            "Try again. You can open the hint for the line from the lesson.",
          ));
    if (!ok && !run.failed.has(run.node)) {
      run.failed.add(run.node);
      run.errors++;
    }
    adventure();
  }
  function pauseScreen() {
    api.shell(
      `<section class="placement-intro"><h1>${T("Testul este întrerupt.", "The test is paused.")}</h1><p>${T("Poți continua în această sesiune sau poți renunța. Un test incomplet nu produce o recomandare.", "You can carry on in this session or stop. An incomplete test produces no recommendation.")}</p>${button(T("Continuă testul", "Continue the test"), "data-exam-resume")}${button(T("Renunță", "Cancel"), "data-exam-reset", "secondary")}</section>`,
    );
  }
  function report() {
    const scores = stageNames.map(
      (_, s) => exam.answers.filter((a) => a.stage === s && a.correct).length,
    );
    return { scores, ...outcome(scores) };
  }
  function reportText() {
    const r = report();
    return `Yalla — pilot de orientare, banca v1\n${r.title}\n${stageNames.map((s, i) => s + ": " + (exam.answers.some((a) => a.stage === i) ? r.scores[i] + "/8" : T("neparcurs", "not taken"))).join("\n")}\n${T("Citire și răspunsuri scurte în Arabizi; ascultarea și conversația nu sunt evaluate. Praguri provizorii, nevalidate CEFR.", "Reading and short answers in Arabizi; listening and speaking are not assessed. Provisional thresholds, not CEFR-validated.")}\n${exam.practiced ? T("Utilizatorul a exersat deja în joc; familiaritatea poate influența rezultatul.", "The user has already practised in the game; familiarity may influence the result.") + "\n" : ""}${T("Sarcina pentru profesor: prezentare personală, relatarea zilei de ieri, negocierea unui plan și justificarea unei opinii.", "Task for the teacher: introducing yourself, recounting yesterday, negotiating a plan and justifying an opinion.")}\n${T("Răspunsuri pentru revizia profesorului:", "Answers for the teacher to review:")}\n${exam.answers.map((a) => a.id + " | " + a.skill + " | " + a.value + " | " + (a.correct ? "corect" : "de revizuit")).join("\n")}`;
  }
  function placement() {
    if (exam?.paused) {
      pauseScreen();
      return;
    }
    if (!exam) {
      api.shell(
        `<section class="placement-intro"><div class="eyebrow">${T("GĂSEȘTE PUNCTUL DE PORNIRE · PILOT", "FIND YOUR STARTING POINT · PILOT")}</div><h1>${T("De unde începi aventura?", "Where does your adventure start?")}</h1><p>${T("24 de întrebări în trei secțiuni. La cele mai multe alegi răspunsul dintre variante; la câteva scrii o expresie scurtă în Arabizi.", "24 questions in three sections. Most are multiple choice; a few ask you to write a short phrase in Arabizi.")}</p><div class="placement-steps">${stageNames.map((s, i) => `<div><b>0${i + 1}</b><span>${s}</span></div>`).join("")}</div><ul><li>${T("Fără cronometru, indicii sau puncte XP.", "No timer, no hints, no XP.")}</li><li>${T("Poți spune „Nu știu”. Răspunsul este înregistrat ca neștiut.", "You can say „I don't know”. The answer is recorded as unknown.")}</li><li>${T("Rezultatul sugerează ce să verifici cu Ibra; nu certifică un nivel CEFR.", "The result suggests what to check with Ibra; it does not certify a CEFR level.")}</li><li>${T("Nu evaluează ascultarea sau vorbirea. B2, C1 și C2 nu sunt testate.", "It does not assess listening or speaking. B2, C1 and C2 are not tested.")}</li></ul>${api.state.rounds ? `<p class="pilot-note">${T("Ai exersat deja în joc. Familiaritatea cu materialele poate crește scorul; comunică acest lucru profesorului.", "You have already practised in the game. Being familiar with the material can raise your score; tell your teacher.")}</p>` : ""}${button(T("Începe orientarea →", "Start the placement →"), "data-exam-start")}<details><summary>${T("Cum se formează recomandarea?", "How is the recommendation worked out?")}</summary><p>${T("Fiecare secțiune are 8 întrebări. Parcurgi toate cele 24 de întrebări; pragul orientativ este de 6 răspunsuri corecte pe secțiune. Pragurile și dificultatea sunt propuneri editoriale pentru pilot, care trebuie calibrate de profesor. Numărul capitolului dintr-un ghid nu echivalează cu nivelul CEFR.", "Each section has 8 questions. You answer all 24; the indicative threshold is 6 correct per section. The thresholds and the difficulty are editorial proposals for the pilot and need the teacher to calibrate them. A chapter number in a guide is not a CEFR level.")}</p></details></section>`,
      );
      return;
    }
    if (exam.done) {
      const r = report();
      api.state.placementResult = { ...r, date: new Date().toISOString() };
      api.save();
      api.shell(
        `<section class="placement-result"><div class="eyebrow">${T("RECOMANDARE ORIENTATIVĂ", "INDICATIVE RECOMMENDATION")}</div><h1>${esc(r.title)}</h1><p>${T("Ai demonstrat cunoștințe în sarcinile scrise de mai jos. Stabilirea grupei necesită și o conversație cu Ibra.", "You showed knowledge in the written tasks below. Settling on a group also needs a conversation with Ibra.")}</p><div class="placement-steps">${stageNames.map((s, i) => `<div><b>${exam.answers.some((a) => a.stage === i) ? r.scores[i] + "/8" : "—"}</b><span>${s} · ${stageLevels[i]} ${T("orientativ", "indicative")}${exam.answers.some((a) => a.stage === i) ? "" : T(" · neparcurs", " · not taken")}</span></div>`).join("")}</div><p class="pilot-note">${T("Bancă pilot, praguri nevalidate. Ascultare și vorbire: neevaluate.", "Pilot bank, thresholds not validated. Listening and speaking: not assessed.")} ${exam.practiced ? T("Ai exersat deja materialele în joc.", "You have already practised this material in the game.") : ""}</p><h2>${T("Ce verificăm în conversație?", "What do we check in the conversation?")}</h2><ol><li>${T("Prezintă-te și răspunde la două întrebări neprevăzute.", "Introduce yourself and answer two unexpected questions.")}</li><li>${T("Povestește ce ai făcut ieri, apoi ce vei face mâine.", "Say what you did yesterday, then what you will do tomorrow.")}</li><li>${T("Stabilește o întâlnire și răspunde unui refuz.", "Arrange to meet, and respond to a refusal.")}</li><li>${T("Spune o opinie, explică motivul și răspunde unei întrebări.", "Give an opinion, explain why, and answer a question.")}</li></ol><p>${T("Profesorul verifică înțelegerea, independența răspunsului, claritatea și capacitatea de a continua conversația.", "The teacher checks comprehension, how independently you answer, clarity, and whether you can keep the conversation going.")}</p><div class="result-buttons"><a class="btn primary" href="https://centruldearabalibaneza.com${T("/quiz", "/en/quiz")}?level=${r.level}" target="_top">${T("Vezi cursul potrivit", "See the course that fits")}</a>${button(T("Descarcă rezultatul", "Download the result"), "data-exam-download")}${button(T("Exersează de aici", "Practise from here"), `data-unit="${r.unit}"`, "secondary")}<a class="btn secondary" href="https://centruldearabalibaneza.com${T("/cursuri-limba-araba", "/en/learn-lebanese-arabic")}" target="_blank" rel="noopener">${T("Vezi cursul potrivit", "See the course that fits")} ↗</a><a class="btn secondary" href="https://centruldearabalibaneza.com/trial" target="_blank" rel="noopener">${T("Lecție de probă ↗", "Free trial lesson ↗")}</a>${button(T("Reia testul · aceeași bancă", "Retake the test · same bank"), "data-exam-reset", "secondary")}</div><p class="muted">${T("Rezultatul nu se trimite automat. Fișierul descărcat include răspunsurile tale pentru revizia profesorului.", "The result is not sent automatically. The downloaded file contains your answers for the teacher to review.")}</p></section>`,
      );
      return;
    }
    const current = exam.queue[exam.index];
    api.shell(
      `<section class="placement-question"><div class="eyebrow">${stageNames[current.stage]} · ${exam.index + 1} / 24</div><progress max="24" value="${exam.index}" aria-label="${T("Progresul testului", "Test progress")}"></progress><h1>${esc(current.prompt)}</h1>${current.wrong ? `<div class="story-options">${exam.options.map((a, i) => button(esc(a), `data-exam-option="${i}" data-exam-at="${exam.index}"`, "secondary")).join("")}</div>` : `<form id="exam-answer" data-exam-at="${exam.index}"><label class="input-label" for="exam-input">${T("Răspuns în Arabizi", "Answer in Arabizi")}</label><input id="exam-input" class="typed-answer" autocomplete="off" spellcheck="false" required maxlength="200">${button(T("Înregistrează răspunsul", "Record the answer"), 'type="submit"')}</form>`}${button(T("Nu știu", "I don't know"), `data-exam-skip data-exam-at="${exam.index}"`, "secondary")}<p class="muted">${T("Fără corectare pe parcurs. În această secțiune fiecare răspuns contează o singură dată.", "No corrections along the way. In this section each answer counts once.")}</p>${button(T("Întrerupe testul", "Pause the test"), "data-exam-pause", "secondary")}</section>`,
    );
  }
  function examAnswer(value) {
    if (!exam || exam.done || exam.paused) return;
    const c = exam.queue[exam.index];
    exam.answers.push({
      id: c.id,
      stage: c.stage,
      skill: c.skill,
      value,
      correct:
        value !== "[Nu știu]" &&
        (c.wrong
          ? E.exact(value) === E.exact(c.answer)
          : E.accepts({ ar: c.answer, variants: c.variants }, value)),
    });
    exam.index++;
    if (exam.index === 24) {
      exam.done = true;
      placement();
      return;
    }
    nextOptions();
    placement();
  }
  function nextOptions() {
    const q = exam.queue[exam.index];
    exam.options = q?.wrong ? E.shuffle([q.answer, ...q.wrong]) : [];
  }
  function download() {
    const blob = new Blob([reportText()], { type: "text/plain;charset=utf-8" }),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = "Yalla-orientare-pilot.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.story) {
      run = {
        id: b.dataset.story,
        node: stories.find((s) => s.id === b.dataset.story).start,
        steps: 0,
        items: [],
        errors: 0,
        failed: new Set(),
        ok: false,
      };
      adventure();
    }
    if (b.hasAttribute("data-story-home")) {
      run = null;
      adventure();
    }
    if (b.dataset.storyChoice !== undefined)
      storyChoice(Number(b.dataset.storyChoice));
    if (b.hasAttribute("data-story-next") && run?.ok) {
      const n = stories.find((s) => s.id === run.id).nodes[run.node];
      if (n.item) run.items.push(n.item);
      run.node = n.next;
      run.steps++;
      run.ok = false;
      run.feedback = "";
      adventure();
    }
    if (b.hasAttribute("data-exam-start")) {
      exam = {
        queue: [0, 1, 2].flatMap((s) =>
          E.shuffle(bank.filter((q) => q.stage === s)),
        ),
        index: 0,
        answers: [],
        practiced: api.state.rounds > 0,
      };
      nextOptions();
      placement();
    }
    if (
      b.dataset.examOption !== undefined &&
      Number(b.dataset.examAt) === exam?.index
    )
      examAnswer(exam.options[Number(b.dataset.examOption)]);
    if (
      b.hasAttribute("data-exam-skip") &&
      Number(b.dataset.examAt) === exam?.index
    )
      examAnswer("[Nu știu]");
    if (b.hasAttribute("data-exam-download")) download();
    if (b.hasAttribute("data-exam-reset")) {
      exam = null;
      placement();
    }
    if (b.hasAttribute("data-exam-pause")) {
      exam.paused = true;
      pauseScreen();
    }
    if (b.hasAttribute("data-exam-resume")) {
      exam.paused = false;
      placement();
    }
  });
  document.addEventListener("submit", (ev) => {
    if (ev.target.id === "story-answer") {
      ev.preventDefault();
      const value = document.querySelector("#story-input").value.trim(),
        n = stories.find((s) => s.id === run.id).nodes[run.node];
      if (value)
        storyAnswer(E.accepts({ ar: n.answer, variants: n.variants }, value));
    }
    if (ev.target.id === "exam-answer") {
      ev.preventDefault();
      if (Number(ev.target.dataset.examAt) !== exam?.index) return;
      const value = document.querySelector("#exam-input").value.trim();
      if (value) examAnswer(value);
    }
  });
  root.YallaPlus = { init, render, stories, bank, outcome };
})(window);
