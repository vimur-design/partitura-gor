const NAMES = ['До', 'До♯', 'Ре', 'Ми♭', 'Ми', 'Фа', 'Фа♯', 'Соль', 'Ля♭', 'Ля', 'Си♭', 'Си'];

export const pitchClass = (midi) => ((midi % 12) + 12) % 12;
export const pitchClassName = (midi) => NAMES[pitchClass(midi)];
export const pitchName = (midi) => pitchClassName(midi) + (Math.floor(midi / 12) - 1);

export const CLOUD_KEYS = [0.5, 1, 1.5, 2, 2.5, 3.5, 4, 4.5, 5, 5.5, 6, 6.5].map((column, pitch) => ({
  pitch, storm: Number.isInteger(column), x: column / 7,
}));
