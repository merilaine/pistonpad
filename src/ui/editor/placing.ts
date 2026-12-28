import { useEditor } from '../state/editor.ts';
import { blockOfFavourite, placeBlock } from '../state/logic.ts';

/** The next click on the sheet puts this part there. Dragging it to the sheet does the same */
export const startPlacing = (part: string): void => {
  const block = blockOfFavourite(part);
  if (block) return placeBlock(block);
  useEditor.setState({ placing: part, placingFor: null, placingName: null, tool: 'select', selection: [] });
};
