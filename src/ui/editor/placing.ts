import { useEditor } from '../state/editor.ts';

/** The next click on the sheet puts this part there. Dragging it to the sheet does the same */
export const startPlacing = (part: string): void =>
  useEditor.setState({ placing: part, placingFor: null, placingName: null, tool: 'select', selection: [] });
