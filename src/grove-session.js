import { prepareTree } from './branches.js';

const chooseTree = (trees, id) => trees.find((tree) => tree.id === id)?.id ?? trees[0]?.id ?? null;

function omitEmptyCloudEdits(garden) {
  if (!Object.hasOwn(garden, 'cloudEdits') || Object.keys(garden.cloudEdits ?? {}).length)
    return garden;
  const { cloudEdits, ...rest } = garden;
  return rest;
}

export function startSession(garden) {
  return { garden: omitEmptyCloudEdits(garden), selectedId: chooseTree(garden.trees), history: [] };
}

function remember(state, garden, selectedId, previous) {
  return {
    garden: omitEmptyCloudEdits(garden),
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
    case 'landscape': {
      const previous = {};
      for (const key of Object.keys(action.changes)) previous[key] = garden[key];
      return remember(state, { ...garden, ...action.changes }, selectedId, previous);
    }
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
      const next = { ...garden, trees: remaining };
      const previous = { trees };
      const removed = Object.keys(garden.cloudEdits ?? {}).filter(
        (key) => key.slice(0, key.lastIndexOf(':')) === 't:' + action.id,
      );
      if (removed.length) {
        previous.cloudEdits = garden.cloudEdits;
        next.cloudEdits = { ...garden.cloudEdits };
        for (const key of removed) delete next.cloudEdits[key];
      }
      return remember(state, next, nextId, previous);
    }
    case 'load':
      return remember(state, action.garden, null, { cloudEdits: undefined, ...garden });
    case 'undo': {
      const last = history.at(-1);
      if (!last) return state;
      const restored = omitEmptyCloudEdits({ ...garden, ...last.previous });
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
