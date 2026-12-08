/* Built-in sample lesson, loaded the first time the app opens.
   Video: "The simple story of photosynthesis and food" by Amanda Ooten (TED-Ed, 4:01).
   Checkpoint times follow the video's English subtitles: each question appears just after
   the idea it checks has been explained. */
(function (IVL) {
  'use strict';

  // Question image: a magnified leaf surface with two stomata (drawn here, so no external file is needed).
  const leafSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270">
  <defs>
    <pattern id="cells" width="84" height="52" patternUnits="userSpaceOnUse">
      <rect x="3" y="3" width="78" height="20" rx="10" fill="#e3f3d6" stroke="#aed795" stroke-width="3"/>
      <rect x="-39" y="29" width="78" height="20" rx="10" fill="#e3f3d6" stroke="#aed795" stroke-width="3"/>
      <rect x="45" y="29" width="78" height="20" rx="10" fill="#e3f3d6" stroke="#aed795" stroke-width="3"/>
    </pattern>
    <g id="stoma">
      <ellipse rx="52" ry="40" fill="#d6edc6" stroke="#aed795" stroke-width="3"/>
      <path d="M0 -32 C-44 -32 -44 32 0 32 C-11 19 -11 -19 0 -32Z" fill="#86c96f" stroke="#3f8a32" stroke-width="3"/>
      <path d="M0 -32 C44 -32 44 32 0 32 C11 19 11 -19 0 -32Z" fill="#86c96f" stroke="#3f8a32" stroke-width="3"/>
      <ellipse rx="5.5" ry="21" fill="#1f3d18"/>
      <circle cx="-21" cy="-10" r="4.5" fill="#3f8a32"/><circle cx="-23" cy="7" r="4.5" fill="#3f8a32"/><circle cx="-15" cy="20" r="3.5" fill="#3f8a32"/>
      <circle cx="21" cy="-9" r="4.5" fill="#3f8a32"/><circle cx="23" cy="8" r="4.5" fill="#3f8a32"/><circle cx="15" cy="-21" r="3.5" fill="#3f8a32"/>
    </g>
  </defs>
  <rect width="480" height="270" fill="#cfe9bd"/>
  <rect width="480" height="270" fill="url(#cells)"/>
  <use href="#stoma" transform="translate(150 118) rotate(-18)"/>
  <use href="#stoma" transform="translate(345 150) rotate(22) scale(1.1)"/>
  <rect x="14" y="228" width="236" height="30" rx="15" fill="#ffffff" opacity=".92"/>
  <text x="32" y="248" font-family="Arial, sans-serif" font-size="15" fill="#2f5d22">Leaf surface, magnified</text>
</svg>`;
  const leafImage = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(leafSvg)}`;

  IVL.SAMPLE_LESSONS = [
    {
      id: 'sample-photosynthesis',
      sample: true,
      title: 'The simple story of photosynthesis and food',
      description: 'Follow carbon, hydrogen and oxygen from the air and soil into the food on your plate, and back out again.',
      credit: 'Video: TED-Ed, lesson by Amanda Ooten',
      video: { type: 'youtube', id: 'eo5XndJaz-Y' },
      duration: 241,
      questions: [
        {
          id: 'q-elements',
          time: 28,
          type: 'mcq',
          prompt: 'Carbohydrates are built from atoms of which three elements?',
          options: ['Carbon, nitrogen and oxygen', 'Hydrogen, oxygen and nitrogen', 'Carbon, hydrogen and oxygen', 'Carbon, hydrogen and phosphorus'],
          answer: 2,
          hint: 'Listen again to what carbohydrates contain. It comes right after the fact about how much of our food is carbohydrate.',
          explanation: 'Carbohydrates make up about 60% of the food we eat, and they are made of carbon, hydrogen and oxygen. The rest of the video follows where each of those atoms comes from.',
          replayFrom: 12,
        },
        {
          id: 'q-stomata',
          time: 56,
          type: 'mcq',
          prompt: 'The tiny pores on a leaf are called stomata. What does a plant take in through them to get the carbon it needs?',
          image: leafImage,
          imageAlt: 'Magnified leaf surface showing two stomata: pairs of bean-shaped guard cells around a small dark pore.',
          options: ['Water from the soil', 'Minerals from rainwater', 'Oxygen from the air', 'Carbon dioxide from the air'],
          answer: 3,
          hint: 'Rewatch how the plant collects its carbon atoms, and notice that water gets in a different way.',
          explanation: 'Carbon dioxide from the air enters through the stomata. Water, which supplies the hydrogen and oxygen, comes up through the roots instead.',
          replayFrom: 32,
        },
        {
          id: 'q-glucose',
          time: 116,
          type: 'tf',
          prompt: 'True or false: the first carbohydrate a plant makes during photosynthesis is starch.',
          options: ['True', 'False'],
          answer: 1,
          hint: 'Listen for the name of the simple carbohydrate the chloroplast builds.',
          explanation: 'False. Photosynthesis first makes glucose, a simple sugar (C₆H₁₂O₆). The plant can then turn glucose into bigger carbohydrates such as cellulose and starch.',
          replayFrom: 98,
        },
        {
          id: 'q-cellulose',
          time: 141,
          type: 'mcq',
          prompt: 'What does a plant use cellulose for?',
          options: ['Storing energy for later', 'Keeping itself strong', 'Absorbing sunlight', 'Taking in carbon dioxide'],
          answer: 1,
          hint: 'Two carbohydrates are compared here. Listen for which one gives the plant its structure and which one stores energy.',
          explanation: 'Cellulose keeps the plant strong. In our diet we call it fiber. Starch is the carbohydrate that stores energy.',
          replayFrom: 118,
        },
        {
          id: 'q-atp',
          time: 170,
          type: 'mcq',
          prompt: 'Once you have digested a carbohydrate meal, which part of your cells turns the glucose into ATP?',
          options: ['Mitochondria', 'Chloroplasts', 'The nucleus', 'Stomata'],
          answer: 0,
          hint: 'Rewatch what happens to glucose once it is inside your cells.',
          explanation: 'Mitochondria break glucose down into ATP, the energy molecule that powers the work your cells do.',
          replayFrom: 148,
        },
        {
          id: 'q-oxygen',
          time: 231,
          type: 'tf',
          prompt: 'True or false: the oxygen we breathe in helps our mitochondria break down the carbohydrates we eat.',
          options: ['True', 'False'],
          answer: 0,
          hint: 'Rewatch the last part of the video, about the gas that plants give off and we breathe in.',
          explanation: 'True. Plants release oxygen during photosynthesis, and our mitochondria use it to break glucose down into ATP. Plants have mitochondria too, and do the same with the glucose they make.',
          replayFrom: 202,
        },
      ],
    },
  ];
})(window.IVL);
