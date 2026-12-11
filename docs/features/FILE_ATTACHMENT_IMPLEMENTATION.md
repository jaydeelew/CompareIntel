# File attachments

Users can attach text, code, documents (PDF, DOCX, DOC, ODT), and images (PNG, JPEG, WebP, GIF, HEIC/HEIF) to a comparison. HEIC/HEIF is converted to JPEG in the browser with lazy-loaded `heic2any` before base64 encoding (`frontend/src/utils/convertHeicToJpeg.ts`). Images go to vision-capable models as base64. Document and text contents are extracted in the browser and sent as text.

The composer stores extracted content separately from the visible placeholder so a follow-up can still expand the file after the original `File` object is gone.

## What the user sees

Attachment UI is `frontend/src/components/comparison/FileUpload.tsx`, used by `ComparisonForm.tsx`.

- Attach with the file button or by dropping files on the composer.
- New files are chip attachments. They are not always inserted into the textarea. A placeholder such as `[file: filename.txt]` or `[image: filename.png]` is still the token `expandFiles` looks for when one is present in the text.
- Several files can be attached. Order of chips is the order used when a placeholder is not in the text.
- History chips and the anonymous saved prompt show placeholders, not the full extracted body. A signed-in conversation stores the expanded prompt (see Storage).
- Images at or above 1 MB (`LARGE_IMAGE_THRESHOLD_BYTES` in `FileUpload.tsx`) show a size warning. That warning is not a hard reject and it is not a per-tier limit.

When an image is attached, the model list filters to vision-capable models. At least one vision-capable model has to be selected for the image to be interpreted.

## Types

`AttachedFile` and `StoredAttachedFile` are exported from `FileUpload.tsx`.

```typescript
export interface AttachedFile {
  id: string
  file: File
  name: string
  placeholder: string
  base64Data?: string
  mimeType?: string
}

export interface StoredAttachedFile {
  id: string
  name: string
  placeholder: string
  content?: string
  base64Data?: string
  mimeType?: string
}
```

`StoredAttachedFile.content` is optional because image rows restored from history carry `base64Data` and `mimeType` instead of extracted text.

## Expansion

`expandFiles` and `extractFileContentForStorage` live in `frontend/src/hooks/useFileHandling.ts`.

Text and documents are wrapped as:

```text
[FILE: filename]
<extracted text>
[/FILE: filename]
```

If the placeholder is in the prompt, it is replaced in place. If the attachment was only a chip, the section is appended after the user's text, in attachment order. Image rows that already have `base64Data` are skipped here. They travel on the compare request as `attached_images`, not inside the prompt text.

Extraction:

- PDF: PDF.js (`pdfjsLib`)
- DOCX: `mammoth`
- DOC and ODT: read as text, with an error section if that fails
- Text and code: `FileReader`

A failed extraction becomes `[FILE: name - extraction failed]` and does not stop the other files.

Follow-up history is expanded in `frontend/src/utils/conversationPreparer.ts`, which `useComparisonStreaming` calls before `POST /api/compare-stream`. User messages that still contain a placeholder are expanded with the stored files. Assistant messages are left as stored. Per-model filtering of that history is described in [PER_MODEL_CONVERSATION_HISTORY.md](./PER_MODEL_CONVERSATION_HISTORY.md).

Loading a saved conversation restores rows in `frontend/src/hooks/useConversationManager.ts`, which calls `storedRecordsToAttachedFiles` from `frontend/src/utils/attachmentStorage.ts`.

## Storage

Anonymous conversations use localStorage through `saveConversationToLocalStorage` in `frontend/src/hooks/useConversationHistory.ts`. The on-screen user message is the unexpanded composer text, and that string is what gets saved as `input_data`. `file_contents` holds extracted document text from `extractFileContentForStorage`. Image base64 is moved to IndexedDB when that write succeeds (`externalizeImageAttachmentsForStorage` in `frontend/src/utils/conversationAttachmentStore.ts`). The localStorage JSON then keeps an `attachment_ref` instead of the bytes. If IndexedDB fails, the base64 stays inline. localStorage is still limited by the browser (commonly 5–10 MB per origin). That limit is not a subscription tier.

Signed-in conversations are written by `comparison_stream.py`. `Conversation.input_data` is the expanded prompt from the request (`input_data` after `expandFiles`), so the stored text includes `[FILE: …]` bodies. `Conversation.file_contents` is a text column filled only by `serialize_attached_images` in `backend/app/attachment_storage.py`: image `name`, `placeholder`, `mime_type`, and `base64_data`. Extracted document text is not copied into that column. Image bytes stay in the database. They are not written to object storage. The row is available on other devices with the account, and it is bounded by the database and by the API body limit (`client_max_body_size 20M` on the nginx `/api/` proxy). Reloading that conversation returns `file_contents` for the images and the expanded `input_data` for the text.

## What is sent to the API

Document text is extracted in the browser. The original file is not uploaded as multipart form data.

Images are different. The compare payload includes `attached_images` with base64 data and a MIME type (`useComparisonStreaming.ts`, `Conversation` image fields on the backend). Those bytes leave the browser. They are also what signed-in history stores for a later follow-up.

File type checks run before extraction. The allow-list is text, code, PDF, DOCX, DOC, ODT, and the image types above (plus `.rtf` and additional code extensions in `FileUpload.tsx`). Other binaries are rejected.

## Token estimates

`TokenUsageDisplay` debounces the composer by 600 ms, asks `onExpandFiles` for the expanded prompt, and posts it to `POST /api/estimate-tokens` (`frontend/src/services/compareService.ts`, handler in `backend/app/routers/api/core.py`). The estimate request has no image field, so image bytes are not part of that count.

If the estimate request has not returned, the client uses `estimateTokensSimple`: `ceil(text.length / 4)` on non-empty text (`frontend/src/services/sseProcessor.ts`). That fallback does not add raw file sizes on top of the text.

## Related code

- `frontend/src/components/comparison/FileUpload.tsx` — picker, drop, types, HEIC conversion, 1 MB image warning
- `frontend/src/hooks/useFileHandling.ts` — extract and expand
- `frontend/src/utils/conversationPreparer.ts` — follow-up expansion
- `frontend/src/hooks/useConversationHistory.ts` — local save
- `frontend/src/hooks/useConversationManager.ts` — restore, via `storedRecordsToAttachedFiles` in `frontend/src/utils/attachmentStorage.ts`
- `frontend/src/utils/conversationAttachmentStore.ts` — IndexedDB offload for anonymous image bytes
- `frontend/src/hooks/useComparisonStreaming.ts` — `attached_images` on the compare request
- `backend/app/attachment_storage.py` — JSON for image rows stored on `Conversation.file_contents`
- [PER_MODEL_CONVERSATION_HISTORY.md](./PER_MODEL_CONVERSATION_HISTORY.md)
- [CONTEXT_MANAGEMENT_IMPLEMENTATION.md](./CONTEXT_MANAGEMENT_IMPLEMENTATION.md)
