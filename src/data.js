// Reference fixtures for the prototype.
// EVERYTHING in this file is synthetic and illustrative. None of these packs,
// levels, units, criteria or ratings come from NSQF/NCVET or any official source.

export const qualificationPacks = [
  {
    id: "synthetic-masonry-helper-v1",
    title: "Masonry Helper — illustrative demo pack",
    sector: "Construction",
    level: "Illustrative level 3",
    source: "Synthetic fixture authored for this prototype",
    version: "Demo v1.0",
    effectiveDate: "2026-12-29",
    reviewStatus: "illustrative",
    builtIn: true,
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
    level: "Illustrative level 2",
    source: "Synthetic fixture authored for this prototype",
    version: "Demo v1.0",
    effectiveDate: "2026-12-29",
    reviewStatus: "illustrative",
    builtIn: true,
    description: "Practice criteria for a demo kitchen-helper assessment. These are not official NSQF criteria.",
    keywords: ["kitchen", "food", "cooking", "vegetable", "hygiene", "knife", "prep", "meal", "preparation", "chopping"],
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

// Generic rating anchors shown beside every criterion while scoring.
export const ratingScale = [
  { value: "0", short: "0", label: "0 · Not yet demonstrated", anchor: "Did not perform the task, or performed it unsafely, during the observation." },
  { value: "1", short: "1", label: "1 · Needs support", anchor: "Attempted the task but needed step-by-step help or correction to finish." },
  { value: "2", short: "2", label: "2 · Demonstrated with prompts", anchor: "Completed the task correctly with occasional reminders or prompts." },
  { value: "3", short: "3", label: "3 · Demonstrated independently", anchor: "Completed the task correctly and safely without prompts." },
  { value: "not_observed", short: "NO", label: "Not observed", anchor: "The task was not seen. This is not a failing score." },
  { value: "not_applicable", short: "N/A", label: "Not applicable", anchor: "The criterion does not apply to this worker's context." }
];

export const agreementSampleMeta = {
  synthetic: true,
  label: "Fabricated example ratings",
  description: "Eight invented paired ratings used only to demonstrate how an agreement statistic is reported. Not collected from real assessors."
};

export const agreementSample = [
  { criterion: "S-01", assessorA: 0, assessorB: 0 },
  { criterion: "S-02", assessorA: 1, assessorB: 1 },
  { criterion: "S-03", assessorA: 2, assessorB: 2 },
  { criterion: "S-04", assessorA: 3, assessorB: 3 },
  { criterion: "S-05", assessorA: 1, assessorB: 2 },
  { criterion: "S-06", assessorA: 2, assessorB: 1 },
  { criterion: "S-07", assessorA: 3, assessorB: 2 },
  { criterion: "S-08", assessorA: 0, assessorB: 1 }
];

export const consistencyScenarios = [
  { id: "prepare-area", title: "Prepare a work area", description: "In a practice task, the worker clears the walkway and points out an uneven surface before beginning." },
  { id: "select-tools", title: "Select tools", description: "The worker chooses a suitable hand tool and checks that the materials are ready to use." },
  { id: "handle-material", title: "Handle materials", description: "The worker prepares a small amount of practice material and handles it carefully." },
  { id: "check-alignment", title: "Check alignment", description: "The worker places a short row of practice blocks and checks whether the row is straight." },
  { id: "clean-up", title: "Clean up", description: "After the task the worker returns tools but leaves some material on the floor until reminded." },
  { id: "hazard-report", title: "Report a hazard", description: "The worker notices a loose plank, stops, and asks the supervisor before continuing." }
];
