export const STEPS = [
  { key: "words", ground: "sol-de-sabana", ink: "cafe-de-origen", hand: "primero, la nariz", next: "Ahora, un sorbo" },
  { key: "feel", ground: "verde-moriche", ink: "crema-de-papel", hand: "un sorbo, sin afán", next: "Seguir" },
  { key: "liking", ground: "cereza-profunda", ink: "crema-de-papel", hand: "y ahora, la verdad", next: "Listo" },
];

export const DONE = { ground: "cafe-de-origen", ink: "crema-de-papel", accent: "luz-de-manana", hand: "suelta el teléfono y disfruta el café" };

export const firstStep = (answers) => (answers.done ? "done" : 0);

const WHEEL_WORDS = { ground: "crema-de-papel", ink: "cafe-de-origen" };

export const stepsFor = (vocabulary) => (vocabulary === "rueda" ? [{ ...STEPS[0], ...WHEEL_WORDS }, ...STEPS.slice(1)] : STEPS);
