# 📄 OmniPDF

An elegant, secure, and self-hosted web application for handling all your PDF needs. Merge, split, compress, crop, fill, sign, and convert documents locally without uploading your private files to third-party cloud servers.

## ✨ Features

- **Convert from PDF**: PDF to Word (Docx), Excel (Xlsx), PowerPoint (Pptx), Text (Txt), and Images (JPG/PNG).
- **Convert to PDF**: Convert Word, Excel, PowerPoint, HTML, and popular Image formats directly to PDF.
- **Document Actions**: Merge, split, rotate, crop, compress, delete/extract pages, flatten, and add page numbers.
- **Annotate & Secure**: Highlight text, draw/annotate, insert electronic signatures, fill interactive forms, and manage passwords.
- **Built-in OCR**: Extract readable text from scanned PDF files.
- **Instant Previews**: Preview uploaded files and verify converted outputs (including text extraction and unzipped image galleries) directly in the browser before downloading.

## 🛠️ Tech Stack

- **Frontend**: Vanilla HTML5, CSS3 (harmony color palettes, responsive layouts), and modern JavaScript.
- **Backend**: Node.js & Express.
- **Core PDF Engines**: `pdf-lib` and `unpdf` (PDFJS under the hood).
- **Extraction & Formatting**: `jszip` (in-memory zip preview), `exceljs`, `docx`.

## 🚀 Getting Started

### Prerequisites
- Node.js (v18+)

### Installation
1. Clone the repository:
   ```bash
   git clone https://github.com/abidali72/OmniPDF.git
   cd OmniPDF
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the application:
   ```bash
   npm start
   ```

4. Open `http://localhost:3000` in your web browser.
