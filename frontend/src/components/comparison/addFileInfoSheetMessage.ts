/** Bottom-sheet copy for the + button. Phones and touch slates do not drag files. */
export function addFileInfoSheetMessage(useModalForTooltips: boolean): string {
  return useModalForTooltips
    ? 'Tap to choose text or image files to add'
    : 'Select or drag text and image files here'
}
