import { useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import './MergePdf.css';
import { Helmet } from 'react-helmet-async';
function MergePdf() {
    const [pdfFiles, setPdfFiles] = useState([]);
    const handlePdfUpload = (event) => {
        const selectedFiles = Array.from(event.target.files);

        if (selectedFiles.length > 0) {
            setPdfFiles((prevFiles) => [
                ...prevFiles,
                ...selectedFiles,
            ]);
        }

        event.target.value = '';
    };

    const movePdf = (index, direction) => {
        const newFiles = [...pdfFiles];
        const newIndex = index + direction;

        if (newIndex < 0 || newIndex >= newFiles.length) {
            return;
        }

        [newFiles[index], newFiles[newIndex]] = [
            newFiles[newIndex],
            newFiles[index],
        ];

        setPdfFiles(newFiles);
    };
    const handleMergePdf = async () => {
        if (pdfFiles.length < 2) {
            alert('Please select at least 2 PDF files!');
            return;
        }

        try {
            const mergedPdf = await PDFDocument.create();

            for (const file of pdfFiles) {
                const fileBytes = await file.arrayBuffer();
                const pdf = await PDFDocument.load(fileBytes);

                const copiedPages = await mergedPdf.copyPages(
                    pdf,
                    pdf.getPageIndices()
                );

                copiedPages.forEach((page) => {
                    mergedPdf.addPage(page);
                });
            }

            const mergedPdfBytes = await mergedPdf.save();

            const blob = new Blob([mergedPdfBytes], {
                type: 'application/pdf',
            });

            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');

            link.href = url;
            link.download = 'QuickTools-Merged-PDF.pdf';

            document.body.appendChild(link);
            link.click();
            link.remove();

            setTimeout(() => {
                URL.revokeObjectURL(url);
            }, 1000);

            setPdfFiles([]);

        } catch (error) {
            console.error('PDF Merge Error:', error);
            alert('Merge Error: ' + error.message);
        }
    };

    return (
    <>
        <Helmet>
            <title>Merge PDF - Combine PDF Files Online Free | QuickTools</title>
            <meta
                name="description"
                content="Merge multiple PDF files into one document online for free with QuickTools. Easily combine and arrange your PDF files in the desired order."
            />
        </Helmet>

        <div className="merge-pdf-page">
            <h1>Merge PDF</h1>
            <p>Combine multiple PDF files into one PDF.</p>

            <div className="merge-upload-box">
                <div className="upload-icon">📄</div>

                <h2>Select PDF Files</h2>
                <p>Choose multiple PDF files to merge</p>

                <input
                    type="file"
                    accept="application/pdf"
                    multiple
                    id="merge-pdf-upload"
                    hidden
                    onChange={handlePdfUpload}
                />

                <label
                    htmlFor="merge-pdf-upload"
                    className="upload-button"
                >
                    Choose PDFs
                </label>

                <p className="selected-count">
                    {pdfFiles.length > 0
                        ? `${pdfFiles.length} PDFs selected`
                        : 'No PDFs selected'}
                </p>
                {pdfFiles.length > 0 && (
                    <div className="selected-pdf-list">
                        {pdfFiles.map((file, index) => (
                            <div className="selected-pdf-item" key={`${file.name}-${index}`}>
                                <span>📄 {file.name}</span>
                                <div className="pdf-order-buttons">
                                    <button
                                        type="button"
                                        onClick={() => movePdf(index, -1)}
                                        disabled={index === 0}
                                    >
                                        ↑
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => movePdf(index, 1)}
                                        disabled={index === pdfFiles.length - 1}
                                    >
                                        ↓
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    className="remove-pdf-btn"
                                    onClick={() => {
                                        setPdfFiles((prevFiles) =>
                                            prevFiles.filter((_, i) => i !== index)
                                        );
                                    }}
                                >
                                    ×
                                </button>
                            </div>
                        ))}
                    </div>
                )}
                {pdfFiles.length > 0 && (
                    <button
                        type="button"
                        className="merge-pdf-button"
                        onClick={handleMergePdf}
                    >
                        Merge PDF
                    </button>
                )}
            </div>
        </div>
    </>
    );
}

export default MergePdf;