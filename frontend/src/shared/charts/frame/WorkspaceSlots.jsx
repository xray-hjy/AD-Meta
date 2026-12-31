import { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';

export const WorkspaceSlots = createContext(null);

export function WorkspaceSlot({ name, children }) {
  const slots = useContext(WorkspaceSlots);
  if (!slots) return children;
  return slots[name] ? createPortal(children, slots[name]) : null;
}
