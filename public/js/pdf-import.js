// PDF Import feature for Reqwise
// PDF.js is loaded only when the user selects a PDF.

let pdfjsPromise = null;

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_PAGES = 25;
const MAX_TEXT_LENGTH = 5000;

async function loadPdfJs() {
    if (!pdfjsPromise) {
        pdfjsPromise = import(
            'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.mjs'
        )
            .then((pdfjsLib) => {
                pdfjsLib.GlobalWorkerOptions.workerSrc =
                    'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.mjs';

                return pdfjsLib;
            })
            .catch((error) => {
                pdfjsPromise = null;
                throw error;
            });
    }

    return pdfjsPromise;
}

export function initPdfImport({ textarea, errorBox }) {

    const fileInput = document.getElementById('pdfFile');
    const chooseButton = document.getElementById('choosePdf');
    const status = document.getElementById('pdfStatus');

    if (!textarea || !errorBox || !fileInput || !chooseButton || !status) {
        console.error('PDF Import: Required HTML elements were not found.');
        return;
    }

    function showError(message) {
        errorBox.textContent = message;
        errorBox.classList.add('show');
        status.textContent = '';
    }

    chooseButton.addEventListener('click', () => {
        fileInput.click();
    });

    fileInput.addEventListener('change', async () => {

        const file = fileInput.files?.[0];

        if (!file) return;

        errorBox.classList.remove('show');
        status.textContent = '';

        // Check PDF file type
        const isPdf =
            file.type === 'application/pdf' ||
            file.name.toLowerCase().endsWith('.pdf');

        if (!isPdf) {
            showError('Please select a valid PDF file.');
            fileInput.value = '';
            return;
        }

        // Check file size
        if (file.size > MAX_FILE_SIZE) {
            showError('PDF size must be less than 10 MB.');
            fileInput.value = '';
            return;
        }

        let loadingTask = null;

        chooseButton.disabled = true;
        chooseButton.textContent = 'Reading PDF...';

        try {

            status.textContent = 'Loading PDF reader...';

            const pdfjsLib = await loadPdfJs();

            const pdfData = new Uint8Array(await file.arrayBuffer());

            loadingTask = pdfjsLib.getDocument({
                data: pdfData
            });

            const pdf = await loadingTask.promise;

            // Check page limit
            if (pdf.numPages > MAX_PAGES) {
                throw new Error(
                    `Your PDF has ${pdf.numPages} pages. Please upload a PDF with ${MAX_PAGES} pages or fewer.`
                );
            }

            const extractedPages = [];

            // Extract text from every page
            for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {

                status.textContent =
                    `Extracting page ${pageNumber} of ${pdf.numPages}...`;

                const page = await pdf.getPage(pageNumber);

                const content = await page.getTextContent();

                let line = '';
                const lines = [];

                for (const item of content.items) {

                    if (typeof item.str !== 'string') continue;

                    line += item.str;

                    if (item.hasEOL) {
                        if (line.trim()) {
                            lines.push(line.trim());
                        }

                        line = '';
                    } else {
                        line += ' ';
                    }
                }

                if (line.trim()) {
                    lines.push(line.trim());
                }

                extractedPages.push(lines.join('\n'));
            }

            // Combine the extracted pages
            const extractedText = extractedPages
                .join('\n\n')
                .replace(/[ \t]+\n/g, '\n')
                .replace(/\n{3,}/g, '\n\n')
                .trim();

            // Check whether the PDF contains selectable text
            if (!extractedText) {
                throw new Error(
                    'No selectable text was found. This may be a scanned PDF. OCR is not included yet.'
                );
            }

            // Keep compatibility with Reqwise's existing 5,000-character input
            if (extractedText.length > MAX_TEXT_LENGTH) {
                throw new Error(
                    `Your PDF contains ${extractedText.length.toLocaleString()} characters. Reqwise currently supports up to 5,000 characters. Please upload a shorter PDF or select a relevant section.`
                );
            }

            // Put extracted text into the existing textarea
            textarea.value = extractedText;

            // Update the existing character counter
            textarea.dispatchEvent(
                new Event('input', { bubbles: true })
            );

            textarea.focus();

            errorBox.classList.remove('show');

            status.textContent =
                `Successfully imported ${pdf.numPages} page(s) from ${file.name}. Review the text and click Analyse request.`;

        } catch (error) {

            console.error('PDF Import Error:', error);

            if (
                error.message?.includes('Failed to fetch') ||
                error.message?.includes('Importing a module script failed')
            ) {
                showError(
                    'Could not load the PDF reader. Check your internet connection and try again.'
                );
            } else {
                showError(
                    error.message || 'Unable to read this PDF. Please try another file.'
                );
            }

        } finally {

            if (loadingTask) {
                try {
                    await loadingTask.destroy();
                } catch {
                    // Ignore cleanup errors.
                }
            }

            chooseButton.disabled = false;
            chooseButton.textContent = 'Choose PDF';

            // Allow the same PDF to be selected again
            fileInput.value = '';
        }
    });
}