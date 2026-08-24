# Online PDF Tools — Backend Implementation Plan

## Purpose

This document defines the backend required to make every Online PDF Tools feature work reliably. It is an implementation blueprint only; it does not include backend source code.

## Goals

- Process PDF and document conversion requests securely and accurately.
- Support short-lived guest uploads without requiring an account.
- Provide clear job progress, error states, and downloadable results.
- Scale processing independently from the public website.
- Automatically delete temporary files after a defined retention period.

## Recommended Architecture

Use an API service and asynchronous processing workers:

```text
Browser
  → API service
  → Object storage (uploaded files)
  → Job queue
  → PDF/conversion worker
  → Object storage (result files)
  → API service
  → Browser download
```

### Main services

| Service | Responsibility |
| --- | --- |
| API service | Validates requests, creates jobs, issues upload/download URLs, reports status. |
| Object storage | Stores source files and generated output files temporarily. |
| Job queue | Delivers processing jobs to available workers. |
| Worker service | Performs PDF editing, conversion, compression, and image/document processing. |
| Database | Stores job metadata, status, expiry time, usage limits, and audit events. |
| Cleanup worker | Permanently removes expired files and job records. |

## API Design

Keep endpoints versioned under `/api/v1`.

| Endpoint | Purpose |
| --- | --- |
| `POST /uploads` | Create an upload session and return a signed upload URL. |
| `POST /jobs` | Create a processing job after validating uploaded files and options. |
| `GET /jobs/{jobId}` | Return job state, progress, errors, and result metadata. |
| `GET /jobs/{jobId}/download` | Return a temporary signed URL for the result file. |
| `DELETE /jobs/{jobId}` | Let a visitor delete their pending or completed files early. |
| `GET /health` | Report service health for hosting and monitoring. |

### Standard job states

```text
created → uploaded → queued → processing → completed
                              ↘ failed
created/uploaded/queued → cancelled
completed/failed/cancelled → expired
```

### Required response data

Every job-status response should include:

- `id`
- `tool`
- `status`
- `progress` (0–100 when measurable)
- `createdAt`
- `expiresAt`
- `resultFileName` when completed
- `errorCode` and user-safe `message` when failed

## Tool Capability Matrix

| Frontend tool | Backend operation | Input | Output |
| --- | --- | --- | --- |
| Edit PDF | Apply text/image/annotation edits | PDF + edit instructions | PDF |
| Read PDF | Render or stream PDF pages | PDF | Page images or browser-viewable PDF |
| Compress PDF | Optimize images, fonts, and objects | PDF | PDF |
| Merge PDF | Combine ordered documents | Multiple PDFs | PDF |
| Split PDF | Extract user-selected page ranges | PDF + page ranges | PDF or ZIP |
| Crop PDF | Apply crop boxes to selected pages | PDF + crop coordinates | PDF |
| Rotate PDF | Rotate selected pages | PDF + rotation options | PDF |
| Delete PDF Pages | Remove selected pages | PDF + page list | PDF |
| Extract PDF | Export selected pages | PDF + page list | PDF or ZIP |
| Add Pages to PDF | Insert source pages at selected positions | PDF + PDF/images | PDF |
| Flatten PDF | Merge annotations/forms into page content | PDF | PDF |
| Number PDF Pages | Add page-number overlay | PDF + format options | PDF |
| Highlight PDF | Add highlight annotations | PDF + coordinate data | PDF |
| Annotate PDF | Add comments, drawings, and markers | PDF + annotation data | PDF |
| Unlock PDF | Remove known password protection | Password-protected PDF + password | PDF |
| Sign PDF | Add signature image/certificate data | PDF + signature data | PDF |
| Fill out PDF | Fill supported form fields | PDF + field values | PDF |
| Create Fillable PDF | Add form fields to selected coordinates | PDF + field definitions | PDF |
| PDF to Word | Convert layout/content to DOCX | PDF | DOCX |
| PDF to Excel | Extract tables to XLSX | PDF | XLSX |
| PDF to PowerPoint | Convert pages/content to PPTX | PDF | PPTX |
| PDF to JPG/PNG | Render selected pages | PDF + image settings | JPG, PNG, or ZIP |
| PDF to Text | Extract text and OCR scanned pages | PDF | TXT |
| Office/Image/HTML to PDF | Convert supported source type | Source file/URL-safe HTML | PDF |

## Processing Requirements

### General workflow

1. The browser requests an upload session.
2. The API checks file type, size, user quota, and rate limits.
3. The browser uploads directly to private object storage using a short-lived signed URL.
4. The browser creates a job, naming the requested tool and options.
5. The API validates options and places the job on the appropriate queue.
6. A worker retrieves the source file, processes it in an isolated temporary directory, and writes the result to private storage.
7. The worker updates progress and final status.
8. The browser polls the status endpoint or receives a real-time update.
9. The API gives the browser a short-lived download URL after completion.

### Job classes

Separate queues help prevent one expensive operation from delaying simple jobs:

- `fast-pdf`: merge, split, rotate, delete, extract, page numbering
- `pdf-edit`: annotations, cropping, form filling, signing, flattening
- `conversion`: Office/PDF/image conversion
- `ocr`: scanned-PDF recognition and text extraction
- `large-file`: high-page-count or large uploads

### Reliability controls

- Set a maximum execution time per tool and file-size tier.
- Retry only transient infrastructure failures, never malformed files or unsupported formats.
- Make jobs idempotent with a client request ID so repeated clicks do not create duplicate work.
- Save structured failure codes for support and monitoring.
- Avoid partial downloads: only expose a result after integrity validation succeeds.

## File Validation and Limits

Validate file content on the server; never rely only on filename extensions or browser MIME types.

### Initial limits

| Limit | Suggested starting value |
| --- | --- |
| Maximum files per job | 20 |
| Maximum file size | 100 MB |
| Maximum combined job size | 250 MB |
| Maximum PDF pages | 500 |
| Guest retention time | 1 hour |
| Signed upload URL lifetime | 10 minutes |
| Signed download URL lifetime | 10 minutes |

Tune these values after measuring worker capacity and operational costs.

## Security and Privacy

- Use HTTPS for every frontend, API, upload, and download request.
- Keep file storage private; access must use short-lived signed URLs only.
- Validate actual file signatures (magic bytes), file size, page count, and archive contents.
- Scan uploads for malware before processing or before exposing results.
- Run every worker job in an isolated, non-root container with no access to internal services or host files.
- Disable outbound network access from file-processing containers unless a tool explicitly requires it.
- Protect against ZIP bombs, decompression bombs, malformed PDFs, and oversized images.
- Encrypt files at rest and encrypt database connections.
- Do not log file contents, document text, passwords, signed URLs, or personally identifiable data.
- Delete source and result files automatically at expiry, including failed-job inputs.
- Show a clear privacy notice that documents the retention period and deletion policy.

### Sensitive operations

For password-protected PDFs, signatures, and fillable forms:

- Accept passwords only over HTTPS and retain them only in worker memory.
- Never place passwords in URL parameters, browser local storage, logs, or persistent job records.
- Clearly distinguish visual e-signatures from certificate-based digital signatures.
- Use an approved key-management service for any certificate-based signing feature.

## Data Model

### Job record

| Field | Description |
| --- | --- |
| `id` | Public, unguessable job identifier. |
| `tool` | Requested tool identifier. |
| `status` | Current lifecycle state. |
| `requestId` | Idempotency identifier supplied by the browser. |
| `inputFiles` | Private storage keys and safe metadata. |
| `options` | Validated processing settings. |
| `outputFile` | Private storage key and safe metadata after completion. |
| `progress` | Worker-reported percentage. |
| `errorCode` | Internal stable error classification. |
| `createdAt` / `updatedAt` / `expiresAt` | Lifecycle timestamps. |

### Do not persist

- PDF passwords
- Raw document content
- Signature private keys
- Full signed upload or download URLs

## Error Handling

Give the browser friendly messages while recording detailed internal causes.

| Condition | Browser message |
| --- | --- |
| Unsupported file | “This file type is not supported for this tool.” |
| Invalid or corrupted PDF | “We could not read this PDF. Try another file.” |
| Password required | “Enter the PDF password to continue.” |
| Wrong password | “That password could not unlock this PDF.” |
| File too large | “This file exceeds the current upload limit.” |
| Too many pages | “This PDF has more pages than this tool currently supports.” |
| Worker timeout | “This file took too long to process. Please try a smaller file.” |
| Temporary service issue | “Processing is temporarily unavailable. Please try again shortly.” |

## Frontend Integration Contract

The current website should connect each tool button to a tool page or modal that supports:

1. File selection and drag-and-drop upload.
2. Tool-specific settings.
3. Upload progress.
4. Job progress and waiting state.
5. Clear failure messages with a retry path.
6. A download button after completion.
7. File expiry messaging and an optional immediate-delete action.

The frontend must not attempt document processing in the browser for large or sensitive jobs. It should send only validated user options and job requests to the API.

## Observability

Track operational metrics without collecting document contents:

- Jobs created, completed, failed, expired, and cancelled by tool.
- Queue wait time and total processing duration.
- Worker CPU, memory, disk, and error rate.
- Upload/download volume and storage cleanup success.
- Conversion quality failures and unsupported-file rates.
- Rate-limit and malware-scan events.

Create alerts for queue backlog, elevated failure rates, failed cleanup jobs, storage growth, and worker crashes.

## Testing Plan

### Functional testing

- Test every tool with valid single-page, multi-page, encrypted, scanned, and large PDFs.
- Test each accepted source format and output format.
- Verify page order, dimensions, rotation, metadata handling, and download integrity.
- Test job cancellation, expiry, retry behavior, and duplicate request IDs.

### Security testing

- Test malformed PDFs, malicious archives, oversized images, and mismatched extensions.
- Verify signed URLs cannot access unrelated files and expire correctly.
- Verify jobs from one visitor cannot be read or deleted by another visitor.
- Test worker-container isolation and blocked network access.

### Performance testing

- Measure common tools with small, medium, and large files.
- Load test concurrent uploads and queued jobs.
- Confirm queue prioritization prevents expensive OCR/conversion jobs from blocking basic PDF operations.

## Delivery Phases

### Phase 1 — Core PDF operations

- Uploads, job lifecycle, storage cleanup, downloads, merge, split, rotate, delete, extract, and compression.

### Phase 2 — Editing and forms

- Crop, annotations, page numbering, flattening, form filling, and visual e-signatures.

### Phase 3 — Conversion

- PDF/image conversion, Office-to-PDF conversion, PDF-to-Office conversion, and HTML-to-PDF.

### Phase 4 — Advanced processing

- OCR, table extraction, certificate-based signing, quotas/accounts, analytics dashboard, and billing if required.

## Acceptance Criteria

The backend is ready for production when:

- Every listed tool creates, processes, and returns jobs through the same secure lifecycle.
- Unsupported or unsafe files fail safely with clear user messages.
- Source and result files are private and deleted automatically after expiry.
- Files from different visitors cannot be accessed across jobs.
- Workers recover from transient failures and do not block the API.
- Monitoring shows job status, performance, failures, and successful cleanup.
- The frontend can upload files, track progress, download results, and delete files using documented API endpoints.
