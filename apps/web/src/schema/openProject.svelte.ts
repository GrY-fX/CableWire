import type { DeviceField, SheetField } from '@cablewire/core';

/**
 * A little of the open project shared with the symbol editor: its device and sheet
 * properties, offered there as placeholders for symbol and title block texts.
 */
export const openProject = $state<{ deviceFields: DeviceField[]; sheetFields: SheetField[] }>({
  deviceFields: [],
  sheetFields: [],
});
