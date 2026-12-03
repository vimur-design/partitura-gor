const NAMES = ['До', 'До♯', 'Ре', 'Ми♭', 'Ми', 'Фа', 'Фа♯', 'Соль', 'Ля♭', 'Ля', 'Си♭', 'Си'];

export const pitchName = (midi) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
