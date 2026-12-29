export const qualificationPacks = [
  {
    id: "synthetic-masonry-helper-v1",
    title: "Masonry Helper — illustrative demo pack",
    sector: "Construction",
    nsqfLevel: "Illustrative level 3",
    source: "Synthetic fixture authored for this prototype",
    version: "Demo v1.0 · 2026-12-29",
    verified: false,
    description: "Practice criteria for a demo masonry-helper assessment. These are not official NSQF criteria.",
    keywords: ["masonry", "brick", "mortar", "plaster", "construction", "wall", "trowel", "laying"],
    units: [
      {
        id: "masonry-preparation",
        title: "Prepare a safe work area",
        criteria: [
          {
            id: "site-check",
            description: "Checks the work area and identifies immediate hazards.",
            indicators: ["Keeps the work zone clear", "Identifies an unsafe surface or obstruction"]
          },
          {
            id: "tools-materials",
            description: "Selects and organizes suitable tools and materials for the task.",
            indicators: ["Selects a suitable trowel", "Checks materials before use"]
          }
        ]
      },
      {
        id: "brickwork",
        title: "Demonstrate basic brickwork",
        criteria: [
          {
            id: "mortar-mix",
            description: "Prepares and handles mortar for a small demonstration task.",
            indicators: ["Uses a consistent mix", "Handles materials with care"]
          },
          {
            id: "brick-alignment",
            description: "Places bricks and checks alignment during the task.",
            indicators: ["Maintains a straight course", "Checks alignment while working"]
          }
        ]
      }
    ]
  },
  {
    id: "synthetic-kitchen-helper-v1",
    title: "Kitchen Helper — illustrative demo pack",
    sector: "Hospitality",
    nsqfLevel: "Illustrative level 2",
    source: "Synthetic fixture authored for this prototype",
    version: "Demo v1.0 · 2026-12-29",
    verified: false,
    description: "Practice criteria for a demo kitchen-helper assessment. These are not official NSQF criteria.",
    keywords: ["kitchen", "food", "cooking", "vegetable", "hygiene", "knife", "prep", "meal"],
    units: [
      {
        id: "kitchen-safety",
        title: "Prepare a clean work area",
        criteria: [
          {
            id: "clean-area",
            description: "Prepares a clean work surface before food preparation.",
            indicators: ["Cleans the work surface", "Keeps raw and ready-to-eat food separate"]
          },
          {
            id: "safe-tools",
            description: "Selects and handles preparation tools safely.",
            indicators: ["Uses a stable cutting surface", "Handles tools carefully"]
          }
        ]
      },
      {
        id: "food-preparation",
        title: "Demonstrate basic food preparation",
        criteria: [
          {
            id: "ingredient-prep",
            description: "Prepares ingredients using an orderly method.",
            indicators: ["Washes ingredients", "Uses a consistent preparation method"]
          },
          {
            id: "clean-down",
            description: "Keeps the area orderly and cleans up after the task.",
            indicators: ["Stores tools safely", "Leaves the work area clean"]
          }
        ]
      }
    ]
  }
];

export const ratingScale = [
  { value: "0", label: "0 · Not yet demonstrated" },
  { value: "1", label: "1 · Needs support" },
  { value: "2", label: "2 · Demonstrated with prompts" },
  { value: "3", label: "3 · Demonstrated independently" },
  { value: "not_observed", label: "Not observed" },
  { value: "not_applicable", label: "Not applicable" }
];

export const agreementSample = [
  { criterion: "Sample 1", assessorA: 0, assessorB: 0 },
  { criterion: "Sample 2", assessorA: 1, assessorB: 1 },
  { criterion: "Sample 3", assessorA: 2, assessorB: 2 },
  { criterion: "Sample 4", assessorA: 3, assessorB: 3 },
  { criterion: "Sample 5", assessorA: 1, assessorB: 2 },
  { criterion: "Sample 6", assessorA: 2, assessorB: 1 },
  { criterion: "Sample 7", assessorA: 3, assessorB: 2 },
  { criterion: "Sample 8", assessorA: 0, assessorB: 1 }
];

export const consistencyScenarios = [
  {
    id: "prepare-area",
    title: "Prepare a work area",
    description: "In a practice task, the worker clears the walkway and points out an uneven surface before beginning."
  },
  {
    id: "select-tools",
    title: "Select tools",
    description: "The worker chooses a suitable hand tool and checks that the materials are ready to use."
  },
  {
    id: "handle-material",
    title: "Handle materials",
    description: "The worker prepares a small amount of practice material and handles it carefully."
  },
  {
    id: "check-alignment",
    title: "Check alignment",
    description: "The worker places a short row of practice blocks and checks whether the row is straight."
  }
];
