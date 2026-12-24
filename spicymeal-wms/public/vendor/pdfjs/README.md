# pdf.js (Mozilla), Apache 2.0

Used by the Signatures screen (public/esign.js) to draw the pages of an uploaded PDF so a signature can be placed on them.
Files copied unchanged from the `pdfjs-dist` package (`legacy/build/` and `standard_fonts/`). The version is in the first line of `pdf.min.mjs`.
To update: `npm pack pdfjs-dist@latest`, copy the same files here, and open a PDF on the Signatures screen to check.
