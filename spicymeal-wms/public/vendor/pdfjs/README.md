# pdf.js (Mozilla), version 5.4.296, Apache-2.0

Copied unchanged from the npm package `pdfjs-dist` (`legacy/build`, `standard_fonts`, and the plain JavaScript JPEG 2000 reader from `wasm`).
Used only by `public/menuslides.js`, which turns the pages of a PDF into pictures for the branch TV screens. It is loaded
when someone picks a PDF, not with the page. No wasm file is kept here because the site's security rules do not allow wasm.

To update: `npm pack pdfjs-dist@<version>`, copy the same files, change the version above, and try a PDF at Menu Screens.

Also used by the Signatures screen (`public/esign.js`), which draws the pages of an uploaded PDF so a signature can be placed on them.
