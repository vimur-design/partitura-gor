import { prepareTree } from './branches.js';

const chooseTree = (trees, id) => trees.find((tree) => tree.id === id)?.id ?? trees[0]?.id ?? null;

export function startSession(garden) {
  return { garden, selectedId: chooseTree(garden.trees), history: [] };
}

function remember(state, garden, selectedId, previous) {
  return {
    garden,
    selectedId: chooseTree(garden.trees, selectedId),
    history: [...state.history.slice(-31), { previous, selectedId: state.selectedId }],
  };
}

export function editSession(state, action) {
  const { garden, selectedId, history } = state;
  const { trees } = garden;
  switch (action.type) {
    case 'select':
      return { ...state, selectedId: chooseTree(trees, action.id) };
    case 'settings':
      return { ...state, garden: action.update(garden) };
    case 'plant':
      if (trees.length >= 128) return state;
      return remember(state, { ...garden, trees: [...trees, action.tree] }, action.tree.id, { trees });
    case 'patch': {
      const current = trees.find((t) => t.id === action.id);
      if (!current || Object.entries(action.patch).every(([key, value]) => current[key] === value))
        return state;
      const changed = prepareTree({ ...current, ...action.patch });
      return remember(
        state,
        { ...garden, trees: trees.map((t) => (t === current ? changed : t)) },
        action.id,
        { trees },
      );
    }
    case 'remove': {
      const index = trees.findIndex((t) => t.id === action.id);
      if (index < 0) return state;
      const remaining = trees.filter((t) => t.id !== action.id);
      const nextId =
        action.id === selectedId ? remaining[Math.min(index, remaining.length - 1)]?.id : selectedId;
      return remember(state, { ...garden, trees: remaining }, nextId, { trees });
    }
    case 'load':
      return remember(state, action.garden, null, garden);
    case 'undo': {
      const last = history.at(-1);
      if (!last) return state;
      const restored = { ...garden, ...last.previous };
      return {
        garden: restored,
        selectedId: chooseTree(restored.trees, last.selectedId),
        history: history.slice(0, -1),
      };
    }
    default:
      return state;
  }
}
