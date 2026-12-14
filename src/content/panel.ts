import { createPanelHost } from '../ui/panel-host';
import {
  resolveLinkedInLeftRailMountTarget,
  resolveRailInsertionAnchor,
  railWidthReferences
} from '../sites/linkedin/panel-mount';

export type { PanelOptions } from '../ui/panel-host';

export const { ensureFloatingOptionsPanel, removeFloatingOptionsPanel, updateFeedStatus } = createPanelHost({
  locate: resolveLinkedInLeftRailMountTarget,
  anchor: resolveRailInsertionAnchor,
  references: railWidthReferences
});
